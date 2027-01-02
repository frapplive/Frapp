import { abortable, abortReason } from "@repo/api-sdk/abort";
import type { ChatUploadFileBody } from "./use-chat";

/**
 * How long a signed upload link is trusted. Storage takes it for two hours;
 * an upload that starts on an older one than this asks for another.
 */
export const UPLOAD_LINK_LIFE_MS = 90 * 60 * 1000;

/**
 * The link one file of a batch PUTs to, for an upload that asks again for a
 * second try: the one asked for with the rest (`batch`) the first time, unless
 * the file waited so long for its turn that it has lapsed, then one asked for
 * alone (`own`).
 */
export function batchLink<Body, Ticket>(
  batch: Promise<Ticket>,
  own: (body: Body) => Promise<Ticket>,
): (body: Body) => Promise<Ticket> {
  const lapses = batch.then(() => Date.now() + UPLOAD_LINK_LIFE_MS);
  // Heard only once the file's turn comes; one removed first never listens,
  // so its failure is not left unhandled.
  lapses.catch(() => undefined);
  let spent = false;
  return async (body) => {
    if (!spent) {
      spent = true;
      if ((await lapses) > Date.now()) return batch;
    }
    return own(body);
  };
}

/**
 * One upload-links request for a whole pick (Paul, 2026-12-21, #8530).
 *
 * Every link route allows ten requests a minute, and a message holds ten
 * photos, so asking once per photo ran out after one full pick. Each file of
 * a pick still asks for its own link when it is ready (`mint`), but the asks
 * are held until every file has asked or dropped out, then go as one
 * `POST /v1/channels/{id}/upload-urls`, and each file gets its own ticket
 * back. A file that never asks (refused by the gate, removed, failed before
 * its link) must `drop`, or the others wait for it.
 *
 * A file removed (its `signal` aborted) before the request goes is left out
 * of it; once every file that asked is removed, the request is aborted too,
 * or never sent, so a pick taken back while it waits out the limit spends no
 * more of it.
 *
 * It holds no slot of its own: a caller that limits how many files upload at
 * once must start every file's ask outside that limit, or the files waiting
 * for a slot hold up the ones holding one.
 */
export type PickUploadLinks<Body, Ticket> = {
  /**
   * The link for file `index`, once every file of the pick has asked. With
   * `signal`, the file stops waiting when it is removed, and is left out of
   * the request if it hasn't gone yet.
   */
  mint: (index: number, body: Body, signal?: AbortSignal) => Promise<Ticket>;
  /** File `index` won't ask: the rest go without it. */
  drop: (index: number) => void;
};

export function pickUploadLinks<Body, Ticket>(
  count: number,
  requestAll: (
    bodies: Body[],
    signal: AbortSignal,
  ) => Promise<readonly Ticket[]>,
): PickUploadLinks<Body, Ticket> {
  type Ask = {
    body: Body;
    signal?: AbortSignal;
    resolve: (ticket: Ticket) => void;
    reject: (error: unknown) => void;
  };
  const request = new AbortController();
  const asks = new Map<number, Ask>();
  const allRemoved = () =>
    [...asks.values()].every((ask) => ask.signal?.aborted === true);
  const dropped = new Set<number>();
  let sent = false;

  const flush = () => {
    if (sent || asks.size + dropped.size < count) return;
    sent = true;
    const asked = [...asks.entries()].sort(([a], [b]) => a - b);
    // A file removed before the request goes is left out of it.
    const waiting = asked.filter(([, ask]) => ask.signal?.aborted !== true);
    for (const [, ask] of asked) {
      if (ask.signal?.aborted === true) ask.reject(abortReason(ask.signal));
    }
    if (waiting.length === 0) return;
    for (const [, ask] of waiting) {
      ask.signal?.addEventListener(
        "abort",
        () => {
          if (allRemoved()) request.abort(abortReason(ask.signal));
        },
        { once: true },
      );
    }
    requestAll(
      waiting.map(([, ask]) => ask.body),
      request.signal,
    ).then(
      (tickets) => {
        waiting.forEach(([, ask], position) => {
          const ticket = tickets[position];
          if (ticket === undefined) {
            ask.reject(new Error("The upload links came back short"));
          } else ask.resolve(ticket);
        });
      },
      (error: unknown) => {
        for (const [, ask] of waiting) ask.reject(error);
      },
    );
  };

  return {
    mint: (index, body, signal) => {
      if (sent || asks.has(index) || dropped.has(index)) {
        return Promise.reject(
          new Error(`File ${index} has already asked for its upload link`),
        );
      }
      const ticket = new Promise<Ticket>((resolve, reject) => {
        asks.set(index, { body, signal, resolve, reject });
      });
      flush();
      return abortable(ticket, signal);
    },
    drop: (index) => {
      if (sent || asks.has(index) || dropped.has(index)) return;
      dropped.add(index);
      flush();
    },
  };
}

/** When a gatherer sends what it holds. */
export const GATHER_LINKS = {
  /** No file has asked for this long. */
  quietMs: 800,
  /** The first file to ask waits no longer than this. */
  latestMs: 2500,
  /** One request asks for this many at most. */
  most: 10,
} as const;

/**
 * How often link requests go (`requestPace`). The route takes ten a minute,
 * and at this pace no minute holds more than nine.
 */
export const LINK_PACE = { burst: 4, gapMs: 12_000 } as const;

/**
 * Upload links for files that are picked one at a time (#9544).
 *
 * The phone's library stages each photo at its tap, so nothing says how many
 * a pick will hold, and {@link pickUploadLinks} has no count to wait for. The
 * link route still allows ten requests a minute. So each file asks when it is
 * ready (`mint`), and the asks go as one request once no file has asked for a
 * moment, a little after the first at the latest, or as soon as a request is
 * full ({@link GATHER_LINKS}). What asks after that starts the next request.
 * `hold` can keep a request that is due waiting, and what asks meanwhile goes
 * with it.
 *
 * A file removed (its `signal` aborted) while it waits is left out. Once every
 * file of a request that went is removed, the request is aborted too.
 *
 * Like `pickUploadLinks` it holds no slot: every ask starts outside the
 * caller's own limit on uploads.
 */
export type GatheredUploadLinks<Body, Ticket> = {
  /** The link for one file, which stops waiting when `signal` aborts. */
  mint: (body: Body, signal?: AbortSignal) => Promise<Ticket>;
};

export function gatherUploadLinks<Body, Ticket>(
  requestAll: (
    bodies: Body[],
    signal: AbortSignal,
  ) => Promise<readonly Ticket[]>,
  {
    quietMs,
    latestMs,
    most,
  }: { quietMs: number; latestMs: number; most: number } = GATHER_LINKS,
  /** Asked before each request: null to go now, or what to wait for first. */
  hold: () => Promise<void> | null = () => null,
): GatheredUploadLinks<Body, Ticket> {
  type Ask = {
    body: Body;
    signal?: AbortSignal;
    resolve: (ticket: Ticket) => void;
    reject: (error: unknown) => void;
    /** Stops hearing its removal as one that still waits. */
    sent: () => void;
  };
  let waiting: Ask[] = [];
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let latest: ReturnType<typeof setTimeout> | undefined;
  let held = false;

  const stopTimers = () => {
    clearTimeout(quiet);
    clearTimeout(latest);
    quiet = undefined;
    latest = undefined;
  };

  const send = () => {
    stopTimers();
    if (held || waiting.length === 0) return;
    const until = hold();
    if (until) {
      held = true;
      void until.then(() => {
        held = false;
        send();
      });
      return;
    }
    const asks = waiting.slice(0, most);
    waiting = waiting.slice(most);
    const request = new AbortController();
    for (const ask of asks) {
      ask.sent();
      ask.signal?.addEventListener(
        "abort",
        () => {
          if (asks.every(({ signal }) => signal?.aborted === true)) {
            request.abort(abortReason(ask.signal));
          }
        },
        { once: true },
      );
    }
    requestAll(
      asks.map(({ body }) => body),
      request.signal,
    ).then(
      (tickets) => {
        asks.forEach((ask, position) => {
          const ticket = tickets[position];
          if (ticket === undefined) {
            ask.reject(new Error("The upload links came back short"));
          } else ask.resolve(ticket);
        });
      },
      (error: unknown) => {
        for (const ask of asks) ask.reject(error);
      },
    );
    // More than one request's worth asked while it was held.
    send();
  };

  return {
    mint: (body, signal) => {
      if (signal?.aborted) return Promise.reject(abortReason(signal));
      const ticket = new Promise<Ticket>((resolve, reject) => {
        const ask: Ask = { body, signal, resolve, reject, sent: () => {} };
        if (signal) {
          const leave = () => {
            waiting = waiting.filter((one) => one !== ask);
            if (waiting.length === 0) stopTimers();
          };
          signal.addEventListener("abort", leave, { once: true });
          ask.sent = () => signal.removeEventListener("abort", leave);
        }
        waiting.push(ask);
      });
      if (waiting.length >= most) send();
      else {
        clearTimeout(quiet);
        quiet = setTimeout(send, quietMs);
        latest ??= setTimeout(send, latestMs);
      }
      return abortable(ticket, signal);
    },
  };
}

/** A pick's chat links: `useRequestChatUploadUrls().mutateAsync`. */
export type RequestChatUploadUrls = (input: {
  id: string;
  body: { files: ChatUploadFileBody[]; for_thread?: boolean };
  signal?: AbortSignal;
}) => Promise<{ tickets: readonly unknown[] }>;

/** One chat pick's links, in one `POST /v1/channels/{id}/upload-urls`. */
export function chatPickLinks(
  count: number,
  channelId: string,
  forThread: boolean,
  requestUrls: RequestChatUploadUrls,
): PickUploadLinks<ChatUploadFileBody, unknown> {
  return pickUploadLinks(count, async (files, signal) => {
    const { tickets } = await requestUrls({
      id: channelId,
      body: { files, ...(forThread ? { for_thread: true } : {}) },
      signal,
    });
    return tickets;
  });
}

/** One conversation's chat links as its files ask, gathered into few requests. */
export function chatGatheredLinks(
  channelId: string,
  forThread: boolean,
  requestUrls: RequestChatUploadUrls,
  hold?: () => Promise<void> | null,
): GatheredUploadLinks<ChatUploadFileBody, unknown> {
  return gatherUploadLinks(
    async (files, signal) => {
      const { tickets } = await requestUrls({
        id: channelId,
        body: { files, ...(forThread ? { for_thread: true } : {}) },
        signal,
      });
      return tickets;
    },
    GATHER_LINKS,
    hold,
  );
}

/** One chat file's link on its own (web's retry, and its video): a list of one. */
export async function chatUploadLink(
  requestUrls: RequestChatUploadUrls,
  channelId: string,
  file: ChatUploadFileBody,
  options?: { forThread?: boolean; signal?: AbortSignal },
): Promise<unknown> {
  const { tickets } = await requestUrls({
    id: channelId,
    body: {
      files: [file],
      ...(options?.forThread ? { for_thread: true } : {}),
    },
    signal: options?.signal,
  });
  return tickets[0];
}
