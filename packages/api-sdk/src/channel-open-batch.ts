import type { Middleware } from "openapi-fetch";
import { mintRequestId, REQUEST_ID_HEADER } from "./request-id";
import type { components } from "./types";

/** What `GET /v1/channels/{id}/open` answers (#7465). */
export type ChannelOpen = components["schemas"]["ChannelOpenDto"];

/** One reaction or card action row in a {@link ChannelOpen}. */
export type ChannelOpenAction = components["schemas"]["ChannelOpenActionDto"];

/**
 * The newest page a channel opens on: chat-core's `FIRST_PAGE_LIMIT` and the
 * API's `CHANNEL_OPEN_PAGE_LIMIT`. A messages read of any other size, or
 * with a cursor, is not an open and goes to its route.
 */
export const CHANNEL_OPEN_PAGE_LIMIT = 50;

/**
 * How long reads wait for the open's messages read after the first of them.
 * The reads of one channel screen start in one commit, across a few
 * microtask and macrotask turns; the first-screen batch uses the same.
 */
const CHANNEL_OPEN_WINDOW_MS = 12;

/**
 * How long an open's answer serves the reads that follow it: the files and
 * link images a page asks for once its rows have drawn, and a screen part
 * that mounts a moment later. Past this, or after a write by the same
 * session, a read goes to its route.
 */
export const CHANNEL_OPEN_HOLD_MS = 10_000;

/**
 * How long the open itself may take before its reads go to their own
 * routes: the same limit any single read gets (`REQUEST_TIMEOUT_MS.read` in
 * `client.ts`, which imports this file).
 */
export const CHANNEL_OPEN_TIMEOUT_MS = 15_000;

/** A read an open answers, and which part of it. */
type Part =
  | { kind: "messages" }
  | { kind: "channel" }
  | { kind: "members" }
  | { kind: "mention_roles" }
  | { kind: "background" }
  | { kind: "attachments"; messageIds: string[] }
  | { kind: "link_preview_images"; messageIds: string[] };

/** Parts answered once per open; the batched per-message reads are not. */
type OncePart =
  "messages" | "channel" | "members" | "mention_roles" | "background";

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
 * a cursor or of another size, a chapter-wide mention list).
 */
export function channelOpenPartFor(
  method: string,
  schemaPath: string,
  params:
    | { path?: Record<string, unknown>; query?: Record<string, unknown> }
    | undefined,
): { channelId: string; part: Part } | null {
  if (method !== "GET") return null;
  const query = params?.query;
  const keys = definedKeys(query);
  const pathId = params?.path?.id;
  const id = typeof pathId === "string" ? pathId : null;
  switch (schemaPath) {
    case "/v1/channels/{id}/messages":
      return id &&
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
  /** The page's message ids: what the per-message parts can answer for. */
  pageIds: ReadonlySet<string>;
  /** The once-only parts already handed to a read. */
  taken: Set<OncePart>;
  expires: number;
}

interface Waiter {
  part: Part;
  resolve: (response: Response | undefined) => void;
}

interface Batch {
  /** The read whose headers the open carries: its messages read. */
  anchor: Request | null;
  waiters: Waiter[];
}

/** Opens answered, by session, chapter and channel. */
const held = new Map<string, Held>();
/** Opens on their way, settled once answered (or failed). */
const inFlight = new Map<string, Promise<void>>();
/** Reads waiting for their channel's messages read, by the same key. */
const openBatches = new Map<string, Batch>();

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

function sessionOf(request: Request): string {
  return `${request.headers.get("authorization") ?? ""}|${
    new URL(request.url).origin
  }`;
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** Drops a session's held opens, after it writes (see the middleware). */
function forgetSession(session: string): void {
  for (const key of held.keys()) {
    if (key.startsWith(`${session}|`)) held.delete(key);
  }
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
 * A write that leaves every held open true: the read stamp an open sends
 * itself. Any other write may change what an open said (a reaction, a rename,
 * a member added), so it drops them.
 */
function keepsOpens(method: string, schemaPath: string): boolean {
  return method === "POST" && schemaPath === "/v1/channels/{id}/read";
}

/**
 * This part's answer from a held open, or undefined when the open can't
 * give it (taken already, or a message id the page didn't hold).
 */
function answerFrom(
  entry: Held,
  channelId: string,
  part: Part,
): Response | undefined {
  const { open } = entry;
  switch (part.kind) {
    case "attachments":
    case "link_preview_images": {
      if (!part.messageIds.every((id) => entry.pageIds.has(id))) {
        return undefined;
      }
      const source =
        part.kind === "attachments"
          ? (open.attachments as Record<string, unknown>)
          : (open.link_preview_images as Record<string, unknown>);
      const empty = part.kind === "attachments" ? [] : null;
      return jsonResponse(
        Object.fromEntries(
          part.messageIds.map((id) => [id, source[id] ?? empty]),
        ),
      );
    }
    default: {
      if (entry.taken.has(part.kind)) return undefined;
      entry.taken.add(part.kind);
      if (part.kind === "messages") {
        heldActions.set(channelId, {
          ids: entry.pageIds,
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
 * Answers the reads a channel screen fires when it opens from one
 * `GET /v1/channels/{id}/open` (#7465), as the first-screen batch answers
 * the app shell's from `GET /v1/bootstrap`.
 *
 * Opening a channel used to send about eight reads at once: the newest page
 * of messages, the channel, its members, the mention picker's roles, the
 * background, then the files and link images of the rows it drew, each
 * running the API's whole guard chain, plus a direct read of the page's
 * reactions. Here a read of any of those parts waits up to
 * {@link CHANNEL_OPEN_WINDOW_MS} for its channel's newest-page messages read;
 * when that comes, the batch goes out as one open, and each read gets its
 * part as an ordinary 200 with the body its own route would have answered,
 * so no hook changes. The answer is then held for
 * {@link CHANNEL_OPEN_HOLD_MS}: the page's files and link images, asked for
 * once its rows have drawn, come from it too, and its reactions wait for the
 * history fetcher ({@link takeChannelOpenActions}).
 *
 * Anything an open can't answer goes to its own route, unchanged: a batch
 * with no messages read (nothing is opening; the reads waited the window for
 * nothing), a failed, refused or stalled open (an API without the route, a
 * channel the member can't read, whose own routes then answer the 403 or 404
 * the screen knows how to show), a part already handed out, a message id
 * the page didn't hold, or anything after a write by the same session other
 * than the read stamp (`keepsOpens`).
 *
 * Reads are batched only with reads carrying the same credentials and
 * chapter, so an open never answers one session's or chapter's read with
 * another's. Runs after the auth middleware, which sets those headers.
 */
export function createChannelOpenMiddleware(options: {
  windowMs?: number;
  /** Sends the open: `client.ts`'s `fetchWithTimeout`. */
  send: (request: Request) => Promise<Response>;
}): Middleware {
  const windowMs = options.windowMs ?? CHANNEL_OPEN_WINDOW_MS;

  const sendOpen = async (key: string, channelId: string, batch: Batch) => {
    const anchor = batch.anchor;
    if (!anchor) {
      for (const waiter of batch.waiters) waiter.resolve(undefined);
      return;
    }
    let landed: () => void = () => undefined;
    inFlight.set(
      key,
      new Promise<void>((resolve) => {
        landed = resolve;
      }),
    );
    let open: ChannelOpen | null = null;
    try {
      const url = new URL(anchor.url);
      url.pathname = url.pathname.replace(
        /\/v1\/.*$/,
        `/v1/channels/${encodeURIComponent(channelId)}/open`,
      );
      url.search = "";
      const headers = new Headers(anchor.headers);
      headers.set(REQUEST_ID_HEADER, mintRequestId());
      const response = await options.send(
        new Request(url.toString(), { method: "GET", headers }),
      );
      if (response.ok) {
        const parsed: unknown = await response.json();
        if (
          parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as ChannelOpen).messages)
        ) {
          open = parsed as ChannelOpen;
        }
      }
    } catch {
      open = null;
    }
    if (open) {
      held.set(key, {
        open,
        pageIds: new Set(open.messages.map((message) => message.id)),
        taken: new Set(),
        expires: Date.now() + CHANNEL_OPEN_HOLD_MS,
      });
    }
    inFlight.delete(key);
    landed();
    const entry = held.get(key);
    for (const waiter of batch.waiters) {
      waiter.resolve(
        entry ? answerFrom(entry, channelId, waiter.part) : undefined,
      );
    }
  };

  return {
    onRequest({ request, schemaPath, params }) {
      const session = sessionOf(request);
      const now = Date.now();
      sweep(now);
      if (request.method !== "GET" && request.method !== "HEAD") {
        if (!keepsOpens(request.method, schemaPath)) forgetSession(session);
        return undefined;
      }
      const read = channelOpenPartFor(
        request.method,
        schemaPath,
        params as Parameters<typeof channelOpenPartFor>[2],
      );
      if (!read) return undefined;
      const { channelId, part } = read;
      const chapter = request.headers.get("x-chapter-id") ?? "";
      const key = `${session}|${chapter}|${channelId}`;

      const entry = held.get(key);
      if (entry) {
        if (part.kind === "messages" && entry.taken.has("messages")) {
          // The newest page read again (a reopen, a reconnect's refetch):
          // a new open, as fresh as the route's answer would be.
          held.delete(key);
        } else {
          // Any part the open can't give (taken, or a row it didn't hold)
          // goes to its route.
          return answerFrom(entry, channelId, part);
        }
      }

      const coming = inFlight.get(key);
      if (coming) {
        return new Promise<Response | undefined>((resolve) => {
          request.signal?.addEventListener("abort", () => resolve(undefined), {
            once: true,
          });
          void coming.then(() => {
            const landed = held.get(key);
            resolve(landed ? answerFrom(landed, channelId, part) : undefined);
          });
        });
      }

      return new Promise<Response | undefined>((resolve) => {
        // A read its caller cancels leaves the batch at once, as in the
        // first-screen batch: its own route sees the aborted signal.
        request.signal?.addEventListener("abort", () => resolve(undefined), {
          once: true,
        });
        const batch = openBatches.get(key);
        if (batch) {
          batch.waiters.push({ part, resolve });
          if (part.kind === "messages" && !batch.anchor) batch.anchor = request;
          return;
        }
        const created: Batch = {
          anchor: part.kind === "messages" ? request : null,
          waiters: [{ part, resolve }],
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
