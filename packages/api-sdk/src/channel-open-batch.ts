import type { Middleware } from "openapi-fetch";
import {
  FIRST_SCREEN_BATCH_WINDOW_MS,
  isBookkeeping,
  jsonResponse,
  sessionOf,
} from "./first-screen-batch";
import { mintRequestId, REQUEST_ID_HEADER } from "./request-id";
import type { components } from "./types";

/** What `GET /v1/channels/{id}/open` answers (#7465). */
type ChannelOpen = components["schemas"]["ChannelOpenDto"];

/** One reaction or card action row in a {@link ChannelOpen}. */
export type ChannelOpenAction = components["schemas"]["ChannelOpenActionDto"];

/**
 * The newest page a channel opens on: chat-core's `FIRST_PAGE_LIMIT` is this
 * value, and the API's `CHANNEL_OPEN_PAGE_LIMIT` answers it. A messages read
 * of another size or with a cursor is not an open.
 */
export const CHANNEL_OPEN_PAGE_LIMIT = 50;

/**
 * The header a history read sets when it is the first read of a channel's
 * thread since the app started, the one read that opens it (chat-core's
 * `readNewestPage`), with nothing cached or over the copy the device kept
 * (#9459). Only such a read starts an open: the realtime manager's catch-up
 * reads of the same newest page, and a later refetch on reconnect or focus,
 * go to their route as before. The middleware takes the header off
 * every request, so it never reaches the API (or a CORS preflight).
 */
export const CHANNEL_OPEN_HEADER = "x-frapp-channel-open";

/**
 * {@link CHANNEL_OPEN_HEADER}'s value on a read that follows a change someone
 * else made: it goes to its route, because an open's answer, held or on its
 * way, may be from before the change (#8804).
 */
export const CHANNEL_OPEN_REREAD = "reread";

/**
 * How long an open's answer serves the reads that follow it: the files and
 * link images a page asks for once its rows have drawn, and a screen part
 * that mounts a moment later. Past this, or after a write by the same
 * session, a read goes to its route.
 */
export const CHANNEL_OPEN_HOLD_MS = 10_000;

/**
 * How long the open itself may take before its reads go to their own
 * routes: the limit any single read gets (`REQUEST_TIMEOUT_MS.read` in
 * `client.ts`, which imports this file, so not imported here).
 */
export const CHANNEL_OPEN_TIMEOUT_MS = 15_000;

/** A read an open answers, and which part of it. */
type Part =
  | { kind: "messages" }
  | { kind: "channel" }
  | { kind: "members" }
  | { kind: "mention_roles" }
  | { kind: "background" }
  | { kind: "important" }
  | { kind: "attachments"; messageIds: string[] }
  | { kind: "link_preview_images"; messageIds: string[] };

type WholePart = Exclude<Part["kind"], "attachments" | "link_preview_images">;

function idList(value: unknown): string[] | null {
  if (typeof value !== "string" || !value) return null;
  const ids = value.split(",").map((id) => id.trim());
  return ids.every(Boolean) ? ids : null;
}

function definedKeys(query: Record<string, unknown> | undefined): string[] {
  return Object.keys(query ?? {}).filter((key) => query?.[key] !== undefined);
}

/**
 * The channel and part a read stands for, or null when an open can't answer
 * it: a write, another route, or a query the open doesn't read (a page with
 * a cursor or of another size, a chapter-wide mention list). `opening` is
 * whether the read carries {@link CHANNEL_OPEN_HEADER}: a newest-page read
 * without it is a catch-up, not an open.
 */
export function channelOpenPartFor(
  method: string,
  schemaPath: string,
  params:
    | { path?: Record<string, unknown>; query?: Record<string, unknown> }
    | undefined,
  opening = false,
): { channelId: string; part: Part } | null {
  if (method !== "GET") return null;
  const query = params?.query;
  const keys = definedKeys(query);
  const pathId = params?.path?.id;
  const id = typeof pathId === "string" ? pathId : null;
  switch (schemaPath) {
    case "/v1/channels/{id}/messages":
      return opening &&
        id &&
        keys.length === 1 &&
        keys[0] === "limit" &&
        Number(query?.limit) === CHANNEL_OPEN_PAGE_LIMIT
        ? { channelId: id, part: { kind: "messages" } }
        : null;
    case "/v1/channels/{id}":
      return id && keys.length === 0
        ? { channelId: id, part: { kind: "channel" } }
        : null;
    case "/v1/channels/{id}/members":
      return id && keys.length === 0
        ? { channelId: id, part: { kind: "members" } }
        : null;
    case "/v1/chat-backgrounds/channels/{id}":
      return id && keys.length === 0
        ? { channelId: id, part: { kind: "background" } }
        : null;
    case "/v1/channels/{id}/important":
      return id && keys.length === 0
        ? { channelId: id, part: { kind: "important" } }
        : null;
    case "/v1/channels/mention-roles": {
      const channelId = query?.channel_id;
      return typeof channelId === "string" &&
        channelId &&
        keys.length === 1 &&
        keys[0] === "channel_id"
        ? { channelId, part: { kind: "mention_roles" } }
        : null;
    }
    case "/v1/channels/{id}/messages/attachments":
    case "/v1/channels/{id}/messages/link-preview-images": {
      const messageIds = idList(query?.message_ids);
      if (!id || !messageIds || keys.length !== 1) return null;
      return {
        channelId: id,
        part: {
          kind: schemaPath.endsWith("attachments")
            ? "attachments"
            : "link_preview_images",
          messageIds,
        },
      };
    }
    default:
      return null;
  }
}

interface Held {
  open: ChannelOpen;
  /** The whole parts already handed to a read. */
  taken: Set<WholePart>;
  /** The messages whose files, and whose link image, a read already took. */
  givenFiles: Set<string>;
  givenImages: Set<string>;
  expires: number;
}

interface Waiter {
  part: Part;
  resolve: (response: Response | undefined) => void;
  /** Aborted once the caller no longer wants the read. */
  signal: AbortSignal;
}

interface Batch {
  /** The read whose headers the open carries: its opening messages read. */
  anchor: Request | null;
  waiters: Waiter[];
  /** The session's write count when the batch formed ({@link writes}). */
  writesAtStart: number;
}

/** Opens answered, by session, chapter and channel. */
const held = new Map<string, Held>();
/** Opens on their way, settled once answered (or failed). */
const inFlight = new Map<string, Promise<void>>();
/** Reads waiting for their channel's opening read, by the same key. */
const openBatches = new Map<string, Batch>();
/**
 * How many writes each session has sent. An open asked for before a write
 * and landing after it is not held: it may show what the write changed as it
 * was before.
 */
const writes = new Map<string, number>();

/**
 * The reactions and card actions of an open whose messages read a client
 * was answered from, by channel, waiting for that client's action read
 * ({@link takeChannelOpenActions}). Kept apart from {@link held} because
 * chat-core reads actions knowing only the channel and the rows in hand.
 */
const heldActions = new Map<
  string,
  { ids: ReadonlySet<string>; actions: ChannelOpenAction[]; expires: number }
>();

/**
 * The actions an open brought for exactly these rows, once, or null. A
 * history fetcher calls it before its own `chat_message_actions` read: the
 * rows it got from a messages read the open answered come with their actions
 * here, and it skips that read (#7465). Any other set of rows (a refetch, an
 * older page, another channel) gets null and reads as before.
 */
export function takeChannelOpenActions(
  channelId: string,
  messageIds: readonly string[],
): ChannelOpenAction[] | null {
  const entry = heldActions.get(channelId);
  if (!entry) return null;
  heldActions.delete(channelId);
  if (entry.expires <= Date.now()) return null;
  if (
    entry.ids.size !== messageIds.length ||
    !messageIds.every((id) => entry.ids.has(id))
  ) {
    return null;
  }
  return entry.actions;
}

/**
 * After a session writes: its held opens go, and so do the actions waiting
 * for a history read (every channel's: they are keyed by channel only, and
 * dropping one costs that history read one direct read of its actions).
 */
function forgetSession(session: string): void {
  writes.set(session, (writes.get(session) ?? 0) + 1);
  for (const key of held.keys()) {
    if (key.startsWith(`${session}|`)) held.delete(key);
  }
  heldActions.clear();
}

function sweep(now: number): void {
  for (const [key, entry] of held) {
    if (entry.expires <= now) held.delete(key);
  }
  for (const [key, entry] of heldActions) {
    if (entry.expires <= now) heldActions.delete(key);
  }
}

/**
 * This part's answer from a held open, or undefined when it should go to its
 * route.
 *
 * A whole part (the page, the channel, its members, the mention roles, the
 * background, the Important strip) is handed out once: a second read of it is
 * a refetch, which wants the server's answer now.
 *
 * Files and link images are answered only where the open had something to
 * give, once per message. A message the open found no files or no image for
 * may have gained them since (the files are written after the message row,
 * and the link card arrives seconds after the send), and a second read of a
 * message's image is a new card (an edit to another link): both go to the
 * route, which reads the rows as they are.
 */
function answerFrom(
  entry: Held,
  channelId: string,
  part: Part,
): Response | undefined {
  const { open } = entry;
  switch (part.kind) {
    case "attachments": {
      const files = open.attachments as Record<string, unknown[] | undefined>;
      if (
        !part.messageIds.every(
          (id) => !entry.givenFiles.has(id) && (files[id]?.length ?? 0) > 0,
        )
      ) {
        return undefined;
      }
      for (const id of part.messageIds) entry.givenFiles.add(id);
      return jsonResponse(
        Object.fromEntries(part.messageIds.map((id) => [id, files[id]])),
      );
    }
    case "link_preview_images": {
      const images = open.link_preview_images as Record<
        string,
        string | null | undefined
      >;
      if (
        !part.messageIds.every(
          (id) => !entry.givenImages.has(id) && typeof images[id] === "string",
        )
      ) {
        return undefined;
      }
      for (const id of part.messageIds) entry.givenImages.add(id);
      return jsonResponse(
        Object.fromEntries(part.messageIds.map((id) => [id, images[id]])),
      );
    }
    default: {
      if (entry.taken.has(part.kind)) return undefined;
      // An API from before a part was added answers without it.
      if (open[part.kind] === undefined) return undefined;
      entry.taken.add(part.kind);
      if (part.kind === "messages") {
        heldActions.set(channelId, {
          ids: new Set(open.messages.map((message) => message.id)),
          actions: open.actions,
          expires: entry.expires,
        });
        return jsonResponse(open.messages);
      }
      return jsonResponse(open[part.kind]);
    }
  }
}

/**
 * Sent around the tap on a notification while its chat's open is out (#8982):
 * the receipt that marks it read, this phone's push token, and what the member
 * pressed.
 */
const UNRELATED_WRITES: ReadonlySet<string> = new Set([
  "/v1/notifications/{id}/read",
  "/v1/push-tokens",
  "/v1/analytics/events",
]);

/**
 * Whether a write changes nothing an open says. Any other may (a reaction, a
 * rename, a member added), so it drops the session's held opens.
 */
const leavesOpensTrue = (method: string, schemaPath: string): boolean =>
  isBookkeeping(method, schemaPath) || UNRELATED_WRITES.has(schemaPath);

function isChannelOpen(body: unknown): body is ChannelOpen {
  return (
    !!body &&
    typeof body === "object" &&
    Array.isArray((body as ChannelOpen).messages)
  );
}

/** `request` without {@link CHANNEL_OPEN_HEADER}, and what it said. */
function withoutOpenHeader(request: Request): {
  request: Request;
  opening: boolean;
  reread: boolean;
} {
  const mark = request.headers.get(CHANNEL_OPEN_HEADER);
  if (mark === null) return { request, opening: false, reread: false };
  const headers = new Headers(request.headers);
  headers.delete(CHANNEL_OPEN_HEADER);
  const reread = mark === CHANNEL_OPEN_REREAD;
  return {
    request: new Request(request, { headers }),
    opening: !reread,
    reread,
  };
}

/**
 * Answers the reads a channel screen fires when it opens from one
 * `GET /v1/channels/{id}/open` (#7465), as the first-screen batch answers
 * the app shell's from `GET /v1/bootstrap`.
 *
 * Opening a channel used to send about eight reads at once: the newest page
 * of messages, the channel, its members, the mention picker's roles, the
 * background, then the files and link images of the rows it drew, each
 * running the API's whole guard chain, plus a direct read of the page's
 * reactions. Here a read of any of those parts waits up to the first-screen
 * batch's window for its channel's opening read (the thread's first history
 * read, marked {@link CHANNEL_OPEN_HEADER}); when that comes, the batch goes
 * out as one open, and each read gets its part as an ordinary 200 with the
 * body its own route would have answered, so no hook changes. The answer is
 * then held for {@link CHANNEL_OPEN_HOLD_MS}: the page's files and link
 * images, asked for once its rows have drawn, come from it too, and its
 * reactions wait for the history fetcher ({@link takeChannelOpenActions}).
 *
 * Anything an open can't answer goes to its own route, unchanged: a batch
 * with no opening read (nothing is opening; the reads waited the window for
 * nothing), a failed, refused or stalled open (an API without the route, a
 * channel the member can't read, whose own routes then answer the 403 or 404
 * the screen knows how to show), a part it already handed out or had nothing
 * for (`answerFrom`), a read that follows someone else's change
 * ({@link CHANNEL_OPEN_REREAD}), or anything after a write by the same session
 * that may change it (`leavesOpensTrue`). An open asked for before such a write
 * still answers the reads that were waiting on it, as their own routes would
 * have had they raced the write, but is not held.
 *
 * An open a client asks for by name (chat-core's `createOpenPageFetcher`, for
 * the chat a tapped notification opens before its screen is up, #8982) goes
 * out at once with the caller's own answer or failure, and the screen's other
 * reads are answered from it the same way.
 *
 * Reads are batched only with reads carrying the same credentials and
 * chapter, so an open never answers one session's or chapter's read with
 * another's. Runs after the auth middleware, which sets those headers.
 */
export function createChannelOpenMiddleware(options: {
  windowMs?: number;
  /**
   * Sends the open: `client.ts`'s `fetchWithTimeout`. `byName` for one the
   * caller asked for itself, not on its reads' behalf.
   */
  send: (request: Request, byName: boolean) => Promise<Response>;
}): Middleware {
  const windowMs = options.windowMs ?? FIRST_SCREEN_BATCH_WINDOW_MS;

  /**
   * Sends one open and holds its answer for the channel's other reads, which
   * wait for it while it is out. `entry` is null when it failed or answered
   * with something else.
   */
  const readOpen = async (
    key: string,
    request: Request,
    writesAtStart: number,
    byName: boolean,
  ): Promise<{ response: Response; entry: Held | null }> => {
    let landed: () => void = () => undefined;
    const arrival = new Promise<void>((resolve) => {
      landed = resolve;
    });
    inFlight.set(key, arrival);
    try {
      const response = await options.send(request, byName);
      const open: unknown = response.ok ? await response.json() : null;
      if (!isChannelOpen(open)) return { response, entry: null };
      const entry: Held = {
        open,
        taken: new Set(),
        givenFiles: new Set(),
        givenImages: new Set(),
        expires: Date.now() + CHANNEL_OPEN_HOLD_MS,
      };
      if ((writes.get(sessionOf(request)) ?? 0) === writesAtStart) {
        held.set(key, entry);
      }
      return { response, entry };
    } finally {
      if (inFlight.get(key) === arrival) inFlight.delete(key);
      landed();
    }
  };

  const sendOpen = async (key: string, channelId: string, batch: Batch) => {
    const anchor = batch.anchor;
    if (!anchor) {
      for (const waiter of batch.waiters) waiter.resolve(undefined);
      return;
    }
    let entry: Held | null = null;
    try {
      const url = new URL(anchor.url);
      url.pathname = url.pathname.replace(
        /\/v1\/.*$/,
        `/v1/channels/${encodeURIComponent(channelId)}/open`,
      );
      url.search = "";
      const headers = new Headers(anchor.headers);
      headers.set(REQUEST_ID_HEADER, mintRequestId());
      ({ entry } = await readOpen(
        key,
        new Request(url.toString(), { method: "GET", headers }),
        batch.writesAtStart,
        false,
      ));
    } catch {
      entry = null;
    }
    for (const waiter of batch.waiters) {
      // One whose caller left takes nothing: its part is still there for the
      // screen that asks again.
      if (waiter.signal?.aborted) continue;
      waiter.resolve(
        entry ? answerFrom(entry, channelId, waiter.part) : undefined,
      );
    }
  };

  return {
    onRequest({ request: sent, schemaPath, params }) {
      // Taken off whatever happens next, so it never leaves the client.
      const { request, opening, reread } = withoutOpenHeader(sent);
      const passOn = request === sent ? undefined : request;
      const session = sessionOf(request);
      sweep(Date.now());
      if (request.method !== "GET" && request.method !== "HEAD") {
        if (!leavesOpensTrue(request.method, schemaPath)) {
          forgetSession(session);
        }
        return passOn;
      }
      if (reread) return passOn;
      const chapter = request.headers.get("x-chapter-id") ?? "";
      const keyOf = (channel: string) => `${session}|${chapter}|${channel}`;
      if (schemaPath === "/v1/channels/{id}/open") {
        const id = String(params?.path?.id ?? "");
        const writesAtStart = writes.get(session) ?? 0;
        return readOpen(keyOf(id), request, writesAtStart, true).then(
          ({ response, entry }) => {
            // An answer that isn't an open has been read, so not `response`.
            if (!entry) return response.ok ? jsonResponse(null) : response;
            entry.taken.add("messages");
            return jsonResponse(entry.open);
          },
        );
      }
      const read = channelOpenPartFor(
        request.method,
        schemaPath,
        params as Parameters<typeof channelOpenPartFor>[2],
        opening,
      );
      // Nothing below hears of a read called off already.
      if (!read || request.signal?.aborted) return passOn;
      const { channelId, part } = read;
      const key = keyOf(channelId);
      // A read no open answers goes on to its route, without the header.
      const own = (answer: Response | undefined) => answer ?? passOn;

      const entry = held.get(key);
      if (entry) {
        if (part.kind === "messages") {
          // The thread opened again with nothing cached: a new open, as
          // fresh as the route's answer would be.
          held.delete(key);
        } else {
          return own(answerFrom(entry, channelId, part));
        }
      }

      const coming = inFlight.get(key);
      if (coming && part.kind !== "messages") {
        return new Promise<Response | Request | undefined>((resolve) => {
          request.signal?.addEventListener("abort", () => resolve(passOn), {
            once: true,
          });
          void coming.then(() => {
            if (request.signal?.aborted) return;
            const landed = held.get(key);
            resolve(
              own(landed ? answerFrom(landed, channelId, part) : undefined),
            );
          });
        });
      }

      return new Promise<Response | Request | undefined>((resolve) => {
        const settle = (answer: Response | undefined) => resolve(own(answer));
        // A read its caller cancels leaves the batch at once, as in the
        // first-screen batch: its own route sees the aborted signal.
        request.signal?.addEventListener("abort", () => resolve(passOn), {
          once: true,
        });
        const waiter: Waiter = {
          part,
          resolve: settle,
          signal: request.signal,
        };
        const batch = openBatches.get(key);
        if (batch) {
          batch.waiters.push(waiter);
          if (part.kind === "messages" && !batch.anchor) batch.anchor = request;
          return;
        }
        const created: Batch = {
          anchor: part.kind === "messages" ? request : null,
          waiters: [waiter],
          writesAtStart: writes.get(session) ?? 0,
        };
        openBatches.set(key, created);
        setTimeout(() => {
          if (openBatches.get(key) === created) openBatches.delete(key);
          void sendOpen(key, channelId, created);
        }, windowMs);
      });
    },
  };
}
