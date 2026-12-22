import { abortReason } from "./abort";
import type { ChatUploadFileBody } from "./use-chat";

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

/**
 * `promise`, or the abort's reason as soon as `signal` aborts: a removed
 * file stops waiting for what it asked for, which still settles unheard.
 */
export function abortable<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.reject(abortReason(signal));
  }
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      promise.catch(() => undefined);
      reject(abortReason(signal));
    };
    signal.addEventListener("abort", stop, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", stop);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", stop);
        reject(error);
      },
    );
  });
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

/** One chat file's link on its own (a retry, a video): a list of one. */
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
