/**
 * A PDF's bytes for the viewer, a piece at a time, as the phone reads them
 * (#9236): the first when the file is opened, which is all of a small one,
 * and then whatever pdf.js asks for.
 *
 * Storage answers for a piece, but doesn't let a page on our address read the
 * header that says so, and pdf.js then asks for none by itself.
 */

import { timing } from "@repo/theme/tokens";
import { webMoveTimer } from "./content-ready";

/** The first piece. A file this size or smaller comes in one trip. */
export const FIRST_BYTES = 512 * 1024;
/** What pdf.js asks for at a time. Each ask is a round trip. */
export const PIECE_BYTES = 256 * 1024;

/** How often a piece is asked for before a file with nothing drawn has failed. */
const TRIES = 2;
/** How often one of a file being read is, before it is said to be stuck. */
const STUCK_TRIES = 5;

/** The file's bytes never came, which a fresh link or another try can fix. */
export class FileDidntArrive extends Error {
  override name = "FileDidntArrive";
}

/** The server won't give the file for this link any more. */
class LinkRefused extends FileDidntArrive {}

/** The start of a file, or all of it when `total` is null. */
export interface FileStart {
  bytes: Uint8Array;
  /** How large the whole file is, when this is only its first piece. */
  total: number | null;
  /** When it was last changed: pieces of two versions can't be put together. */
  modified: string | null;
}

/** Has the move it went out in count this read, and how it ended (#9236). */
async function counted<T>(
  signal: AbortSignal,
  read: () => Promise<T>,
): Promise<T> {
  const ended = webMoveTimer.fileRead();
  try {
    const answer = await read();
    ended(true);
    return answer;
  } catch (error) {
    // One the reader left behind didn't fail.
    ended(signal.aborted);
    throw error;
  }
}

async function ask(
  url: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { signal, headers });
  } catch (error) {
    throw new FileDidntArrive("The file didn't load.", { cause: error });
  }
  if (response.ok) return response;
  const said = `The file didn't load (${response.status}).`;
  throw response.status < 500
    ? new LinkRefused(said)
    : new FileDidntArrive(said);
}

async function allOf(response: Response): Promise<Uint8Array> {
  try {
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    throw new FileDidntArrive("The file didn't load.", { cause: error });
  }
}

/** All of the file. */
export function readWhole(
  url: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  return counted(signal, async () => allOf(await ask(url, signal)));
}

/**
 * The start of the file: its first piece, or all of a small one. The whole
 * file is asked for and let go of after the first piece, because its size is
 * in that answer and in no answer for a piece that a page may read.
 */
export function readStart(
  url: string,
  signal: AbortSignal,
): Promise<FileStart> {
  return counted(signal, () => startOf(url, signal));
}

async function startOf(url: string, signal: AbortSignal): Promise<FileStart> {
  const response = await ask(url, signal);
  const modified = response.headers.get("last-modified");
  const total = Number(response.headers.get("content-length"));
  const reader = total > FIRST_BYTES ? response.body?.getReader() : undefined;
  if (!reader) return { bytes: await allOf(response), total: null, modified };
  const parts: Uint8Array[] = [];
  let have = 0;
  try {
    while (have < FIRST_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      have += value.length;
    }
  } catch (error) {
    throw new FileDidntArrive("The file didn't load.", { cause: error });
  }
  void reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(have);
  parts.reduce((at, part) => {
    bytes.set(part, at);
    return at + part.length;
  }, 0);
  if (have >= total) return { bytes, total: null, modified };
  // Cut to a whole number of pieces, which is all pdf.js takes.
  return { bytes: bytes.slice(0, FIRST_BYTES), total, modified };
}

export interface FilePiecesOptions {
  url: string;
  /** Aborted when the reader leaves: what is on its way stops. */
  signal: AbortSignal;
  /** What `readStart` said the file is. */
  start: { total: number; modified: string | null };
  /**
   * Whether the reader has a page to look at. Until then a piece that won't
   * come is soon a failure to say. After, it is tried for as long as the file
   * is open, because a failure would take away what they are reading.
   */
  showing: () => boolean;
  /** A newly signed link, for when this one is refused: it works for an hour. */
  freshUrl: () => Promise<string | null>;
  /** Told when a piece of a file being read has failed `STUCK_TRIES` times. */
  stuck: () => void;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Reads pieces of the file: the bytes from `begin` up to `end`, which isn't
 * included. One that won't come rejects while nothing is showing, and is
 * otherwise tried again until it does.
 */
export function filePieces({
  url,
  signal,
  start,
  showing,
  freshUrl,
  stuck,
  wait = waitOrReconnect,
}: FilePiecesOptions): (begin: number, end: number) => Promise<Uint8Array> {
  let link = url;
  let renewing: Promise<void> | null = null;
  /** All of the file, once a server has answered for a piece with that. */
  let whole: Uint8Array | null = null;

  /** One fresh link for every piece that waits on it. */
  const renew = () =>
    (renewing ??= freshUrl()
      .then(
        (fresh) => {
          if (fresh) link = fresh;
        },
        () => undefined,
      )
      .finally(() => {
        renewing = null;
      }));

  const once = async (begin: number, end: number): Promise<Uint8Array> => {
    if (whole) return whole.slice(begin, end);
    const response = await ask(link, signal, {
      Range: `bytes=${begin}-${end - 1}`,
    });
    if (response.headers.get("last-modified") !== start.modified)
      throw new FileChanged("The file was changed while it was being read.");
    const bytes = await allOf(response);
    if (response.status !== 206) {
      if (bytes.length !== start.total)
        throw new FileDidntArrive("The file came cut short.");
      whole = bytes;
      return whole.slice(begin, end);
    }
    // Cut short on the way: pdf.js would take it for the whole piece.
    if (bytes.length !== end - begin)
      throw new FileDidntArrive("A piece of the file came cut short.");
    return bytes;
  };

  return async (begin, end) => {
    for (let tries = 1; ; tries += 1) {
      const asked = link;
      try {
        return await counted(signal, () => once(begin, end));
      } catch (error) {
        const again =
          error instanceof FileDidntArrive &&
          !signal.aborted &&
          (tries < TRIES || showing());
        if (!again) throw error;
        if (tries === STUCK_TRIES) stuck();
        await wait(Math.min(1_000 * 2 ** (tries - 1), timing.filePieceRetry));
        if (signal.aborted) throw error;
        if (error instanceof LinkRefused && asked === link) await renew();
      }
    }
  };
}

/** Another file answers now, so its bytes can't be put with those already here. */
class FileChanged extends Error {
  override name = "FileChanged";
}

/** Waits `ms`, or less when the connection comes back first. */
function waitOrReconnect(ms: number): Promise<void> {
  return new Promise((done) => {
    const over = () => {
      clearTimeout(timer);
      window.removeEventListener("online", over);
      done();
    };
    const timer = setTimeout(over, ms);
    window.addEventListener("online", over);
  });
}
