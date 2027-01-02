/**
 * Hot-path chat client — the single entry point for every chat WRITE.
 *
 * Plain async functions (not `useMutation`) so the same code path is callable
 * from the React composer, from imperative retry buttons, and from the
 * outbox flush loop that runs outside React after a reload.
 *
 * Each action: generate a client UUID → optimistic cache write → POST to the
 * NestJS chat controller (#416) or RLS-protected delete → reconcile
 * by client UUID on success / rollback (4xx) or keep-pending (network).
 *
 * The "exactly once" property comes from one merge function — `mergeServerRow`
 * in `./cache` — being the only path that lets a server row reach the cache.
 * The API response and the Postgres Changes echo carry the same
 * `(client_message_id, id)` pair, so whichever arrives first wins and the
 * other is a no-op.
 */

import type { QueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CHAT_MUTED_CODE,
  CHAT_MUTED_REFUSAL,
  CHAT_TIMED_OUT_CODE,
  CHAT_TIMED_OUT_REFUSAL,
  SHARED_CONVERSATIONS_KEY,
  NEW_SHARED_GROUP_REFUSED,
  SHARED_CLOSED_CODE,
  SHARED_CLOSED_REFUSAL,
  SHARED_STOPPED_CODE,
  SHARED_STOPPED_REFUSAL,
  SHARED_TEXT_ONLY_CODE,
  SHARED_TEXT_ONLY_REFUSAL,
  SHARED_WAIT_CODE,
  SHARED_WAIT_REFUSAL,
  MODULE_DISABLED_CODE,
  MODULE_OFF_COPY,
  MY_CHAT_TIMEOUT_QUERY_ROOT,
  NEEDS_YOU_QUERY_ROOT,
  moduleRefusalFromServerMessage,
  type ChatMessageFlag,
  type MentionPick,
  type MentionRolePick,
} from "@repo/validation";
import {
  codeOf,
  isDefinitiveClientError,
  isServerBusy,
  randomClientId,
  serverMessageOf,
  statusOf,
  type createFrappClient,
} from "@repo/api-sdk";
import {
  CHAT_MESSAGE_KINDS,
  chatMessagesKey,
  gifRequestBody,
  messageCacheKey,
  optimisticMessage,
  reactionActionType,
  type ChannelCache,
  type ChatMessage,
  type ChatMessageKind,
  type OutgoingGif,
  type RawChatMessage,
  type RawChatMessageAction,
  type ReplayRequest,
} from "./types";
import {
  applyActionUpdate,
  applyReactionInsert,
  emptyCache,
  readOverMadeCache,
  writeConversationCache,
  locateRow,
  markFailed,
  type RowPlacement,
  mergeHeldServerRow,
  mergeServerRow,
  removeMessage,
  toggleReactionLocal,
  upsertOptimistic,
} from "./cache";
import {
  attachmentRequestBody,
  browserNetworkState,
  type EnqueuedRow,
  type KeyValueStore,
  type NetworkState,
  type OutboxAttachment,
  type OutboxFile,
  type OutboxRow,
  type OutboxStore,
} from "./adapters";
import {
  applyNotice,
  dropNotices,
  DURABLE_NOTICE_MARGIN_MS,
  findNotice,
  isNoticeExpired,
  mergePersistedNotices,
  persistNotice,
  readNotices,
  type HeavyCommandNotice,
} from "./heavy-command-notices";
import { CLOSE_CARD_FAILED_TITLE } from "./card-closing";
import { memberFacingRefusal, POLLS_OFF_COPY } from "./polls";
import { OUTBOX_ANALYTICS_EVENTS } from "./outbox-analytics";
import {
  MemberFacingError,
  OFFLINE_COPY,
  refusalCopy,
  SERVER_BUSY_COPY,
  STATUS_ERROR_COPY,
  TRY_AGAIN,
  type AnalyticsProperties,
} from "@repo/validation";

/** Says that something the member did failed. Only web supplies one. */
export interface ToastFn {
  (input: { title: string; description?: string }): void;
}

/**
 * Platform-neutral error sink, for callers with no toast surface at all
 * (mobile — see `ChatActionContext.toast`). Unlike `toast`, this is not a
 * fire-and-forget notification: a caller that supplies it is expected to
 * hold the failure until the member can see and act on it (#999).
 */
export interface ChatErrorFn {
  (input: { title: string; description?: string }): void;
}

export type FrappApiClient = ReturnType<typeof createFrappClient>;

export interface ChatActionContext {
  queryClient: QueryClient;
  /**
   * NestJS API client: the transport for chat-send and
   * chat-react. Replaces the retired Supabase Edge Function invokes.
   */
  apiClient: FrappApiClient;
  /**
   * Supabase client kept only for: (a) the RLS-protected
   * `chat_message_actions` DELETE in `unreact` (which needs the viewer's
   * JWT, not service-role), and (b) the Realtime / Postgres Changes
   * subscriptions wired elsewhere.
   */
  supabase: SupabaseClient;
  /**
   * What a write made straight through `supabase` waits for, or null to go
   * now: the apps' hold while the access check is out (`access-hold.ts` in
   * `@repo/hooks`, #8691). `apiClient` applies it to its own calls.
   */
  holdDirectWrite?: () => Promise<void> | null;
  /** App user id of the viewer. `null` is a hard guard: no writes without identity. */
  userId: string | null;
  /**
   * The chapter open now, where the outbox holds more than one chapter's
   * messages (the phone's): a message whose files aren't all up is kept with
   * it, since they can only go up under it.
   */
  chapterId?: string | null;
  /**
   * Durable outbox (plus the hot-path draft clear). Web injects the
   * Dexie-backed store from `apps/web/lib/chat/offline-queue.ts`, built per
   * signed-in member by `getOutboxStore(scope)` (#2226) so a context
   * can only ever address its own member's queue;
   * mobile brings its own. Required — silently dropping queued sends is the
   * failure this port exists to prevent (see `adapters.ts`).
   */
  outbox: OutboxStore;
  /** Connectivity probe. Omitted → the browser implementation. */
  net?: NetworkState;
  /**
   * Small string store for heavy-command rows the REST backfill will never
   * return: `recorded` (#1789) and `unconfirmed` with its replay handle
   * (#1909). See `heavy-command-notices.ts`. Omitted → `browserKeyValueStore`.
   * Web and mobile inject the same store into the realtime manager, which
   * evicts an entry when its card's echo arrives.
   */
  kv?: KeyValueStore;
  toast?: ToastFn;
  /**
   * Fires alongside `toast` (never instead of it) on a rejected `react` or
   * `unreact`. Web supplies `toast` and can leave this unset; mobile supplies
   * none of `toast` and must supply this, or those two failures stay silent
   * (#999) — its optimistic rollback is still correct either way, only the
   * explanation is missing.
   */
  onError?: ChatErrorFn;
  /**
   * Product analytics sink for the outbox lifecycle
   * (`spec/behavior/observability.md` § Outbox Telemetry) — omitted → no
   * events. Web and mobile supply the pseudonymous `track` from their
   * `AnalyticsContext`;
   * fire-and-forget by the same contract that context documents. Properties
   * must be behavioral only — never pass `OutboxRow.body` or anything
   * content-derived (see `outbox-analytics.ts`).
   */
  track?: (event: string, properties?: AnalyticsProperties) => void;
  /**
   * A message was sent with no connection, so no call to the API says that it
   * waits, and `track`, which calls the API, can't either.
   */
  onHeld?: () => void;
}

/** Serializes uploaded attachment claims for `POST /v1/channels/{id}/messages`. */
export function messageAttachmentsBody(
  attachments: readonly OutboxAttachment[] | null | undefined,
) {
  return attachments?.length
    ? attachments.map(attachmentRequestBody)
    : undefined;
}

function patchCache(
  qc: QueryClient,
  channelId: string,
  updater: (cache: ChannelCache) => ChannelCache,
): void {
  writeConversationCache(qc, chatMessagesKey(channelId), updater);
}

/**
 * `patchCache` for a row write: the thread's reply cache when the row is a
 * thread reply (`threadRootId`, #4034), else the channel's.
 */
function patchRowCache(
  qc: QueryClient,
  target: { channelId: string; threadRootId?: string | null },
  updater: (cache: ChannelCache) => ChannelCache,
): void {
  writeConversationCache(
    qc,
    messageCacheKey(target.channelId, target.threadRootId),
    updater,
  );
}

function isOffline(ctx: ChatActionContext): boolean {
  return (ctx.net ?? browserNetworkState).isOffline();
}

/** Analytics must not fail a send or turn a committed write into `{ ok: false }`. */
function emitOutboxEvent(
  ctx: ChatActionContext,
  event: string,
  properties?: AnalyticsProperties,
): void {
  try {
    ctx.track?.(event, properties);
  } catch {
    // Swallow — `track` is fire-and-forget by contract.
  }
}

interface FunctionsErrorWithStatus extends Error {
  /** The API's structured error code, when the refusal had one. */
  code?: string;
  context?: { response?: { status?: number } | Response; status?: number };
  status?: number;
  /** openapi-fetch error envelope; `response.status` carries the HTTP code. */
  response?: { status?: number };
}

/**
 * The server's own message, wherever the failure carries it: on the value
 * itself (a thrown Error, or a body a `@repo/hooks` mutation rethrew) or on the
 * openapi-fetch envelope's nested `error` body. `null` when neither has one.
 */
function serverReasonOf(error: unknown): string | null {
  return (
    serverMessageOf(error) ??
    serverMessageOf((error as { error?: unknown } | null)?.error)
  );
}

/**
 * What a member reads for a chat call that failed: the
 * polls-off row, then the shared refusal map in `@repo/validation`, then what
 * the status means. The server's own sentence never reaches the screen unless
 * the map rewrote it, so "Forbidden resource" or a class-validator line can't
 * land in a toast or a failed row's inline error.
 */
function chatRefusalCopy(
  reason: string | null,
  status: number | undefined,
): string {
  if (reason) {
    const pollsOff = memberFacingRefusal(reason);
    if (pollsOff !== reason) return pollsOff;
  }
  const mapped = refusalCopy({ status, message: reason });
  if (mapped) return mapped;
  if (status === undefined) return OFFLINE_COPY;
  return STATUS_ERROR_COPY[status] ?? TRY_AGAIN;
}

/** What a direct message to another chapter waits on, by the refusal's code. */
const WAITING_REFUSALS: Partial<Record<string, string>> = {
  [SHARED_CLOSED_CODE]: SHARED_CLOSED_REFUSAL,
  [SHARED_TEXT_ONLY_CODE]: SHARED_TEXT_ONLY_REFUSAL,
  [SHARED_WAIT_CODE]: SHARED_WAIT_REFUSAL,
};

/**
 * Distinguishes terminal client errors (4xx — bad request / forbidden) from
 * transient ones (network, 5xx). 4xx → `failed` + toast; transient → keep the
 * message pending in the outbox for the reconnect flush.
 *
 * A 429 is terminal too, by choice (#3061). The outbox flushes on boot and
 * when a channel's connection goes live, not on a timer, so a throttled send
 * left pending would sit unsent while the member stays online. Failing it puts
 * the row's Retry in front of them, which resends the same
 * `client_message_id` once the minute is up. `sendMessage` titles that toast
 * `Message not sent` rather than `Message rejected` and reads it as
 * `RATE_LIMITED_COPY`, because the server refused the pace, not the message.
 * A busy server's 429 (`isServerBusy`, sent before the API saw the request) is
 * terminal the same way but reads `SERVER_BUSY_COPY` in `message`, for every
 * caller (`spec/ui/resilience/api-retry.md` § Server busy).
 * A flush that outruns the bucket fails each row past it the same way, each
 * with its own Retry. Stopping the flush at the first 429 would leave those
 * rows pending with nothing to resend them, which is the case this avoids.
 *
 * Handles three error shapes:
 *   - openapi-fetch `{ error, response }` rejected envelope (NestJS API)
 *   - generic `Error` with `status` / `context.response.status`
 *   - the parsed error body itself, which a `@repo/hooks` mutation rethrows
 *     (`if (error) throw error`) with the status on `statusCode` and a
 *     `message` that a validation failure sends as an array
 *
 * Exported so a chat surface outside the outbox reads an API failure the way
 * the send path does, instead of with a second copy of this split. The upload
 * surfaces reach it through `definitiveRefusalMessage` below (#2199).
 */
export function classifyChatError(error: unknown): {
  terminal: boolean;
  status?: number;
  message: string;
  /** A busy server's 429 (`isServerBusy`); `message` then says so. */
  busy: boolean;
  /**
   * The server refused the message because the module its kind belongs to is
   * turned off for the chapter (a `/poll` while Polls is off, #5448), so a
   * resend fails until an officer turns it back on. The failed row offers
   * Discard, not Retry.
   */
  final: boolean;
} {
  // `final` is honest only while the module stays off: once an officer turns
  // it back on a resend would post. #5448 chose Discard over a Retry that
  // fails every time until then; the member composes it again afterwards.
  if (!error) {
    return {
      terminal: false,
      message: "Unknown error",
      busy: false,
      final: false,
    };
  }
  const e = error as FunctionsErrorWithStatus;
  let status: number | undefined = statusOf(error);
  if (
    status === undefined &&
    e.response &&
    typeof e.response.status === "number"
  ) {
    status = e.response.status;
  }
  const ctx = e.context;
  if (ctx && typeof ctx === "object") {
    if ("status" in ctx && typeof ctx.status === "number") status = ctx.status;
    const resp = (ctx as { response?: Response | { status?: number } })
      .response;
    if (resp && typeof (resp as { status?: number }).status === "number") {
      status = (resp as { status?: number }).status;
    }
  }
  const reason = serverReasonOf(error);
  // A chat timeout (#6006) reads as its own sentence, whatever the server's
  // message says; the composer's banner says until when.
  if (codeOf(error) === CHAT_TIMED_OUT_CODE) {
    return {
      terminal: true,
      status,
      message: CHAT_TIMED_OUT_REFUSAL,
      busy: false,
      final: false,
    };
  }
  // So does a mute in this channel (#6334); the banner names the channel.
  if (codeOf(error) === CHAT_MUTED_CODE) {
    return {
      terminal: true,
      status,
      message: CHAT_MUTED_REFUSAL,
      busy: false,
      final: false,
    };
  }
  // Frapp's team stopped this person from writing to other chapters: a resend
  // fails until it ends, as with a module that is off.
  if (codeOf(error) === SHARED_STOPPED_CODE) {
    return {
      terminal: true,
      status,
      message: SHARED_STOPPED_REFUSAL,
      busy: false,
      final: true,
    };
  }
  // Someone at another chapter hasn't written back, or can't read this any
  // more. A reply, or their return, lets the same words go.
  const waiting = WAITING_REFUSALS[codeOf(error) ?? ""];
  if (waiting) {
    return {
      terminal: true,
      status,
      message: waiting,
      busy: false,
      final: false,
    };
  }
  // A busy server's 429 (Cloud Run's `Rate exceeded.` when every copy of the
  // API is full) is nobody's pace: it reads as busy on every chat write.
  const busy =
    status === 429 && isServerBusy({ statusCode: 429, message: reason });
  const final = status === 403 && isModuleGateRefusal(error, reason);
  // A body that kept the gate's code but lost its sentence still reads as the
  // module being off, never as the 403's "Your role can't do this".
  const message = busy
    ? SERVER_BUSY_COPY
    : final && moduleRefusalFromServerMessage(reason) === null
      ? MODULE_OFF_COPY
      : chatRefusalCopy(reason, status);
  const terminal =
    typeof status === "number" && isDefinitiveClientError(status);
  return {
    terminal,
    status,
    message,
    busy,
    final,
  };
}

/**
 * The module gate refused this (#5448): by its code, or, for a body that lost
 * the code, by the guard's exact sentence (`moduleRefusalFromServerMessage`
 * says why the sentence is the reliable signal).
 */
function isModuleGateRefusal(error: unknown, reason: string | null): boolean {
  return (
    codeOf(error) === MODULE_DISABLED_CODE ||
    moduleRefusalFromServerMessage(reason) !== null
  );
}

/**
 * Whether a failed row restored from the outbox was refused by a module gate.
 * A row this build failed carries `final`; one an older build failed carries
 * only its sentence: the guard's own, or the copy it became (the polls-off
 * row, or the shared module-off row for Dues and Find a time).
 */
function isFinalOutboxRow(row: OutboxRow): boolean {
  if (row.final === true) return true;
  const error = row.lastError ?? null;
  return (
    error === POLLS_OFF_COPY ||
    error === MODULE_OFF_COPY ||
    moduleRefusalFromServerMessage(error) !== null
  );
}

/**
 * What a member reads for a 429. The API's throttler sends the same sentence
 * (`THROTTLED_MESSAGE`).
 */
export const RATE_LIMITED_COPY =
  "Too many requests in a short time. Wait a minute, then try again.";

/**
 * The server's reason for a definitive refusal, for a member to read, or
 * `null` when a retry could help.
 *
 * For a surface that shows the API's refusal and otherwise its own sentence:
 * the web composer and mobile's photo upload both read their upload-URL mint
 * through this, so one response can't read two ways (#2199). It is
 * `classifyChatError`'s terminal split with one exception: a 429 reads as
 * `RATE_LIMITED_COPY`, whatever else its body says, except a busy server's
 * (`isServerBusy`), which reads `SERVER_BUSY_COPY`. The throttler's remedy is
 * waiting a full minute (it blocks a key for its whole 60s window), which a
 * caller's "in a moment" retry sentence understates. It is also `null` for a refusal with no message, so
 * the caller's sentence stands in for an empty line.
 *
 * Reads API bodies only. A thrown `Error` is `null` here, because what one
 * says is the surface's call: web shows its own Errors' text, while mobile's
 * are native networking failures in platform jargon.
 */
export function definitiveRefusalMessage(error: unknown): string | null {
  if (error instanceof Error) return null;
  const { terminal, status, message } = classifyChatError(error);
  if (status === 429) {
    return isServerBusy(error) ? SERVER_BUSY_COPY : RATE_LIMITED_COPY;
  }
  if (!terminal) return null;
  return serverReasonOf(error) === null ? null : message;
}

/**
 * A write the API refused because of what holds the member's composer
 * (`composerHold`): re-read where that hold is kept, so its box replaces the
 * composer now rather than at the next poll. A timeout (#6006) and a mute
 * (#6334) share one read; a stop, a wait for a reply and a conversation nobody
 * else can read come with the conversations between chapters. Anything else is
 * left alone.
 */
export function refreshHoldIfRefused(
  queryClient: QueryClient,
  error: unknown,
): void {
  const code = codeOf(error);
  if (code === SHARED_STOPPED_CODE || WAITING_REFUSALS[code ?? ""]) {
    void queryClient.invalidateQueries({ queryKey: SHARED_CONVERSATIONS_KEY });
    return;
  }
  if (code !== CHAT_TIMED_OUT_CODE && code !== CHAT_MUTED_CODE) return;
  void queryClient.invalidateQueries({
    queryKey: [MY_CHAT_TIMEOUT_QUERY_ROOT],
  });
}

/**
 * Whether these were the first words to a group between chapters, and somebody
 * in it can't be anymore: the group never starts, so sending them again fails
 * every time. The list still says it is open, and says of one everybody left
 * that it isn't.
 */
function firstWordsRefused(
  queryClient: QueryClient,
  channelId: string,
  error: unknown,
): boolean {
  if (codeOf(error) !== SHARED_CLOSED_CODE) return false;
  const groups = queryClient.getQueryData<{
    groups?: { id: string; latest: unknown; closed: unknown }[];
  }>(SHARED_CONVERSATIONS_KEY)?.groups;
  const group = groups?.find(({ id }) => id === channelId);
  return group !== undefined && group.latest === null && group.closed === null;
}

/**
 * Re-reads Needs you after the member answered a card, or closed one, so its
 * row leaves the section at once rather than at the next poll (#8301).
 */
export function refreshNeedsYou(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: [NEEDS_YOU_QUERY_ROOT] });
}

/**
 * Normalize an openapi-fetch `{ data, error }` response into the same
 * thrown-Error shape `classifyChatError` understands. NestJS error bodies look
 * like `{ statusCode, message, error }`; openapi-fetch exposes the raw
 * `Response` so we hang the status off the thrown error.
 */
function throwApiError(
  error: unknown,
  response: { status: number } | undefined,
  fallback: string,
): never {
  const msg = serverMessageOf(error) ?? fallback;
  const wrapped = new Error(msg) as FunctionsErrorWithStatus;
  // The API's structured code rides along (`codeOf` reads it), so a refusal
  // with one, such as a chat timeout's (#6006), reads as that refusal.
  const code = codeOf(error);
  if (code) wrapped.code = code;
  if (response) wrapped.response = { status: response.status };
  wrapped.context = { status: response?.status, response };
  throw wrapped;
}

export interface SendMessageArgs {
  channelId: string;
  content: string;
  kind?: ChatMessageKind;
  payload?: Record<string, unknown> | null;
  replyToId?: string | null;
  /**
   * Files already uploaded to the `chat` bucket that this message claims. The
   * server re-checks every path against the prefix it minted, so this is a
   * claim, not an instruction.
   */
  attachments?: OutboxAttachment[] | null;
  /**
   * A GIF from the picker (#4631). The message is the GIF: `content` is
   * empty and there are no attachments. The server checks its token, so only
   * a GIF the API's own search returned is accepted.
   */
  gif?: OutgoingGif | null;
  /**
   * The members the composer's `@` picker wrote into `content` (#3835), so a
   * picked `@Jane Doe` reaches her or nobody, never another member by name.
   */
  mentionPicks?: readonly MentionPick[] | null;
  /**
   * The roles the `@` picker wrote into `content`, by saved id (#7614), so a
   * picked `@Officers` is drawn as that role's chip even after a rename.
   */
  rolePicks?: readonly MentionRolePick[] | null;
  /** Reuse a previously-generated id (outbox flush, idempotent retry). */
  clientMessageId?: string;
  /**
   * Leave the channel's saved composer draft alone. A send clears it because
   * the draft is normally what is being sent; these sends aren't: an outbox
   * retry or flush (the draft was cleared when the message was first sent,
   * and whatever is saved now is something newer the member is typing), and
   * a card posted from a sheet beside the composer, such as mobile's New poll
   * (#3701), which a typed-but-unsent message must outlive.
   */
  keepDraft?: boolean;
  /**
   * Told the moment the outbox holds the message, before any POST: from
   * then on it waits, fails and retries as every queued message does. New
   * message's first words let their kept draft go here (#7064), not when
   * the send resolves, which online is a whole round trip later.
   */
  onQueued?: () => void;
  /**
   * How many tries of this message have already failed, for analytics only. A
   * resend writes the outbox row afresh, so a retry or flush passes the row's
   * count through here. Omitted (a first-time compose send) reads as `0`.
   */
  priorAttempts?: number;
  /**
   * When the outbox first took this message, which a retry or flush passes
   * through for the same reason. It keeps the message's place in the queue
   * when its try fails, and `elapsed_ms` says how long it waited in all.
   */
  queuedAt?: number;
}

/**
 * Outcome of {@link sendMessage} after the optimistic row is in the cache.
 *
 * Empty on the usual path (queued, posted, or a handled POST failure). A
 * `warning` means the server accepted the message and the cache already shows
 * it; only local outbox bookkeeping failed. Callers must not treat that as
 * `{ ok: false }` — a destructive toast invites a fresh `client_message_id`
 * and a duplicate card (#1718).
 */
export interface SendMessageResult {
  warning?: string;
  /**
   * The server's row, when this call posted it and the server accepted it.
   * Absent for a queued (offline) send, a handled failure, or a replay of a
   * row already confirmed. What a chat hint is asked for (#6299): only a
   * send confirmed live.
   */
  sent?: RawChatMessage;
}

/**
 * The server accepted the send; IndexedDB (or the outbox port) then failed
 * while dequeuing. Distinct from a never-sent fault, which still throws.
 */
export const POSTED_OUTBOX_WARNING =
  "The message was sent, but this device couldn't finish saving it. Don't send it again — check the channel first.";

/**
 * How long a send counts as still going; after that it counts as lost. The API
 * client gives a chat send 10 seconds (`REQUEST_TIMEOUT_MS.watched`), but only
 * from when the sign-in token is read, and the phone's read of it has no
 * limit, so a send can hang for good.
 */
export const SEND_WAIT_MS = 30_000;

/**
 * The sends still going, by `client_message_id`. A message stays in the outbox
 * until its POST is answered, so a flush finds it there meanwhile, and this is
 * how it knows not to post it again. Each says whether the send ended in time,
 * and none reject.
 */
const sendsUnderWay = new Map<string, Promise<boolean>>();

/** How many sends have left {@link sendsUnderWay}. */
let sendsOver = 0;

/** Waits for a send, and says whether it ended within {@link SEND_WAIT_MS}. */
async function waitForSend(send: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), SEND_WAIT_MS);
  });
  try {
    return await Promise.race([send.then(() => true as const), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optimistic send + idempotent invoke. Identity is sourced from `ctx.userId`
 * (the authenticated session) — never the client payload.
 *
 * Throws only when the message was **never sent** and the outbox doesn't have
 * it: nobody is signed in to keep it for, or the device has no connection and
 * can't save it. POST failures are handled here and resolve. A
 * post-commit `dequeue` fault resolves with {@link POSTED_OUTBOX_WARNING}
 * and does not `markFailed` the visible row.
 */
export async function sendMessage(
  ctx: ChatActionContext,
  args: SendMessageArgs,
): Promise<SendMessageResult> {
  const clientId = args.clientMessageId ?? randomClientId();
  const send = queueAndPost(ctx, clientId, args);
  const going = waitForSend(send)
    .catch(() => true)
    .finally(() => {
      sendsOver += 1;
      // Unless a second send of it has begun, such as a second tap on Retry.
      if (sendsUnderWay.get(clientId) === going) sendsUnderWay.delete(clientId);
    });
  sendsUnderWay.set(clientId, going);
  return send;
}

/**
 * Draws a message its member sent and puts it in the outbox, to be posted now
 * or, with `files`, once every one of them is in. Throws, with the message taken back, when it
 * can be neither sent nor kept.
 */
async function queueMessage(
  ctx: ChatActionContext,
  userId: string,
  clientId: string,
  args: SendMessageArgs,
  files?: OutboxFile[],
): Promise<{ enqueued: EnqueuedRow; unsaved: boolean; offline: boolean }> {
  const row = {
    clientId,
    channelId: args.channelId,
    body: args.content,
    attempts: args.priorAttempts ?? 0,
    status: files ? ("waiting" as const) : ("queued" as const),
    queuedAt: args.queuedAt ?? Date.now(),
    kind: args.kind ?? "text",
    payload: args.payload ?? null,
    replyToId: args.replyToId ?? null,
    attachments: args.attachments ?? null,
    gif: args.gif ?? null,
    mentionPicks: args.mentionPicks?.length ? [...args.mentionPicks] : null,
    rolePicks: args.rolePicks?.length ? [...args.rolePicks] : null,
    ...(files && { files, chapterId: ctx.chapterId ?? null }),
  };
  patchCache(ctx.queryClient, args.channelId, (cache) =>
    upsertOptimistic(cache, unsentMessage(row, userId)),
  );
  /** Neither sent nor kept, so its Retry and Discard would do nothing (#1718). */
  const takeBack = () =>
    patchCache(ctx.queryClient, args.channelId, (cache) =>
      removeMessage(cache, clientId),
    );
  let enqueued: EnqueuedRow;
  try {
    enqueued = await ctx.outbox.enqueue(row);
  } catch (err) {
    takeBack();
    throw err;
  }
  const { saveError } = enqueued;
  // The device has no copy, so the message is lost when the app closes. It
  // never waits for a connection then: it goes back to the composer, or shows
  // as failed.
  const unsaved = saveError !== undefined;
  const offline = isOffline(ctx);
  if (unsaved && offline && args.queuedAt === undefined) {
    await ctx.outbox.dequeue(clientId);
    takeBack();
    throw new MemberFacingError(OFFLINE_COPY, { cause: saveError });
  }
  // For a compose send only (`keepDraft`), and only now: a message refused
  // above is a draft again. Failing to clear it must not fail the send.
  if (!args.keepDraft) {
    try {
      await ctx.outbox.clearDraft(args.channelId);
    } catch {
      // Best-effort.
    }
  }
  args.onQueued?.();
  return { enqueued, unsaved, offline };
}

/**
 * Shows and keeps a message whose files aren't all up (#9543), and posts
 * nothing: nobody else may see it without them. `sending-files.ts` sends it
 * once they are. Throws as `sendMessage` does when it can't be kept.
 */
export async function holdMessage(
  ctx: ChatActionContext,
  args: SendMessageArgs & { clientMessageId: string },
  files: OutboxFile[],
): Promise<OutboxRow | null> {
  if (!ctx.userId) return null;
  const { enqueued, offline } = await queueMessage(
    ctx,
    ctx.userId,
    args.clientMessageId,
    args,
    files,
  );
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.waiting, {
    channel_id: args.channelId,
    files: files.length,
    to_go: files.filter(({ attachment }) => !attachment).length,
  });
  if (offline) ctx.onHeld?.();
  return enqueued;
}

/** A file of a message didn't go up, so the message fails with its reason. */
export async function failHeldMessage(
  ctx: ChatActionContext,
  row: Pick<OutboxRow, "clientId" | "channelId" | "queuedAt">,
  why: { reason: string; final: boolean; files: number; failed: number },
): Promise<void> {
  const { reason, final, files, failed } = why;
  patchCache(ctx.queryClient, row.channelId, (cache) =>
    markFailed(cache, row.clientId, reason, { final }),
  );
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.failedUpload, {
    channel_id: row.channelId,
    files,
    failed,
    final,
    elapsed_ms: Date.now() - row.queuedAt,
  });
  await ctx.outbox.markFailed(row.clientId, reason, { final });
}

/** A message whose files go up again: back to waiting for them. */
export async function resumeHeldMessage(
  ctx: ChatActionContext,
  row: OutboxRow,
): Promise<void> {
  if (!ctx.userId) return;
  const userId = ctx.userId;
  patchCache(ctx.queryClient, row.channelId, (cache) =>
    upsertOptimistic(
      cache,
      unsentMessage({ ...row, status: "waiting" }, userId),
    ),
  );
  emitRetried(ctx, row);
  await ctx.outbox.requeue(row.clientId);
}

async function queueAndPost(
  ctx: ChatActionContext,
  clientId: string,
  args: SendMessageArgs,
): Promise<SendMessageResult> {
  if (!ctx.userId) {
    ctx.toast?.({
      title: "You're signed out",
      description: "Sign back in to send messages.",
    });
    return {};
  }

  // A prior attempt already merged the server row (POST ok, `dequeue` failed).
  // Do not upsert a second pending card; just finish bookkeeping. Flush and
  // hydrate would otherwise sit a client-keyed twin next to the real card.
  if (
    locateRow(
      ctx.queryClient.getQueryData<ChannelCache>(
        chatMessagesKey(args.channelId),
      ),
      clientId,
    ) === "confirmed"
  ) {
    try {
      await ctx.outbox.dequeue(clientId);
    } catch {
      return { warning: POSTED_OUTBOX_WARNING };
    }
    return {};
  }

  const { enqueued, unsaved, offline } = await queueMessage(
    ctx,
    ctx.userId,
    clientId,
    args,
  );
  const attempts = args.priorAttempts ?? 0;
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.queued, {
    channel_id: args.channelId,
    attempts,
  });
  // Offline: the row is safely queued; the reconnect flush will POST it. A
  // retry the device has no copy of is tried all the same, and fails in sight.
  if (offline && !unsaved) {
    ctx.onHeld?.();
    return {};
  }

  let sent: RawChatMessage | undefined;
  try {
    const { data, error, response } = await ctx.apiClient.POST(
      "/v1/channels/{id}/messages",
      {
        params: { path: { id: args.channelId } },
        // `payload` is `object`/`Record<string, any>` in the OpenAPI schema;
        // openapi-typescript renders that as `{ [x: string]: undefined }` so
        // we cast through `unknown` to silence the structural mismatch
        // without losing checking on the rest of the body.
        body: {
          client_message_id: clientId,
          content: args.content,
          kind: args.kind ?? "text",
          payload: (args.payload ?? undefined) as unknown as undefined,
          reply_to_id: args.replyToId ?? undefined,
          attachments: messageAttachmentsBody(args.attachments),
          gif: args.gif ? gifRequestBody(args.gif) : undefined,
          mention_picks: args.mentionPicks?.length
            ? [...args.mentionPicks]
            : undefined,
          role_picks: args.rolePicks?.length ? [...args.rolePicks] : undefined,
        },
      },
    );
    if (error || !data) {
      throwApiError(error, response, "Couldn't send message");
    }
    const message = (data as { message?: RawChatMessage }).message;
    if (!message) {
      throw new Error("chat send returned no message");
    }
    sent = message;
    patchCache(ctx.queryClient, args.channelId, (cache) =>
      mergeServerRow(cache, message),
    );
  } catch (err) {
    refreshHoldIfRefused(ctx.queryClient, err);
    const classified = classifyChatError(err);
    const { terminal, status } = classified;
    const firstRefused = firstWordsRefused(
      ctx.queryClient,
      args.channelId,
      err,
    );
    const final = classified.final || firstRefused;
    // A 429 reads as the one-minute sentence, unless it is a busy server's,
    // which `classifyChatError` words as busy. The row's Retry is the remedy
    // either way.
    const throttled = status === 429;
    const message = firstRefused
      ? NEW_SHARED_GROUP_REFUSED
      : throttled && !classified.busy
        ? RATE_LIMITED_COPY
        : classified.message;
    if (terminal || unsaved) {
      patchCache(ctx.queryClient, args.channelId, (cache) =>
        markFailed(cache, clientId, message, { final }),
      );
      // Toast before the outbox write: a `markFailed` throw used to skip the
      // toast and then, once swallowed, look like success to slash dispatch.
      ctx.toast?.({
        title: throttled || !terminal ? "Message not sent" : "Message rejected",
        description: message,
      });
    }
    const about = {
      channel_id: args.channelId,
      elapsed_ms: Date.now() - enqueued.queuedAt,
      attempts,
    };
    try {
      if (terminal || unsaved) {
        await ctx.outbox.markFailed(clientId, message, { final });
      } else {
        await ctx.outbox.bumpAttempt(clientId, message);
      }
      if (terminal) {
        emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.failedTerminal, {
          ...about,
          status: status ?? null,
        });
      } else {
        emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.failedTransient, about);
      }
    } catch {
      // The cache already shows it as failed, or as still pending. Do not
      // rethrow.
    }
    return {};
  }

  try {
    await ctx.outbox.dequeue(clientId);
  } catch {
    // The server row is already in the cache. `markFailed` would invite a
    // retry that mints a fresh id; leaving the outbox queued lets flush
    // replay the same `client_message_id` (server dedupes). `sendMessage`
    // short-circuits when that row is already `confirmed`, so the replay
    // does not upsert a twin.
    return { warning: POSTED_OUTBOX_WARNING, sent };
  }
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.confirmed, {
    channel_id: args.channelId,
    elapsed_ms: Date.now() - enqueued.queuedAt,
    attempts,
  });
  return { sent };
}

/**
 * Insert a cache-only optimistic placeholder for a heavy / server-originated
 * command (e.g. `/points`). Unlike `sendMessage`, it performs NO HTTP POST and
 * NO outbox enqueue: the server writes the authoritative row carrying the same
 * `client_message_id`, and the Realtime echo reconciles the placeholder in
 * place via `mergeServerRow`. The caller passes `clientMessageId` to the heavy
 * RPC and removes the placeholder on failure (`removeLocalPlaceholder`).
 */
export function insertLocalPlaceholder(
  ctx: ChatActionContext,
  args: { channelId: string; clientMessageId: string; content: string },
): void {
  if (!ctx.userId) return;
  const optimistic = optimisticMessage({
    clientMessageId: args.clientMessageId,
    channelId: args.channelId,
    senderId: ctx.userId,
    content: args.content,
    kind: "loading",
    payload: null,
    replyToId: null,
  });
  patchCache(ctx.queryClient, args.channelId, (cache) =>
    upsertOptimistic(cache, optimistic),
  );
}

/**
 * Remove a cache-only placeholder (e.g. when the heavy-command RPC fails), and
 * any persisted notice for it.
 *
 * A retry that resolves, or that is refused because its key is spent, clears
 * its row through here. Its stored replay handle has to go with it, or the next
 * rebuild restores a Retry for a request that is already settled (#1909).
 */
export function removeLocalPlaceholder(
  ctx: ChatActionContext,
  channelId: string,
  clientMessageId: string,
): void {
  patchCache(ctx.queryClient, channelId, (cache) =>
    removeMessage(cache, clientMessageId),
  );
  if (ctx.userId) dropNotices(channelId, ctx.userId, [clientMessageId], ctx.kv);
}

/**
 * The fields a terminal heavy-command row is persisted and redrawn from.
 *
 * The live row's content and timestamp win, so a restored row sits where the
 * placeholder sat. With no live row (the channel's cache was garbage-collected
 * while a retry was in flight), the viewer's stored notice for the same key
 * supplies them, and the caller's `content` is the last resort — never an empty
 * row stamped "now". `null` when there is no one to attribute the row to: no
 * viewer and no row to read a sender from.
 */
function terminalNoticeFields(
  ctx: ChatActionContext,
  existing: ChannelCache | undefined,
  args: {
    channelId: string;
    clientMessageId: string;
    note: string;
    content?: string;
  },
): Omit<HeavyCommandNotice, "status" | "replay"> | null {
  const current = existing?.byId[args.clientMessageId];
  const senderId = ctx.userId || current?.sender_id;
  if (!senderId) return null;
  const stored = ctx.userId
    ? findNotice(args.channelId, ctx.userId, args.clientMessageId, ctx.kv)
    : undefined;
  return {
    clientMessageId: args.clientMessageId,
    channelId: args.channelId,
    senderId,
    content: current?.content || stored?.content || args.content || "",
    note: args.note,
    createdAt:
      current?.created_at ?? stored?.createdAt ?? new Date().toISOString(),
  };
}

/** What keeping a terminal row achieved. */
export interface TerminalRowOutcome {
  /**
   * Where the row is afterwards. `"optimistic"`: on screen, keyed by its
   * client id. `"confirmed"`: the card's echo got there first, so the write is
   * not unknown at all. `"absent"`: nothing on screen to point at — no
   * channel cache to draw it in, or neither a viewer nor a placeholder row to
   * attribute it to.
   */
  placement: RowPlacement;
  /**
   * Whether copy may promise the row survives the next rebuild: the
   * reconnect that follows the outage, minutes away. `true` only when this
   * write landed on disk and, for an `unconfirmed` entry, at least
   * `DURABLE_NOTICE_MARGIN_MS` remains before its age bound. `false` promises
   * nothing either way. What any later rebuild restores, and for how long, is
   * the store's rule, stated once in `spec/behavior/chat/integrations.md`
   * § Slash command dispatch.
   */
  durable: boolean;
}

/**
 * Keep a terminal heavy-command row: persist it for the viewer, and draw it in
 * the channel's cache if that cache exists.
 *
 * Persisted only under a known viewer, because notices are filed per member
 * (`heavy-command-notices.ts`).
 *
 * Drawn only into a cache that already exists. With none (the channel query
 * was garbage-collected mid-request), seeding one here would hand the channel a
 * one-row cache that `staleTime: Infinity` never refetches; the notice on disk
 * restores the row on the next load instead.
 */
function keepTerminalRow(
  ctx: ChatActionContext,
  existing: ChannelCache | undefined,
  notice: HeavyCommandNotice,
): TerminalRowOutcome {
  const durable = ctx.userId
    ? persistNotice(notice, ctx.kv) &&
      !isNoticeExpired(notice, Date.now() + DURABLE_NOTICE_MARGIN_MS)
    : false;
  if (!existing) return { placement: "absent", durable };
  patchCache(ctx.queryClient, notice.channelId, (cache) =>
    applyNotice(cache, notice),
  );
  return { placement: "optimistic", durable };
}

/**
 * The card is already on screen under its server id, so there is no terminal
 * row to keep: drop any stored notice for the key rather than drawing a
 * "card missing" or "outcome unknown" row beside the card itself.
 */
function settleConfirmed(
  ctx: ChatActionContext,
  channelId: string,
  clientMessageId: string,
): TerminalRowOutcome {
  if (ctx.userId) dropNotices(channelId, ctx.userId, [clientMessageId], ctx.kv);
  return { placement: "confirmed", durable: false };
}

/**
 * Leave a heavy-command placeholder in place, flipped to `unconfirmed` and
 * carrying what an explicit retry would replay (#1733), and persist it so a
 * reconnect, a reload or a `gcTime` eviction can restore the row and its Retry
 * (#1909).
 *
 * The counterpart to {@link removeLocalPlaceholder}, and the right call
 * whenever the request's outcome is *unknown* rather than known-failed:
 * removing the placeholder there would erase the only trace of a write that may
 * have committed, and the officer's "retry" then becomes re-typing the command,
 * which mints a fresh key and double-grants.
 *
 * A placeholder that a REST rebuild already dropped (a reconnect refetch that
 * raced the request) is drawn again from `content`.
 *
 * Returns where the row is afterwards and whether copy may promise it survives
 * the next rebuild, because the caller's copy depends on both — see
 * {@link TerminalRowOutcome}. Treating a
 * `"confirmed"` row as "no row" once produced a never-dismissing "we couldn't
 * confirm" notice above a visibly successful card.
 */
export function markLocalUnconfirmed(
  ctx: ChatActionContext,
  replay: ReplayRequest,
  note: string,
  content?: string,
): TerminalRowOutcome {
  const existing = ctx.queryClient.getQueryData<ChannelCache>(
    chatMessagesKey(replay.channelId),
  );
  const placement = locateRow(existing, replay.clientMessageId);
  if (placement === "confirmed") {
    return settleConfirmed(ctx, replay.channelId, replay.clientMessageId);
  }

  const fields = terminalNoticeFields(ctx, existing, {
    channelId: replay.channelId,
    clientMessageId: replay.clientMessageId,
    note,
    content,
  });
  if (!fields) return { placement, durable: false };

  return keepTerminalRow(ctx, existing, {
    ...fields,
    status: "unconfirmed",
    replay,
  });
}

/**
 * Leave a heavy-command placeholder in place, flipped to `recorded` — the
 * write committed, the chat card did not (#1789).
 *
 * The counterpart to {@link removeLocalPlaceholder} on `card_posted: false`.
 * Removing the row there left only an evictable toast as evidence of an
 * append-only write, which is how a second `/points` / `/task` / `/event`
 * command gets typed. No `_replay`: Retry is the dangerous action. On a
 * `/points` replay this replaces the row's persisted `unconfirmed` notice —
 * unless the original card already landed while the replay was in flight, in
 * which case the card is the record and nothing is drawn beside it.
 */
export function markLocalRecorded(
  ctx: ChatActionContext,
  args: {
    channelId: string;
    clientMessageId: string;
    note: string;
    /** Used when the in-flight REST backfill already clobbered the placeholder. */
    content?: string;
  },
): void {
  const existing = ctx.queryClient.getQueryData<ChannelCache>(
    chatMessagesKey(args.channelId),
  );
  if (locateRow(existing, args.clientMessageId) === "confirmed") {
    settleConfirmed(ctx, args.channelId, args.clientMessageId);
    return;
  }
  const fields = terminalNoticeFields(ctx, existing, args);
  if (!fields) return;
  keepTerminalRow(ctx, existing, { ...fields, status: "recorded" });
}

export { mergePersistedNotices };

function coerceKind(kind: string | undefined): ChatMessageKind {
  return (CHAT_MESSAGE_KINDS.find((k) => k === kind) ??
    "text") as ChatMessageKind;
}

/** An outbox row as its sender's chat shows it until the server has it. */
function unsentMessage(
  row: Pick<OutboxRow, "clientId" | "channelId" | "body" | "status"> &
    Partial<OutboxRow>,
  senderId: string,
): ChatMessage {
  const message = optimisticMessage({
    clientMessageId: row.clientId,
    channelId: row.channelId,
    senderId,
    content: row.body,
    kind: coerceKind(row.kind),
    payload: row.payload ?? null,
    replyToId: row.replyToId ?? null,
    // So a queued photo or GIF redraws as itself after a reload, not as an
    // empty bubble.
    attachmentCount: row.files?.length ?? row.attachments?.length ?? 0,
    gif: row.gif ?? null,
    rolePicks: row.rolePicks ?? null,
  });
  return row.status === "waiting" ? { ...message, _uploading: true } : message;
}

/** Reconstructs a full `SendMessageArgs` from a persisted outbox row. */
export function sendArgsFromOutbox(row: OutboxRow): SendMessageArgs {
  return {
    channelId: row.channelId,
    content: row.body,
    kind: coerceKind(row.kind),
    payload: row.payload ?? null,
    replyToId: row.replyToId ?? null,
    attachments: row.attachments ?? null,
    gif: row.gif ?? null,
    mentionPicks: row.mentionPicks ?? null,
    rolePicks: row.rolePicks ?? null,
    clientMessageId: row.clientId,
    priorAttempts: row.attempts,
    queuedAt: row.queuedAt,
    keepDraft: true,
  };
}

function emitRetried(ctx: ChatActionContext, row: OutboxRow): void {
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.retried, {
    channel_id: row.channelId,
    attempts: row.attempts,
  });
}

/**
 * Retry a failed/queued outbox row. Reuses the original clientId for
 * idempotency. Not one whose files aren't all up, which would go without them:
 * `sending-files.ts` retries that.
 */
export async function retryOutboxRow(
  ctx: ChatActionContext,
  row: OutboxRow,
): Promise<void> {
  if (row.files) return;
  emitRetried(ctx, row);
  await ctx.outbox.requeue(row.clientId);
  await sendMessage(ctx, sendArgsFromOutbox(row));
}

/** Drops a failed message from the cache and the outbox. */
export async function discardOutboxRow(
  ctx: ChatActionContext,
  row: OutboxRow,
): Promise<void> {
  patchCache(ctx.queryClient, row.channelId, (cache) =>
    removeMessage(cache, row.clientId),
  );
  try {
    await ctx.outbox.dequeue(row.clientId);
  } catch {
    // Gone until the app closes. The outbox records that a copy is left.
  }
  emitOutboxEvent(ctx, OUTBOX_ANALYTICS_EVENTS.discarded, {
    channel_id: row.channelId,
    attempts: row.attempts,
  });
}

/** How many flushes have been asked for, which numbers them. */
let flushesAsked = 0;

/** The flush that now sends each channel's held messages: the last asked for. */
const channelFlushes = new Map<string, number>();

/**
 * Sends the queued outbox. Idempotent at the server thanks to the partial
 * unique index on `(channel_id, sender_id, client_message_id)`.
 *
 * Both apps ask for one from two places on a reconnect (the network is back,
 * the open channel is live), and two at once posted every held message twice
 * (#9094). So the last one asked for takes each channel over: it has the
 * clients of the member and chapter now open, and reads the queue as it is.
 *
 * Channels don't wait for each other, because the phone's queue holds every
 * chapter's.
 */
export async function flushOutbox(ctx: ChatActionContext): Promise<void> {
  if (!ctx.userId || isOffline(ctx)) return;
  const flush = (flushesAsked += 1);
  const queued = await ctx.outbox.listQueued();
  const channels = new Set(queued.map((row) => row.channelId));
  await Promise.all([...channels].map((id) => flushChannel(ctx, id, flush)));
}

/** Sends one channel's queued messages, oldest first, one at a time. */
async function flushChannel(
  ctx: ChatActionContext,
  channelId: string,
  flush: number,
): Promise<void> {
  if ((channelFlushes.get(channelId) ?? 0) > flush) return;
  channelFlushes.set(channelId, flush);
  const takenOver = () => channelFlushes.get(channelId) !== flush;
  const tried = new Set<string>();
  const lost = new Set<string>();
  try {
    while (!isOffline(ctx) && !takenOver()) {
      // Read again for each message: it may have gone, or been discarded,
      // while the one before it was on its way.
      const before = sendsOver;
      const queued = await ctx.outbox.listQueued();
      // A send that ended during the read may still be in the list.
      if (sendsOver !== before || takenOver()) continue;
      const left = queued.filter(
        (row) => row.channelId === channelId && !tried.has(row.clientId),
      );
      // What hung once may hang again, so it goes after the rest.
      const row = left.find(({ clientId }) => !lost.has(clientId)) ?? left[0];
      if (!row) return;
      const going = sendsUnderWay.get(row.clientId);
      if (going) {
        // Not this flush's try: still queued once it is over, it is sent then.
        if (!(await going)) lost.add(row.clientId);
      } else {
        tried.add(row.clientId);
        await waitForSend(sendMessage(ctx, sendArgsFromOutbox(row)));
      }
    }
  } finally {
    if (!takenOver()) channelFlushes.delete(channelId);
  }
}

/**
 * On boot, restore any persisted outbox rows for a channel into the cache as
 * pending/failed messages so the composer reflects unsent work after a reload,
 * plus the viewer's persisted heavy-command rows (`recorded`, and `unconfirmed`
 * with its Retry — `heavy-command-notices.ts`).
 */
export async function hydrateOutboxIntoCache(
  ctx: ChatActionContext,
  channelId: string,
): Promise<void> {
  if (!ctx.userId) return;
  const rows = await ctx.outbox.listForChannel(channelId);
  const notices = readNotices(channelId, ctx.userId, ctx.kv);
  if (rows.length === 0 && notices.length === 0) return;
  const key = chatMessagesKey(channelId);
  let made = false;
  ctx.queryClient.setQueryData<ChannelCache>(key, (prev) => {
    let next = prev ?? emptyCache();
    for (const row of rows) {
      if (locateRow(next, row.clientId) === "confirmed") {
        continue;
      }
      next = upsertOptimistic(next, unsentMessage(row, ctx.userId!));
      if (row.status === "failed") {
        // Through the same mapping as a live refusal: a row persisted before
        // the mapping existed still carries the guard's sentence to an officer.
        next = markFailed(
          next,
          row.clientId,
          memberFacingRefusal(row.lastError ?? "Send failed"),
          { final: isFinalOutboxRow(row) },
        );
      }
    }
    next = mergePersistedNotices(next, {
      channelId,
      viewerId: ctx.userId,
      kv: ctx.kv,
    });
    // Every notice expired and no row was queued: nothing to show, so no cache
    // is made. An empty one would end the channel query's pending state while
    // its first page is in flight, and the timeline would draw the channel's
    // start over a channel with history (#6019).
    if (prev !== undefined) return next;
    if (next.order.length === 0) return prev;
    made = true;
    return next;
  });
  // A cache made here holds only the member's own unsent rows, so the
  // channel's newest page is read over it (`writeConversationCache`).
  if (made) readOverMadeCache(ctx.queryClient, key);
}

/**
 * Where a row write lands: `threadRootId` names the thread when the message is
 * one of its replies, which live in the thread's own cache (#4034). Omitted
 * (or `null`) for a channel message, a thread's parent included.
 */
interface RowTarget {
  channelId: string;
  threadRootId?: string | null;
}

export interface ReactArgs extends RowTarget {
  messageId: string;
  emoji: string;
}

/** Optimistic reaction add via the NestJS chat actions endpoint. */
export async function react(
  ctx: ChatActionContext,
  args: ReactArgs,
): Promise<void> {
  if (!ctx.userId) return;
  const actionType = reactionActionType(args.emoji);

  patchRowCache(ctx.queryClient, args, (cache) =>
    toggleReactionLocal(cache, args.messageId, actionType, ctx.userId!, true),
  );

  try {
    const { data, error, response } = await ctx.apiClient.POST(
      "/v1/channels/messages/{messageId}/actions",
      {
        params: { path: { messageId: args.messageId } },
        body: { action_type: actionType },
      },
    );
    if (error || !data) {
      throwApiError(error, response, "Couldn't react");
    }
    const action = (data as { action?: RawChatMessageAction }).action;
    if (action) {
      patchRowCache(ctx.queryClient, args, (cache) =>
        applyReactionInsert(cache, action),
      );
    }
  } catch (err) {
    patchRowCache(ctx.queryClient, args, (cache) =>
      toggleReactionLocal(
        cache,
        args.messageId,
        actionType,
        ctx.userId!,
        false,
      ),
    );
    refreshHoldIfRefused(ctx.queryClient, err);
    const { message } = classifyChatError(err);
    ctx.toast?.({
      title: "Couldn't react",
      description: message,
    });
    ctx.onError?.({ title: "Couldn't react", description: message });
  }
}

/**
 * Optimistic reaction remove. Reaches `chat_message_actions` directly under
 * RLS, which scopes deletes to the viewer's own rows — no Edge Function
 * change needed on top of the merged hardened set.
 */
export async function unreact(
  ctx: ChatActionContext,
  args: ReactArgs,
): Promise<void> {
  if (!ctx.userId) return;
  const actionType = reactionActionType(args.emoji);

  patchRowCache(ctx.queryClient, args, (cache) =>
    toggleReactionLocal(cache, args.messageId, actionType, ctx.userId!, false),
  );

  try {
    await ctx.holdDirectWrite?.();
    const { error } = await ctx.supabase
      .from("chat_message_actions")
      .delete()
      .match({
        message_id: args.messageId,
        user_id: ctx.userId,
        action_type: actionType,
      });
    if (error) throw error;
  } catch (err) {
    patchRowCache(ctx.queryClient, args, (cache) =>
      toggleReactionLocal(cache, args.messageId, actionType, ctx.userId!, true),
    );
    const { message } = classifyChatError(err);
    ctx.toast?.({
      title: "Couldn't remove reaction",
      description: message,
    });
    ctx.onError?.({ title: "Couldn't remove reaction", description: message });
  }
}

/**
 * The shared body of the pessimistic row writes (edit, delete, close poll):
 * run the request, merge the row the server returns into a cache that holds
 * it (`mergeHeldServerRow`, so a write to a row the window no longer holds
 * never splices it back in, #2775, #2871), and on any failure toast it,
 * report it through `onError` with `title`, and rethrow. The merge is the
 * confirmation; a Realtime echo of the same row is a no-op. A context with no
 * viewer does nothing.
 */
async function writeHeldRow(
  ctx: ChatActionContext,
  target: RowTarget,
  title: string,
  request: () => Promise<{
    data?: unknown;
    error?: unknown;
    response?: { status: number };
  }>,
): Promise<void> {
  if (!ctx.userId) return;
  try {
    const { data, error, response } = await request();
    if (error || !data) throwApiError(error, response, title);
    patchRowCache(ctx.queryClient, target, (cache) =>
      mergeHeldServerRow(cache, data as RawChatMessage),
    );
  } catch (err) {
    refreshHoldIfRefused(ctx.queryClient, err);
    const { message } = classifyChatError(err);
    ctx.toast?.({ title, description: message });
    ctx.onError?.({ title, description: message });
    throw err;
  }
}

export interface EditMessageArgs extends RowTarget {
  messageId: string;
  content: string;
  /**
   * Members picked while editing (#3835). The ones the message was sent with
   * are kept by the server, so these are only the new ones.
   */
  mentionPicks?: readonly MentionPick[] | null;
  /** Roles picked while editing (#7614), by saved id. */
  rolePicks?: readonly MentionRolePick[] | null;
}

/**
 * Edit a message's content (own messages only — enforced server-side).
 *
 * Not optimistic like `react`/`unreact`: the row the server returns is the
 * one canonical source for the new `content`/`edited_at`, and `mergeServerRow`
 * is already built to treat this as "a pin/edit UPDATE echo" (see its own
 * docstring) — the same merge a Realtime echo of this same edit would apply,
 * so a duplicate echo from Postgres Changes is a harmless no-op. Both merge
 * only into a cache that holds the row (`mergeHeldServerRow`): an edit of a
 * message the window no longer holds must not splice it back in out of
 * order, which would break older-page paging (#2775, #2871).
 *
 * A failure only rejects, with the API's answer: the composer keeps the edit
 * open and says why itself, with Try again where it can work
 * (`composerSendFailure`, #8544), so nothing is said here as well.
 */
export async function editMessage(
  ctx: ChatActionContext,
  args: EditMessageArgs,
): Promise<void> {
  const quiet = { ...ctx, toast: undefined, onError: undefined };
  await writeHeldRow(quiet, args, "Couldn't edit message", () =>
    ctx.apiClient.PATCH("/v1/channels/messages/{messageId}", {
      params: { path: { messageId: args.messageId } },
      body: {
        content: args.content,
        mention_picks: args.mentionPicks?.length
          ? [...args.mentionPicks]
          : undefined,
        role_picks: args.rolePicks?.length ? [...args.rolePicks] : undefined,
      },
    }),
  );
}

export interface SetMessageFlagArgs extends RowTarget {
  messageId: string;
  /** The flag to put on, or `null` to take the message's flag off. */
  flag: ChatMessageFlag | null;
}

/**
 * Put a flag on a message, replace it, or take it off (#3921). Who may is
 * the server's call (`canChangeMessageFlag`); the client offers the control
 * only where it should work (`canFlagMessage` in `./flags`).
 *
 * Not optimistic, like `editMessage`: the row the server returns carries the
 * flag, the flagger and the time, and merging it is both the confirmation and
 * the update. Everyone else's timeline draws it from the Realtime UPDATE
 * echo, which re-merges the same row as a no-op here. A lost race (someone
 * else changed the flag first) is a 409 the toast explains.
 */
export async function setMessageFlag(
  ctx: ChatActionContext,
  args: SetMessageFlagArgs,
): Promise<void> {
  const path = { params: { path: { messageId: args.messageId } } };
  const flag = args.flag;
  await writeHeldRow(
    ctx,
    args,
    flag ? "Couldn't flag message" : "Couldn't remove flag",
    () =>
      flag
        ? ctx.apiClient.PUT("/v1/channels/messages/{messageId}/flag", {
            ...path,
            body: { flag },
          })
        : ctx.apiClient.DELETE("/v1/channels/messages/{messageId}/flag", path),
  );
}

export interface RemoveLinkPreviewArgs extends RowTarget {
  messageId: string;
}

/**
 * The sender's "Remove preview" (#4806): the card goes for everyone and the
 * link stays plain. Not optimistic, like `editMessage`: the row the server
 * returns is the confirmation, and everyone else's timeline drops the card
 * from the Realtime UPDATE echo.
 */
export async function removeLinkPreview(
  ctx: ChatActionContext,
  args: RemoveLinkPreviewArgs,
): Promise<void> {
  await writeHeldRow(ctx, args, "Couldn't remove preview", () =>
    ctx.apiClient.DELETE("/v1/channels/messages/{messageId}/link-preview", {
      params: { path: { messageId: args.messageId } },
    }),
  );
}

export interface SetMessagePinnedArgs extends RowTarget {
  messageId: string;
  /** `true` pins the message for the channel, `false` unpins it. */
  pinned: boolean;
}

/**
 * Pin or unpin a message for everyone who can read its channel (#3723).
 * `channels:manage` only, and at most 50 pins a channel: the API enforces
 * both (`spec/behavior/chat/README.md` § Pinned messages), and a client
 * offers the control only to a holder.
 *
 * Not optimistic, like `setMessageFlag`: the row the server returns carries
 * `is_pinned` and `pinned_at`, and merging it is both the confirmation and the
 * update, so the pinner's row reads Pinned even with Realtime down. Everyone
 * else's timeline draws it from the Realtime UPDATE echo, which re-merges the
 * same row as a no-op here.
 */
export async function setMessagePinned(
  ctx: ChatActionContext,
  args: SetMessagePinnedArgs,
): Promise<void> {
  const path = { params: { path: { messageId: args.messageId } } };
  await writeHeldRow(
    ctx,
    args,
    args.pinned ? "Couldn't pin message" : "Couldn't unpin message",
    () =>
      args.pinned
        ? ctx.apiClient.POST("/v1/channels/messages/{messageId}/pin", path)
        : ctx.apiClient.DELETE("/v1/channels/messages/{messageId}/pin", path),
  );
}

export interface DeleteMessageArgs extends RowTarget {
  messageId: string;
}

/**
 * Soft-delete a message (own message, or any in an accessible channel with
 * `channels:manage` — the permission check is server-side; the client's job
 * is only to offer the control when it's likely to succeed, see
 * `MessageItem`).
 *
 * Not optimistic, for the same reason as `editMessage`: the server response
 * already carries the final `content: '[message deleted]'` / `is_deleted:
 * true` row, so merging it is both the confirmation and the update.
 */
export async function deleteMessage(
  ctx: ChatActionContext,
  args: DeleteMessageArgs,
): Promise<void> {
  await writeHeldRow(ctx, args, "Couldn't delete message", () =>
    ctx.apiClient.DELETE("/v1/channels/messages/{messageId}", {
      params: { path: { messageId: args.messageId } },
    }),
  );
}

export interface ClosePollArgs extends RowTarget {
  messageId: string;
}

/**
 * Close a chat-card poll early (#3794). Its creator or a `channels:manage`
 * holder only (#4046), and refused on a poll that is already closed or past
 * its deadline: the API enforces both
 * (`PollService.close`), the card only offers the control when it should work
 * (`canClosePoll` in `./polls`).
 *
 * Not optimistic, like `deleteMessage`: the server stamps `payload.closed_at`,
 * and the row it returns is merged as the confirmation, so the closer's card
 * draws closed even before the Realtime UPDATE every other client draws it
 * from. A duplicate echo of the same row is a no-op merge.
 */
export async function closePoll(
  ctx: ChatActionContext,
  args: ClosePollArgs,
): Promise<void> {
  await writeHeldRow(ctx, args, "Couldn't close poll", () =>
    ctx.apiClient.POST("/v1/polls/{messageId}/close", {
      params: { path: { messageId: args.messageId } },
    }),
  );
  refreshNeedsYou(ctx.queryClient);
}

export interface CloseCardArgs extends RowTarget {
  messageId: string;
  /** Which card, for the failure toast's words. A sign-up when absent. */
  kind?: "signup" | "form" | "find_time";
}

/** The cards Close takes: a sign-up sheet, a form and Find a time. */
export type ClosableCardKind = NonNullable<CloseCardArgs["kind"]>;

/**
 * Close a sign-up card (#3926 step 2) or a form card (step 3) early: its
 * creator or a `channels:manage` holder, refused on a card already closed or
 * past its end time (`ChatCardService.closeCard`); the card offers it only when it
 * should work (`canCloseCard` in `./card-closing`).
 * Not optimistic, as {@link closePoll} isn't: the stamped row the server
 * returns is merged as the confirmation.
 */
export async function closeCard(
  ctx: ChatActionContext,
  args: CloseCardArgs,
): Promise<void> {
  const title = CLOSE_CARD_FAILED_TITLE[args.kind ?? "signup"];
  await writeHeldRow(ctx, args, title, () =>
    ctx.apiClient.POST("/v1/channels/messages/{messageId}/close", {
      params: { path: { messageId: args.messageId } },
    }),
  );
  refreshNeedsYou(ctx.queryClient);
}

export interface ScheduleFindTimeArgs extends RowTarget {
  messageId: string;
  /** The proposed time the organizer scheduled. */
  optionId: string;
  /** The event they made for it, through the events route. */
  eventId: string;
}

/**
 * Link the event the organizer just made to their Find a time card (#6335):
 * the card records the time and the event, and closes
 * (`ChatFindTimeService.schedule`). Not optimistic, as {@link closeCard}
 * isn't: the stamped row the server returns is merged as the confirmation,
 * and everyone else's card redraws from the Realtime UPDATE.
 */
export async function scheduleFindTime(
  ctx: ChatActionContext,
  args: ScheduleFindTimeArgs,
): Promise<void> {
  await writeHeldRow(ctx, args, "Couldn't link the event to Find a time", () =>
    ctx.apiClient.POST("/v1/channels/messages/{messageId}/schedule", {
      params: { path: { messageId: args.messageId } },
      body: { option_id: args.optionId, event_id: args.eventId },
    }),
  );
}

export interface CardActionArgs extends RowTarget {
  messageId: string;
  actionType: string;
  payload?: Record<string, unknown>;
}

/**
 * Action plumbing for inline-card buttons (RSVP / Vote / Done …). The
 * transport is the NestJS chat actions endpoint. A member has one
 * vote row per message, so for a changed vote the response sets
 * `updated:true` and the cache merges via `applyActionUpdate` (replaces
 * payload on the existing row) instead of `applyReactionInsert` (which would
 * shadow the prior row).
 */
export async function actOnCard(
  ctx: ChatActionContext,
  args: CardActionArgs,
): Promise<void> {
  if (!ctx.userId) return;
  try {
    const { data, error, response } = await ctx.apiClient.POST(
      "/v1/channels/messages/{messageId}/actions",
      {
        params: { path: { messageId: args.messageId } },
        body: {
          action_type: args.actionType,
          // `payload` is `object` in the OpenAPI schema; cast through
          // `unknown` to satisfy openapi-typescript's `Record<string,
          // undefined>` rendering.
          payload: (args.payload ?? undefined) as unknown as undefined,
        },
      },
    );
    if (error || !data) {
      throwApiError(error, response, "Couldn't record action");
    }
    const body = data as {
      action?: RawChatMessageAction;
      updated?: boolean;
    };
    if (body.action) {
      const action = body.action;
      patchRowCache(ctx.queryClient, args, (cache) =>
        body.updated
          ? applyActionUpdate(cache, action)
          : applyReactionInsert(cache, action),
      );
    }
    refreshNeedsYou(ctx.queryClient);
  } catch (err) {
    refreshHoldIfRefused(ctx.queryClient, err);
    const { message } = classifyChatError(err);
    ctx.toast?.({
      title: "Couldn't record action",
      description: message,
    });
    // Same platform-neutral sink `react`/`unreact` fire alongside `toast`
    // (#999) — a caller with no toast (mobile) has no other way to learn a
    // card action (e.g. a poll vote, #528) failed.
    ctx.onError?.({ title: "Couldn't record action", description: message });
  }
}
