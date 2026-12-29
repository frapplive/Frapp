import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueryClient } from "@tanstack/react-query";
import { emptyCache, mergeKeptTail } from "@repo/chat-core/cache";
import {
  FIRST_CHUNK_CHANNEL_LIMIT,
  FIRST_CHUNK_MAX_AGE_MS,
  TAIL_ROW_FORMAT,
  hasServerRows,
  seedQuery,
} from "@repo/chat-core/first-chunk";
import {
  chatMessagesKey,
  type ChannelCache,
  type RawChatMessage,
  type RawChatMessageAction,
} from "@repo/chat-core/types";
import { CHANNEL_LIST_KEY } from "@repo/hooks";
import {
  type KeptOwnPart,
  type KeptShellPartName,
} from "@repo/hooks/kept-shell";
import {
  forgetKeptChatBackgrounds,
  keptChatBackgroundEntries,
  type KeptChatBackground,
} from "@repo/hooks/kept-chat-backgrounds";
import { sessionStore } from "@/lib/session-store";
import { CHANNEL_MESSAGES_GC_TIME } from "@repo/chat-core/channel-cache-life";
import { holdBlockFloor } from "./kept-block-floor";

/**
 * What the phone keeps of chat between launches, so a cold start (or the
 * reload an over-the-air update makes) paints the member's chat at once and
 * the network reconciles underneath (#5768). The phone's counterpart of web's
 * first chunk (`apps/web/lib/chat/first-chunk-cache.ts`): the limits, the
 * tail encoding, the tail filter and the seed are shared with it
 * (`@repo/chat-core/first-chunk`). The rules for what is
 * kept on a device: `spec/ui/resilience/caching.md` § Cache Layers.
 *
 * Without it a launch waited on `/v1/users/me`, the channel list and, into a
 * channel, its messages before the launch logo could lift, and the logo's
 * 4 s cap (`lib/launch/launch-gate.ts`) was where many opens ended.
 *
 * ## What it is not
 *
 * Not a query-cache persister. `caching.md` rules that out because a persister
 * restores keys that carry no identity (`["user","me"]`, `["settings"]`) to
 * whoever signs in next. This keeps five named things and nothing else, each
 * filed under the **Supabase auth uid** it was read for (and the chapter, for
 * chapter-scoped ones), and reads them back only for the identity the live
 * session names.
 *
 * ## What it holds
 *
 * - **`/v1/users/me`, whole, in the keychain** (SecureStore, through the
 *   session's own store, `lib/session-store.ts`). Web keeps only the viewer's `users.id`
 *   and never seeds `["user","me"]`, because a partial profile there would be
 *   a worse bug than a slow one; the phone's chat runtime, chat home and the
 *   thread all read `users.id` through `["user","me"]`
 *   (`useViewerUserId`), so the phone keeps the whole row instead of a part.
 *   It holds personal details, which is why it is encrypted at rest like the
 *   sign-in itself (Paul, 2026-11-20). `users.id` never changes for an auth
 *   uid, so a write made under the seeded id is made under the id the live
 *   read gives.
 * - **The channel list** (`["channels"]`), exactly as the query holds it.
 * - **Message tails**: the newest confirmed rows of the last few channels the
 *   member opened, in the wire shape at {@link TAIL_ROW_FORMAT}, rehydrated
 *   through `mergeKeptTail`.
 * - **Each recently opened channel's background**: its paint key (never a
 *   signed photo address), for a conversation opened before the channel list
 *   (#8037, `@repo/hooks/kept-chat-backgrounds`). Never seeded into a query;
 *   handed to that module at launch. Not aged: the channel's own read
 *   corrects it.
 * - **The block list's floor**: the ids the last ready read named, never
 *   seeded into the block list's query (that would report a list nobody read
 *   as `ready`, `applyConfirmedBlockChange`'s warning in `@repo/hooks`), but
 *   unioned into the thread's block state until the live list has been read
 *   (`kept-block-floor.ts`, `use-thread-block-list.ts`), as web's floor is (#2688). Not aged, for
 *   web's reason: the tails it guards are rewritten fresh while keeping old
 *   verdicts, so a floor that expired first would un-hide them.
 *
 * ## Failure posture
 *
 * Every entry point swallows. A failure costs one ordinary cold launch.
 */

/** Every key this cache and the shell rows write starts with this. */
const FIRST_PAINT_PREFIX = "frapp.firstpaint.";
const PREFIX = FIRST_PAINT_PREFIX;

/** The keychain key for the profile: one per phone, tagged with its auth uid. */
export const ME_KEY = "frapp.firstpaint.me";

/**
 * The encoding of what is kept. A copy in any other is ignored and replaced
 * by the next write. Tails also carry `rowFormat`, the shared tail encoding.
 */
export const FIRST_PAINT_FORMAT = 2;

/**
 * The parts kept under a member and chapter. The shell's rows
 * (`kept-shell.ts`) are read, never seeded, but filed under this prefix so
 * `forgetFirstPaint` drops them with the rest.
 */
type ScopedPart =
  | "channels"
  | "blocks"
  | "tails"
  | "backgrounds"
  | KeptShellPartName
  | KeptOwnPart;

interface KeptAnswer<T> {
  cachedAt: number;
  data: T;
}

export interface KeptTail {
  channelId: string;
  cachedAt: number;
  rowFormat: number;
  rows: RawChatMessage[];
  /** What was on those rows; absent from a tail an older build wrote. */
  actions?: RawChatMessageAction[];
}

export interface FirstPaint {
  me: KeptAnswer<object> | null;
  channels: KeptAnswer<unknown[]> | null;
  blockFloor: string[] | null;
  tails: KeptTail[];
  /**
   * What each recently opened channel's background resolved to (#8037,
   * `@repo/hooks/kept-chat-backgrounds`): a guess for a conversation opened
   * before the channel list, never seeded into a query. Not aged, as the
   * floor isn't: the channel's own read corrects it.
   */
  backgrounds: KeptChatBackground[];
}

const EMPTY: FirstPaint = {
  me: null,
  channels: null,
  blockFloor: null,
  tails: [],
  backgrounds: [],
};

/**
 * Bumped by {@link forgetFirstPaint}. A write captures it when its scope
 * starts and is dropped once it has moved, so a write still pending when the
 * member signs out can't put their copy back after the wipe.
 */
let generation = 0;

export function firstPaintGeneration(): number {
  return generation;
}

/**
 * The scope's key for one part: the auth uid, known as soon as the session is
 * restored, and the chapter, with a stable name for a token that names none
 * (the unread memory's scoping, `lib/chat/unread-memory.ts`).
 */
export function firstPaintKey(
  userId: string,
  chapterId: string | null,
  part: ScopedPart,
): string {
  return `${PREFIX}${userId}.${chapterId ?? "sole"}.${part}`;
}

function fresh(cachedAt: unknown, now: number): cachedAt is number {
  return (
    typeof cachedAt === "number" &&
    cachedAt <= now &&
    now - cachedAt <= FIRST_CHUNK_MAX_AGE_MS
  );
}

function parse(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function current(
  row: Record<string, unknown> | null,
): row is Record<string, unknown> {
  return row?.format === FIRST_PAINT_FORMAT;
}

function readMe(
  raw: string | null,
  userId: string,
  now: number,
): KeptAnswer<object> | null {
  const row = parse(raw);
  if (!current(row) || row.authUid !== userId || !fresh(row.cachedAt, now)) {
    return null;
  }
  const data = row.data;
  return data && typeof data === "object"
    ? { cachedAt: row.cachedAt, data }
    : null;
}

function readChannels(
  raw: string | null | undefined,
  now: number,
): KeptAnswer<unknown[]> | null {
  const row = parse(raw);
  if (!current(row) || !fresh(row.cachedAt, now) || !Array.isArray(row.data)) {
    return null;
  }
  return { cachedAt: row.cachedAt, data: row.data };
}

function readFloor(raw: string | null | undefined): string[] | null {
  const row = parse(raw);
  if (!current(row) || !Array.isArray(row.ids)) return null;
  return row.ids.every((id) => typeof id === "string")
    ? (row.ids as string[])
    : null;
}

function readTails(raw: string | null | undefined, now: number): KeptTail[] {
  const row = parse(raw);
  if (!current(row) || !Array.isArray(row.tails)) return [];
  return row.tails.filter(
    (tail): tail is KeptTail =>
      !!tail &&
      typeof tail === "object" &&
      typeof (tail as KeptTail).channelId === "string" &&
      (tail as KeptTail).rowFormat === TAIL_ROW_FORMAT &&
      fresh((tail as KeptTail).cachedAt, now) &&
      Array.isArray((tail as KeptTail).rows),
  );
}

function readBackgrounds(raw: string | null | undefined): KeptChatBackground[] {
  const row = parse(raw);
  return current(row) ? keptChatBackgroundEntries(row.entries) : [];
}

/** Everything kept for this member and chapter, or nothing. */
export async function readFirstPaint(
  userId: string,
  chapterId: string | null,
  now: number = Date.now(),
): Promise<FirstPaint> {
  try {
    const parts: ScopedPart[] = ["channels", "blocks", "tails", "backgrounds"];
    const [me, rows] = await Promise.all([
      sessionStore.getItem(ME_KEY),
      AsyncStorage.multiGet(
        parts.map((part) => firstPaintKey(userId, chapterId, part)),
      ),
    ]);
    const [channels, blocks, tails, backgrounds] = rows.map(([, raw]) => raw);
    return {
      me: readMe(me, userId, now),
      channels: readChannels(channels, now),
      blockFloor: readFloor(blocks),
      tails: readTails(tails, now),
      backgrounds: readBackgrounds(backgrounds),
    };
  } catch {
    return EMPTY;
  }
}

/**
 * Deletes every row kept on this phone for another member or another chapter,
 * the shell's rows with chat's: after a switch, and for a member whose sign-in
 * no longer names the chapter they lost, which the gate's own check can't see
 * (#8691). Best effort: none of them could be drawn here anyway.
 */
export function sweepOtherScopes(
  userId: string,
  chapterId: string | null,
): void {
  const mine = `${PREFIX}${userId}.${chapterId ?? "sole"}.`;
  void Promise.resolve()
    .then(() => AsyncStorage.getAllKeys())
    .then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(PREFIX) && !key.startsWith(mine))
          .map((key) => AsyncStorage.removeItem(key)),
      ),
    )
    .catch(() => undefined);
}

/** One write of the scope that captured `writeGeneration`, or nothing. */
function write(writeGeneration: number, run: () => Promise<void>): void {
  if (writeGeneration !== generation) return;
  void run().catch(() => undefined);
}

export function writeKeptMe(
  writeGeneration: number,
  userId: string,
  data: unknown,
  cachedAt: number,
): void {
  write(writeGeneration, async () =>
    sessionStore.setItem(
      ME_KEY,
      JSON.stringify({
        format: FIRST_PAINT_FORMAT,
        authUid: userId,
        cachedAt,
        data,
      }),
    ),
  );
}

export function writeKeptChannels(
  writeGeneration: number,
  userId: string,
  chapterId: string | null,
  data: unknown,
  cachedAt: number,
): void {
  write(writeGeneration, () =>
    AsyncStorage.setItem(
      firstPaintKey(userId, chapterId, "channels"),
      JSON.stringify({ format: FIRST_PAINT_FORMAT, cachedAt, data }),
    ),
  );
}

export function writeKeptBlockFloor(
  writeGeneration: number,
  userId: string,
  chapterId: string | null,
  ids: readonly string[],
): void {
  write(writeGeneration, () =>
    AsyncStorage.setItem(
      firstPaintKey(userId, chapterId, "blocks"),
      JSON.stringify({ format: FIRST_PAINT_FORMAT, ids }),
    ),
  );
}

export function writeKeptTails(
  writeGeneration: number,
  userId: string,
  chapterId: string | null,
  tails: readonly KeptTail[],
): void {
  write(writeGeneration, () =>
    AsyncStorage.setItem(
      firstPaintKey(userId, chapterId, "tails"),
      JSON.stringify({ format: FIRST_PAINT_FORMAT, tails }),
    ),
  );
}

export function writeKeptBackgrounds(
  writeGeneration: number,
  userId: string,
  chapterId: string | null,
  entries: readonly KeptChatBackground[],
): void {
  write(writeGeneration, () =>
    AsyncStorage.setItem(
      firstPaintKey(userId, chapterId, "backgrounds"),
      JSON.stringify({ format: FIRST_PAINT_FORMAT, entries }),
    ),
  );
}

/**
 * The most the kept tails may weigh, as JSON characters. They are one
 * AsyncStorage value, which Android keeps in SQLite, where a value over about
 * 2 MB cannot be read back; `readFirstPaint` then loses the whole first
 * paint, not just the tails. Ten channels of ordinary messages are far below
 * it; ten of long pasted minutes are not. Each character is at most three
 * bytes for nearly all text, so this stays under 2 MB.
 */
export const KEPT_TAILS_MAX_CHARS = 600_000;

/**
 * The tails with `tail` first, at most `FIRST_CHUNK_CHANNEL_LIMIT` and
 * `KEPT_TAILS_MAX_CHARS`, dropping the channels read longest ago first: only
 * channels the member opened are written (read-aheads are not), and the one
 * opened last is the one a swipe left on Chat home brings back.
 */
export function withTail(
  tails: readonly KeptTail[],
  tail: KeptTail,
): KeptTail[] {
  const kept = [
    tail,
    ...tails.filter((other) => other.channelId !== tail.channelId),
  ].slice(0, FIRST_CHUNK_CHANNEL_LIMIT);
  while (
    kept.length > 1 &&
    JSON.stringify(kept).length > KEPT_TAILS_MAX_CHARS
  ) {
    kept.pop();
  }
  return kept;
}

export function withoutTail(
  tails: readonly KeptTail[],
  channelId: string,
): KeptTail[] {
  return tails.filter((tail) => tail.channelId !== channelId);
}

/**
 * Fills the query cache from the kept copy wherever nothing is there yet,
 * with the copy's own age, marked stale so the server's answer replaces it
 * (`seedQuery`). A fetch that already answered outranks anything on disk.
 */
export function seedFirstPaint(
  queryClient: QueryClient,
  kept: FirstPaint,
): void {
  if (kept.me && queryClient.getQueryData(["user", "me"]) === undefined) {
    seedQuery(queryClient, ["user", "me"], kept.me.data, kept.me.cachedAt);
  }
  if (
    kept.channels &&
    queryClient.getQueryData(CHANNEL_LIST_KEY) === undefined
  ) {
    seedQuery(
      queryClient,
      CHANNEL_LIST_KEY,
      kept.channels.data,
      kept.channels.cachedAt,
    );
  }
  for (const tail of kept.tails) {
    const key = chatMessagesKey(tail.channelId);
    const existing = queryClient.getQueryData<ChannelCache>(key);
    if (hasServerRows(existing)) continue;
    // Kept as long as the thread keeps a channel it showed, not TanStack's
    // five minutes for a query nothing observes: a channel saved here must
    // still paint when it is opened an hour after launch, into a network
    // outage after the phone comes back from the background (FRAPP-MOBILE-2C).
    queryClient.getQueryCache().build(
      queryClient,
      queryClient.defaultQueryOptions({
        queryKey: key,
        gcTime: CHANNEL_MESSAGES_GC_TIME,
      }),
    );
    // Merged onto what is there: the outbox's queued rows keep their place.
    seedQuery(
      queryClient,
      key,
      mergeKeptTail(existing ?? emptyCache(), tail),
      tail.cachedAt,
    );
  }
}

/**
 * Drops every member's kept copy on this phone. Sign-out and an account swap
 * call it through `clearProductQueryCache`, and the generation bump stops any
 * write still pending from the outgoing scope. Best effort.
 */
export function forgetFirstPaint(): void {
  generation += 1;
  holdBlockFloor(null);
  forgetKeptChatBackgrounds();
  void Promise.resolve()
    .then(() => sessionStore.removeItem(ME_KEY))
    .catch(() => undefined);
  void removeKept(() => true);
}

/** Drops these parts of every member's kept copy, and nothing else. */
export function forgetFirstPaintParts(
  parts: readonly ScopedPart[],
): Promise<void> {
  return removeKept((key) => parts.some((part) => key.endsWith(`.${part}`)));
}

async function removeKept(which: (key: string) => boolean): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(PREFIX) && which(key))
        .map((key) => AsyncStorage.removeItem(key)),
    );
  } catch {
    // Best effort.
  }
}
