import { Logger } from '@nestjs/common';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import type { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import type {
  ILinkTitleFetcher,
  LinkTitleResult,
} from '#domain/adapters/link-title.interface';
import type {
  ILinkPreviewFetcher,
  LinkPreviewImageResult,
  LinkPreviewResult,
  LinkReadFailure,
} from '#domain/adapters/link-preview.interface';
import { fetchableUrl, isPublicAddress, publicUrl } from './link-title-guards';
import { pagePreviewFromHtml, sniffImageType } from './page-preview';
import { headIsComplete, pageTitleFromHtml } from './page-title';

/** The whole read, redirects included, ends here. */
const LINK_TITLE_TIMEOUT_MS = 5_000;
/** At most this much of a page is read; a title sits in the first few KB. */
export const LINK_TITLE_MAX_BYTES = 512 * 1024;
/** `forms.gle` → `docs.google.com` is one; more than three is a loop. */
const LINK_TITLE_MAX_REDIRECTS = 3;

const USER_AGENT =
  'Mozilla/5.0 (compatible; FrappLinkTitle/1.0; +https://frapp.live)';

/** Resolves a host to every address it has, as `dns.lookup(host, { all: true })`. */
export type ResolveAll = (hostname: string) => Promise<LookupAddress[]>;

/** `https.request`'s shape, so a spec can answer without a network. */
export type HttpsRequest = (
  url: URL,
  options: RequestOptions,
  onResponse: (response: IncomingMessage) => void,
) => EventEmitter & {
  end(): unknown;
  destroy(error?: Error): unknown;
};

export interface LinkTitleFetchDeps {
  resolveAll: ResolveAll;
  request: HttpsRequest;
}

const systemResolveAll: ResolveAll = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) =>
      error ? reject(error) : resolve(addresses),
    );
  });

const systemRequest: HttpsRequest = (url, options, onResponse) =>
  httpsRequest(url, options, onResponse);

/**
 * A guard said no: the host resolves to a non-public address, or the page is
 * in an encoding the read doesn't take. A definite answer, never retried.
 */
class Refused extends Error {}
/** The deadline over the whole read passed. Worth trying again later. */
class TimedOut extends Error {}

const NONE = { outcome: 'none' } as const;
type ReadFailed = { outcome: 'failed'; reason: LinkReadFailure };

const HTML_ACCEPT = 'text/html,application/xhtml+xml;q=0.9';
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp;q=0.9';

/** A preview's image is copied into storage; anything larger is not. */
export const LINK_PREVIEW_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/**
 * The socket's own DNS lookup, refusing the connection when any address the
 * host resolves to is not public (`isPublicAddress`). It runs in the
 * connection itself, so the address checked is the address connected to:
 * there is no gap between a check and a second lookup for a rebinding DNS
 * server to answer differently in. Refusing on any bad address, not just
 * skipping it, keeps a host that mixes a public and a private answer out.
 */
export function guardedLookup(resolveAll: ResolveAll): LookupFunction {
  return (hostname, options, callback) => {
    resolveAll(hostname).then(
      (addresses) => {
        const usable = addresses.filter(
          (entry) =>
            (options.family === undefined ||
              options.family === 0 ||
              options.family === entry.family) &&
            isPublicAddress(entry.address),
        );
        if (
          usable.length === 0 ||
          addresses.some((entry) => !isPublicAddress(entry.address))
        ) {
          callback(new Refused('address refused'), '', 0);
          return;
        }
        if (options.all) {
          callback(null, usable);
        } else {
          callback(null, usable[0].address, usable[0].family);
        }
      },
      (error: unknown) =>
        callback(
          error instanceof Error ? error : new Error('lookup failed'),
          '',
          0,
        ),
    );
  };
}

/**
 * The `charset` a `Content-Type` names, when the decoder knows it; UTF-8
 * otherwise, which is what every sign-up host serves today.
 */
export function charsetOf(contentType: string): string {
  const label = /;\s*charset\s*=\s*"?([\w.:-]+)"?/i.exec(contentType)?.[1];
  if (!label) return 'utf-8';
  try {
    return new TextDecoder(label).encoding;
  } catch {
    return 'utf-8';
  }
}

/**
 * The response body, decompressed per its `Content-Encoding`, or null (and
 * the download stopped) for an encoding the read doesn't take. Shared by
 * {@link readHead} and {@link readAll}, so a new encoding lands in both.
 */
function decodedBody(response: IncomingMessage): Readable | null {
  const encoding = String(response.headers['content-encoding'] ?? '')
    .trim()
    .toLowerCase();
  if (encoding === 'gzip' || encoding === 'x-gzip') {
    return response.pipe(createGunzip());
  }
  if (encoding === 'deflate') return response.pipe(createInflate());
  if (encoding === 'br') return response.pipe(createBrotliDecompress());
  if (encoding !== '' && encoding !== 'identity') {
    response.destroy();
    return null;
  }
  return response;
}

/**
 * The body as text, decompressed, stopping at the head's end or the cap.
 * Exported for its spec, which drives it with a stream it controls.
 */
export function readHead(
  response: IncomingMessage,
  charset = 'utf-8',
): Promise<string> {
  const body = decodedBody(response);
  if (body === null) return Promise.reject(new Refused('unknown encoding'));

  return new Promise((resolve, reject) => {
    const decoder = new TextDecoder(charset);
    let text = '';
    let bytes = 0;
    let settled = false;
    const finish = (result: string | Error) => {
      if (settled) return;
      settled = true;
      // Stop the download; the rest of the page is not needed.
      response.destroy();
      if (body !== response) body.destroy();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    body.on('data', (chunk: Buffer) => {
      // Counted after decompression, so a small gzip can't unpack past it.
      const room = LINK_TITLE_MAX_BYTES - bytes;
      const slice = chunk.length > room ? chunk.subarray(0, room) : chunk;
      bytes += slice.length;
      text += decoder.decode(slice, { stream: true });
      if (headIsComplete(text) || bytes >= LINK_TITLE_MAX_BYTES) finish(text);
    });
    body.on('end', () => finish(text + decoder.decode()));
    body.on('error', (error: Error) => finish(error));
    // Closed before its end: aborted by the deadline or the server.
    body.on('close', () => finish(new Error('closed early')));
    response.on('error', (error: Error) => finish(error));
  });
}

/**
 * The whole body, decompressed, or null when it runs past `max` bytes. The
 * download stops at the cap either way.
 */
export function readAll(
  response: IncomingMessage,
  max: number,
): Promise<Uint8Array | null> {
  const body = decodedBody(response);
  if (body === null) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const finish = (result: Uint8Array | null | Error) => {
      if (settled) return;
      settled = true;
      response.destroy();
      if (body !== response) body.destroy();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    body.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > max) {
        finish(null);
        return;
      }
      chunks.push(chunk);
    });
    body.on('end', () => finish(new Uint8Array(Buffer.concat(chunks))));
    body.on('error', (error: Error) => finish(error));
    body.on('close', () => finish(new Error('closed early')));
    response.on('error', (error: Error) => finish(error));
  });
}

/**
 * The one guarded fetch in the API that opens a URL a member posted: the
 * Activity link title read (#4187; guards on `ILinkTitleFetcher` and in
 * `spec/behavior/activity.md` § Links) and the chat link preview read and
 * its image (#4806; guards on `ILinkPreviewFetcher` and in
 * `spec/behavior/chat/README.md` § Link previews and embeds).
 *
 * Each hop is checked before it is requested: the URL against its read's
 * rule (the title read's `fetchableUrl` holds it to the sign-up list; the
 * preview reads' `publicUrl` takes any public `https` host), then every
 * address its host resolves to (`guardedLookup`), inside the connection, so
 * no read ever reaches a private, loopback or metadata address. Redirects are
 * never followed by the HTTP client; each `Location` goes through the same
 * checks, at most three times, so Google's redirect to its sign-in page for
 * a private file (off the list) ends a title read with no title. A `GET`
 * with no cookies or credentials, `https` only, one deadline over the whole
 * chain, and a cap on the bytes read: a `200` HTML page's head for a title
 * or a card, a `200` image's body (2 MB) for a card's image.
 *
 * Not `@Injectable`: the module builds it with a factory, and a spec passes
 * its own DNS and request in place of the network.
 */
export class HttpsLinkTitleFetcher
  implements ILinkTitleFetcher, ILinkPreviewFetcher
{
  private readonly logger = new Logger(HttpsLinkTitleFetcher.name);
  private readonly deps: LinkTitleFetchDeps;

  constructor(deps?: Partial<LinkTitleFetchDeps>) {
    this.deps = {
      resolveAll: deps?.resolveAll ?? systemResolveAll,
      request: deps?.request ?? systemRequest,
    };
  }

  async fetchTitle(url: string): Promise<LinkTitleResult> {
    return this.read(url, fetchableUrl, HTML_ACCEPT, async (response, type) => {
      if (!/^\s*text\/html\b/i.test(type)) return NONE;
      const title = pageTitleFromHtml(
        await readHead(response, charsetOf(type)),
      );
      return title === null ? NONE : { outcome: 'title', title };
    });
  }

  /**
   * A chat link preview's page (#4806): the same read as a title's, held to
   * {@link publicUrl} rather than the sign-up list, so any public site.
   */
  async fetchPreview(url: string): Promise<LinkPreviewResult> {
    const landed: { url?: URL } = {};
    const result = await this.read(
      url,
      publicUrl,
      HTML_ACCEPT,
      async (response, type, finalUrl) => {
        if (!/^\s*text\/html\b/i.test(type)) return NONE;
        const preview = pagePreviewFromHtml(
          await readHead(response, charsetOf(type)),
          finalUrl,
        );
        return preview === null
          ? NONE
          : { outcome: 'preview' as const, preview, finalUrl: finalUrl.href };
      },
      landed,
    );
    // A short link's video id is only in the address it redirects to (#6474).
    if (result.outcome === 'none' && landed.url) {
      return { outcome: 'none', finalUrl: landed.url.href };
    }
    return result;
  }

  /**
   * A preview page's image (#4806), at most {@link LINK_PREVIEW_IMAGE_MAX_BYTES}
   * and kept only when its bytes are a JPEG, PNG, GIF or WebP, whatever the
   * server calls them.
   */
  async fetchImage(url: string): Promise<LinkPreviewImageResult> {
    return this.read(url, publicUrl, IMAGE_ACCEPT, async (response) => {
      const declared = Number(response.headers['content-length'] ?? '0');
      if (declared > LINK_PREVIEW_IMAGE_MAX_BYTES) {
        response.destroy();
        return NONE;
      }
      const bytes = await readAll(response, LINK_PREVIEW_IMAGE_MAX_BYTES);
      if (bytes === null) return NONE;
      const contentType = sniffImageType(bytes);
      return contentType === null
        ? NONE
        : { outcome: 'image', bytes, contentType };
    });
  }

  /**
   * One guarded read: each hop checked by `allow` before it is requested,
   * every address its host resolves to checked in the connection, redirects
   * followed by hand at most {@link LINK_TITLE_MAX_REDIRECTS} times, and one
   * deadline over the whole chain. `onPage` reads a `200`; anything else ends
   * the read here. `landed`, when given, gets the address that answered with
   * something other than a redirect (a `200` or a `4xx`).
   */
  private async read<T>(
    url: string,
    allow: (raw: string, base?: URL) => URL | null,
    accept: string,
    onPage: (
      response: IncomingMessage,
      contentType: string,
      finalUrl: URL,
    ) => Promise<T | typeof NONE>,
    landed?: { url?: URL },
  ): Promise<T | typeof NONE | ReadFailed> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new TimedOut('timed out')),
      LINK_TITLE_TIMEOUT_MS,
    );
    const deadline = controller.signal;
    try {
      let target = allow(url);
      for (let hop = 0; target && hop <= LINK_TITLE_MAX_REDIRECTS; hop += 1) {
        const response = await this.get(target, deadline, accept);
        const status = response.statusCode ?? 0;
        const type = String(response.headers['content-type'] ?? '');
        const location = response.headers.location;
        // Nothing more is read of a response that is not the page itself.
        if (status !== 200) response.destroy();
        if (status >= 300 && status < 400) {
          target = location ? allow(location, target) : null;
          continue;
        }
        if (status === 429 || status >= 500) {
          return { outcome: 'failed', reason: 'server-error' };
        }
        if (landed) landed.url = target;
        if (status !== 200) return NONE;
        try {
          return await onPage(response, type, target);
        } finally {
          response.destroy();
        }
      }
      // Refused, redirected somewhere refused, or past the redirect limit.
      return NONE;
    } catch (error) {
      if (error instanceof Refused) return NONE;
      if (deadline.aborted || error instanceof TimedOut) {
        return { outcome: 'failed', reason: 'timeout' };
      }
      if (error instanceof Error && 'code' in error) {
        // DNS, connection, TLS: `ENOTFOUND`, `ECONNRESET`, `CERT_…`.
        this.logger.debug(`link read failed: ${String(error.code)}`);
        return { outcome: 'failed', reason: 'network' };
      }
      this.logger.debug(
        `link read failed: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return { outcome: 'failed', reason: 'unexpected' };
    } finally {
      clearTimeout(timer);
    }
  }

  private get(
    target: URL,
    signal: AbortSignal,
    accept: string,
  ): Promise<IncomingMessage> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new TimedOut('timed out'));
        return;
      }
      const req = this.deps.request(
        target,
        {
          method: 'GET',
          signal,
          timeout: LINK_TITLE_TIMEOUT_MS,
          lookup: guardedLookup(this.deps.resolveAll),
          // A fresh connection each time: a pooled socket was checked for
          // another hop's host, not this one.
          agent: false,
          headers: {
            'user-agent': USER_AGENT,
            accept,
            'accept-language': 'en-US,en;q=0.8',
            'accept-encoding': 'gzip, deflate, br',
          },
        },
        resolve,
      );
      req.on('error', reject);
      // The socket's idle timeout; the deadline above bounds the whole chain.
      req.on('timeout', () => req.destroy(new TimedOut('timed out')));
      req.end();
    });
  }
}
