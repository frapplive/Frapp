/**
 * Where a channel's unread messages start, and the way back to them (#6052):
 * a "New messages" divider above the first one, and a pill pointing to it
 * while it is off screen, as Discord's and Slack's threads draw them. The
 * rules live here; the per-visit state is `useNewMessages`
 * (`./use-new-messages.ts`), which both threads use, each with its own scroll
 * geometry as with `@repo/chat-core/jump-to-latest`. Here rather than in
 * chat-core because this package doesn't depend on chat-core.
 *
 * ## Taken once, when the channel opens
 *
 * Opening a channel stamps its read cursor to the server's clock
 * (`spec/behavior/chat/README.md` § Read Receipts), and so does every message
 * that lands while the member looks at it. A divider read from the live
 * cursor would therefore vanish the moment the channel opened, and move down
 * under the member as they read. So the thread takes the cursor, the count
 * and when the first unread was sent once, from what the unread counts said
 * as the channel opened (`GET /v1/channels/unread`, which the app already
 * holds for the channel list), and keeps them for the visit: a later stamp moves neither the
 * divider nor the pill's count.
 *
 * The count is the server's (`unread_count`), never re-counted here: it
 * excludes the cases a client can't see (§ Read Receipts). It never places
 * the divider: the cursor does, with the time of the first unread message
 * (`first_unread_at`, taken with them) settling it without paging back to the
 * cursor through history the count leaves out (#6660).
 *
 * A thread opened before the counts first answer, or on a stale copy of them
 * (a phone launched or resumed from a push, a web reload), would have no mark.
 * So the stamp that opens the channel answers with the cursor and counts it
 * replaced (`previous`, #6081), and a visit whose counts mark nothing takes
 * that answer instead ({@link adoptStampArrival}).
 *
 * A conversation can also stay mounted under something opened over it. Each
 * time it is come back to is another visit, and the stamp that reads it then
 * says what arrived meanwhile, so the divider goes there.
 */

/** What the counts said for one channel as it opened. */
export interface UnreadArrival {
  /** `unread_count`: the server's, never re-derived. */
  unread: number;
  /** `last_read_at`: the member's read cursor, `null` if never opened. */
  lastReadAt: string | null;
  /**
   * `first_unread_at`: when the first message the count counts was sent,
   * `null` when nothing is unread. Absent from an API older than #6660.
   */
  firstUnreadAt?: string | null;
}

/**
 * One channel's row of a `GET /v1/channels/unread` answer, read defensively:
 * the cache entry is typed `unknown` where it is read, and an older API sends
 * no `last_read_at`. `null` while there is no answer, or no row for the
 * channel.
 */
export function readArrival(
  counts: unknown,
  channelId: string | null,
): UnreadArrival | null {
  if (!channelId || !Array.isArray(counts)) return null;
  for (const row of counts as unknown[]) {
    if (!row || typeof row !== "object") continue;
    const entry = row as {
      channel_id?: unknown;
      unread_count?: unknown;
      last_read_at?: unknown;
      first_unread_at?: unknown;
    };
    if (entry.channel_id !== channelId) continue;
    const unread = entry.unread_count;
    if (typeof unread !== "number" || unread < 0) return null;
    const lastReadAt =
      typeof entry.last_read_at === "string" ? entry.last_read_at : null;
    const firstUnreadAt =
      typeof entry.first_unread_at === "string" ? entry.first_unread_at : null;
    return { unread, lastReadAt, firstUnreadAt };
  }
  return null;
}

/**
 * What the stamp that opened a channel replaced (#6081): its answer's
 * `previous`, read by the same rules as {@link readArrival}. `null` when the
 * answer has none (an older API, a channel gone, a read that failed).
 */
export function readStampArrival(
  answer: unknown,
  channelId: string | null,
): UnreadArrival | null {
  if (!answer || typeof answer !== "object") return null;
  const previous = (answer as { previous?: unknown }).previous;
  return previous ? readArrival([previous], channelId) : null;
}

/** What a visit's first stamp answered (`useConversationReadCursor`). */
export interface StampArrival {
  /** What the server counted before the stamp. */
  arrival: UnreadArrival;
  /**
   * The conversation was come back to after something was over it, and not
   * opened.
   */
  back: boolean;
}

/**
 * Which arrival a visit keeps once its first stamp answers (#6081). As the
 * channel opens, the counts the thread took win when they mark something: they
 * are what the member saw on the channel list, and a visit already on its way
 * must not restart. The stamp's answer wins when they mark nothing, which is
 * when they were missing or stale: a phone launched or resumed from a push,
 * or a web reload whose first counts answered after the stamp and already
 * count the channel read. Come back to, `held` is from the visit before, so
 * the answer wins when it marks something. Returns `held` itself when it
 * stands, so it can be stored without a render loop.
 */
export function adoptStampArrival(
  held: UnreadArrival | null,
  { arrival, back }: StampArrival,
): UnreadArrival | null {
  if (back) return newMessagesMark(arrival) ? arrival : held;
  return newMessagesMark(held) ? held : arrival;
}

/** What an open keeps for its visit: where reading stopped, and how much is new. */
export interface NewMessagesMark {
  lastReadAt: string;
  count: number;
  /**
   * When the first unread message was sent, from the same counts (#6660).
   * Lets the divider land on a loaded row without paging back to the cursor
   * through imported history. Absent or `null` when the counts didn't say.
   */
  firstUnreadAt?: string | null;
}

/**
 * The mark an open takes, or `null` for none. Nothing new, no mark. A channel
 * never opened has no cursor, and the server counts its whole history: a
 * divider above its first message would send a new member to the start of a
 * channel's history, so it opens at the newest message with no divider, as
 * Slack's does for a channel just joined.
 */
export function newMessagesMark(
  arrival: UnreadArrival | null,
): NewMessagesMark | null {
  if (!arrival || arrival.unread <= 0 || arrival.lastReadAt === null) {
    return null;
  }
  if (Number.isNaN(Date.parse(arrival.lastReadAt))) return null;
  const first = arrival.firstUnreadAt ?? null;
  return {
    lastReadAt: arrival.lastReadAt,
    count: arrival.unread,
    firstUnreadAt:
      first !== null && !Number.isNaN(Date.parse(first)) ? first : null,
  };
}

/** One row of the thread, oldest first. */
export interface NewMessagesRow {
  /** Its stable key: `client_message_id`, unchanged through confirmation. */
  id: string;
  createdAt: string;
  /** The viewer's own message, sent or still sending. Never new to them. */
  own: boolean;
  /**
   * Drawn with nothing to read: a blocked member's tombstone or a deleted
   * message. Never new either; neither is counted (§ Read Receipts).
   */
  silent: boolean;
  /**
   * A kind the server's count never includes (`get_channel_unread_counts`):
   * an imported archive message, or a `#chapter-audit` entry. Never new
   * either, so the divider can't land in imported history the count left out.
   * {@link uncountedMessage} reads it off a message; required, so no thread
   * can leave it out.
   */
  uncounted: boolean;
}

/**
 * Whether a message is of a kind the unread count skips, by the same rule as
 * `get_channel_unread_counts` (the latest migration under
 * `supabase/migrations/` that re-creates it): `kind = 'imported'`, or a
 * `system_audit` row whose `client_message_id` starts `audit:`.
 */
export function uncountedMessage(message: {
  kind?: string | null;
  client_message_id?: string | null;
}): boolean {
  if (message.kind === "imported") return true;
  return (
    message.kind === "system_audit" &&
    (message.client_message_id ?? "").startsWith("audit:")
  );
}

/**
 * Where the divider goes:
 *
 * - `{ at: "row", id }`: above that row, the first message after the cursor
 *   that is someone else's and has something to read.
 * - `{ at: "older" }`: above everything loaded. The loaded rows don't reach
 *   back to the cursor and none of them is new to the member yet, or all of
 *   them are, so the first new one is in history still to load.
 * - `null`: no divider. No mark, or nothing new among rows that reach back to
 *   the cursor (the count was ahead of what is left: a message deleted since).
 *
 * Rows that don't reach the cursor can still settle it (#6660): the mark's
 * `firstUnreadAt` is when the first counted message after the cursor was
 * sent, so a loaded counted row at or before that time is the first one, and
 * nothing older needs loading. This holds for a stale mark too (a phone
 * resumed from a push): messages that arrived since are later, never earlier.
 * A first unread deleted since leaves every loaded row later than the time,
 * and the thread pages back as before. The count is never used for this: a
 * stale count is met by newer rows and would put the line too late.
 */
export type DividerPlace = { at: "row"; id: string } | { at: "older" } | null;

export function placeNewMessagesDivider(
  rows: readonly NewMessagesRow[],
  mark: NewMessagesMark | null,
  hasOlder: boolean,
): DividerPlace {
  if (!mark || rows.length === 0) return null;
  const cursor = Date.parse(mark.lastReadAt);
  const first = mark.firstUnreadAt ? Date.parse(mark.firstUnreadAt) : null;
  // Without older history the loaded rows are the channel's whole history,
  // so they reach the cursor whether or not one of them is older than it.
  let reachesCursor = !hasOlder;
  for (const row of rows) {
    const at = Date.parse(row.createdAt);
    if (!(at > cursor)) {
      reachesCursor = true;
      continue;
    }
    if (row.own || row.silent || row.uncounted) continue;
    if (reachesCursor || (first !== null && at <= first)) {
      return { at: "row", id: row.id };
    }
    return { at: "older" };
  }
  return reachesCursor ? null : { at: "older" };
}

/**
 * Where the divider is against the viewport: above what is on screen (the
 * member has read down past it, or it is in history not loaded yet), on
 * screen, or below (the member scrolled back above it).
 */
export type DividerSide = "above" | "shown" | "below";

/** Which way the pill's arrow points, or `null` while there is no pill. */
export type PillDirection = "up" | "down";

/**
 * What the pill remembers about this visit. `seen`: the divider has been on
 * screen. `readThrough`: after that, the member reached the newest message,
 * so there is nothing left to point at. `dismissed`: they pressed Mark as
 * read, which also takes the divider away, as Discord's does.
 */
export interface PillProgress {
  seen: boolean;
  readThrough: boolean;
  dismissed: boolean;
}

export const PILL_START: PillProgress = Object.freeze({
  seen: false,
  readThrough: false,
  dismissed: false,
});

/**
 * The visit's progress after the thread reports where the divider is and
 * whether the member is at the newest message. The same object when nothing
 * changed, so it can be stored without a render loop.
 */
export function advancePill(
  progress: PillProgress,
  side: DividerSide | null,
  atNewest: boolean,
): PillProgress {
  const seen = progress.seen || side === "shown";
  const readThrough = progress.readThrough || (seen && atNewest);
  if (seen === progress.seen && readThrough === progress.readThrough) {
    return progress;
  }
  return { ...progress, seen, readThrough };
}

/**
 * The pill's arrow, or `null` for no pill. Shown while the divider is off
 * screen, until the member has read through to the newest message after
 * seeing it, or pressed Mark as read. A divider in unloaded history is above.
 */
export function pillDirection(
  place: DividerPlace,
  side: DividerSide | null,
  progress: PillProgress,
): PillDirection | null {
  if (!place || progress.dismissed || progress.readThrough) return null;
  if (place.at === "older") return "up";
  if (side === "above") return "up";
  if (side === "below") return "down";
  return null;
}

/**
 * Where the divider sits against the rows on screen, by index into the
 * thread's rows oldest first (the phone turns its inverted list's indices
 * round first). `first` and `last` are the lowest and highest index on screen.
 * `null` when nothing is on screen yet, or the row is not in the list.
 */
export function dividerSide(
  dividerIndex: number,
  visible: { first: number; last: number } | null,
): DividerSide | null {
  if (!visible || dividerIndex < 0) return null;
  if (dividerIndex < visible.first) return "above";
  if (dividerIndex > visible.last) return "below";
  return "shown";
}

/**
 * How many older pages the thread reads looking for the first new message,
 * when the member asks for it from the pill. A hundred rows a page
 * (`OLDER_PAGE_LIMIT`), so about a thousand messages back; past that it goes
 * as far as it got.
 */
export const NEW_MESSAGES_SEEK_MAX_PAGES = 10;

/** The divider's words. */
export const NEW_MESSAGES_DIVIDER_LABEL = "New messages";

/** "1 new message", "12 new messages", "99+ new messages". */
export function newMessagesCountLabel(count: number): string {
  if (count === 1) return "1 new message";
  return `${count > 99 ? "99+" : count} new messages`;
}

/** The pill's accessible name: what it says, and where it goes. */
export function newMessagesPillLabel(
  count: number,
  direction: PillDirection,
): string {
  const where = direction === "up" ? "above" : "below";
  return `${newMessagesCountLabel(count)} ${where}. Jump to the first one`;
}
