import {
  categorySectionKey,
  isDirectChannel,
  type SidebarSectionKey,
} from "@repo/validation";
import type { ChannelSections, GroupableChannel } from "./channel-sections";

/**
 * How a member's chat sidebar is arranged (#2877): Pinned first, then the
 * sections the chapter's grouping produced, each in the chapter's order,
 * filtered and folded as the member chose. Web's rail and mobile's s04 both render this function's
 * output, so each rule below has one implementation. The rule is
 * `spec/behavior/chat/README.md` § Sidebar arrangement; the member's choices
 * come from `GET /v1/chat-sidebar`.
 *
 * Pure: every number it reads (unread, mentions, mute) is the server's, passed
 * in. One exception derives an unread count: `withUnreadThreadChannels` counts
 * a read channel whose thread has new replies as one unread, for arranging
 * only (#5277, #5300), so a folded section keeps those in view too.
 */

/** The fields of a channel row the arrangement reads. */
export interface SidebarChannelLike {
  id: string;
  type: string;
  /**
   * The chapter's order for this channel inside its section, set by an
   * officer dragging it (`PUT /v1/channels/order`); null or absent until its
   * section is first arranged, and always on a DM.
   */
  display_order?: number | null;
}

/** A section as the grouping produced it, in render order. */
export interface SidebarSectionInput<C extends SidebarChannelLike> {
  key: SidebarSectionKey;
  label: string;
  channels: readonly C[];
}

/** Server counts for one channel, from `GET /v1/channels/unread`. */
export interface SidebarUnreadCounts {
  unreadCount: number;
  mentionCount: number;
}

export interface SidebarFilters {
  unreadOnly: boolean;
  hideMuted: boolean;
}

export interface ArrangeSidebarInput<C extends SidebarChannelLike> {
  /** Every section below Pinned, in render order, already grouped. */
  sections: readonly SidebarSectionInput<C>[];
  pinnedIds: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  filters: SidebarFilters;
  /** The channel open right now, which always shows. */
  activeChannelId: string | null;
  /** The title the row shows, which is also what it sorts by. */
  titleOf: (channel: C) => string;
  /**
   * Keyed by channel id; a channel with no entry counts as read. `undefined`
   * means the counts are not known (loading or failed), which is not the same
   * as "nothing unread": Unread only then filters nothing.
   */
  unreadByChannelId: ReadonlyMap<string, SidebarUnreadCounts> | undefined;
  /**
   * Channels whose effective notification level is `off`. `undefined` means
   * the levels are not known, and Hide muted then hides nothing.
   */
  mutedChannelIds: ReadonlySet<string> | undefined;
  /**
   * Whether a channel's plain unread is quiet, for Unread only and what a
   * folded section keeps in view: pass the rows' own rule
   * (`quietsPlainUnread` over `unreadStylingMutedIds`, #6471), so neither
   * keeps a row that draws read. Without it, `mutedChannelIds` decides.
   */
  quietsPlainUnread?: (channelId: string) => boolean;
}

export interface ArrangedSidebarSection<C extends SidebarChannelLike> {
  key: SidebarSectionKey;
  label: string;
  /**
   * The rows to draw: everything that passed the filters, or, while folded,
   * the open channel and every channel with something new for the member
   * (#6053). A folded heading therefore carries no count of its own: what it
   * holds that is new is drawn under it.
   */
  rows: C[];
  collapsed: boolean;
}

export interface ArrangedSidebar<C extends SidebarChannelLike> {
  /** Sections with at least one row that passed the filters, in render order. */
  sections: ArrangedSidebarSection<C>[];
  /**
   * The filters removed every row. The list shows an empty state that offers
   * to clear them, rather than a blank sidebar.
   */
  emptiedByFilters: boolean;
}

const PINNED_SECTION_LABEL = "Pinned";

/** The shape of a TanStack query result these helpers read. */
interface QueryState<T> {
  data?: T | undefined;
  isError: boolean;
}

/**
 * The unread counts the arrangement reads, from `GET /v1/channels/unread`, or
 * `undefined` while they are unknown: not loaded yet, or the last read failed.
 * A failed refetch keeps the old `data` beside `isError`, and filtering on
 * those stale counts would hide a channel that has since mentioned the member,
 * so an error counts as unknown too.
 */
export function sidebarUnreadCounts(
  query: QueryState<
    { channel_id: string; unread_count: number; mention_count: number }[]
  >,
): Map<string, SidebarUnreadCounts> | undefined {
  if (!query.data || query.isError) return undefined;
  return new Map(
    query.data.map((row) => [
      row.channel_id,
      { unreadCount: row.unread_count, mentionCount: row.mention_count },
    ]),
  );
}

/**
 * The channels Hide muted drops, from `GET /v1/channels/notification-preferences`:
 * those whose effective level is `off`. `undefined` while the levels are
 * unknown, for the reason `sidebarUnreadCounts` gives, so the filter then hides
 * nothing. (Web's mute glyph reads the same data differently on purpose: it
 * keeps the last good levels through a failed refetch, because a glyph that
 * vanished would claim a channel is unmuted. A filter errs the other way.)
 */
export function sidebarMutedChannelIds(
  query: QueryState<{ channel_id: string; level: string }[]>,
): Set<string> | undefined {
  return unreadStylingMutedIds(query.isError ? undefined : query.data);
}

/**
 * The muted channels for unread styling (#6471): what a row's bold and pip,
 * and a mark standing for many rows (the phone's Chat tab, web's Channels
 * button, the desktop icon's dot), quiet a channel's plain unread by. Pass the
 * last good levels: TanStack Query keeps a query's `data` through a failed
 * refetch, so pass `data` whatever `isError` says, and the phone, which has no
 * levels on a cold start, falls back to the ones it saved last time
 * (`apps/mobile/lib/chat/unread-first-paint.ts`). `undefined` only while no
 * levels have ever been known, which `quietsPlainUnread` reads as "quiet".
 *
 * Unread styling reads the levels the other way round from Hide muted
 * (`sidebarMutedChannelIds`). A filter that hid on missing data would hide
 * rows; a mark that lit on missing data lights a muted channel the member
 * asked to stay quiet, and on a cold start that is the busiest channel they
 * have. A wrongly quiet mark costs a moment's wait for the levels; a wrongly
 * lit one sends the member looking for nothing.
 */
export function unreadStylingMutedIds(
  levels: readonly { channel_id: string; level: string }[] | undefined,
): Set<string> | undefined {
  if (!levels) return undefined;
  return new Set(
    levels.filter((row) => row.level === "off").map((row) => row.channel_id),
  );
}

/**
 * Whether a channel's plain unread is quieted by a mute, for
 * `countsLookUnread`'s `muted`: the channel is muted, or no levels have ever
 * been known (`unreadStylingMutedIds`). What addresses the member (a mention,
 * a direct message) lights either way, as `countsLookUnread` says.
 *
 * `lit` names channels known to light while the levels are unknown: the
 * phone's chat pushes still in the tray (`unread-first-paint.ts`). A muted
 * channel pushes only what addresses the member, so a push for a channel is
 * reason enough to light it.
 */
export function quietsPlainUnread(
  mutedIds: ReadonlySet<string> | undefined,
  channelId: string,
  lit?: ReadonlySet<string>,
): boolean {
  if (mutedIds) return mutedIds.has(channelId);
  return !lit?.has(channelId);
}

/**
 * The sections below Pinned, from `groupChannelsByCategory`'s result, keyed the
 * way `@repo/validation` spells them: the default group, each category in the
 * chapter's order, the direct messages, then any group a client splits off
 * before grouping (web's System). Labels stay the client's, since each draws
 * its own (web's "Direct messages", s04's "DIRECT").
 */
export function sidebarSections<
  C extends SidebarChannelLike & GroupableChannel,
  K extends { id: string; name: string },
>(
  grouped: ChannelSections<C, K>,
  labels: { channels: string; direct: string },
  system?: { label: string; channels: readonly C[] },
): SidebarSectionInput<C>[] {
  return [
    {
      key: "channels",
      label: labels.channels,
      channels: grouped.uncategorized,
    },
    ...grouped.categories.map(({ category, channels }) => ({
      key: categorySectionKey(category.id),
      label: category.name,
      channels,
    })),
    { key: "direct", label: labels.direct, channels: grouped.direct },
    ...(system ? [{ key: "system" as const, ...system }] : []),
  ];
}

const NO_UNREAD: SidebarUnreadCounts = { unreadCount: 0, mentionCount: 0 };

/**
 * The direct messages order (owner, 2026-11-07, mobile's Messages screen;
 * web's Direct messages list since #3774): newest conversation first by its
 * latest message (`GET /v1/channels/latest`), a conversation with no message
 * after every one with one, then A to Z by the title the row shows. One rule
 * for both clients, so the phone and the web list a member's DMs alike.
 *
 * `latestAt` gives a conversation's latest message time, `undefined` for
 * none. ISO timestamps from one server compare as strings.
 */
export function compareLatestFirst<C extends { id: string }>(
  latestAt: (channel: C) => string | undefined,
  titleOf: (channel: C) => string,
): (a: C, b: C) => number {
  return (a, b) => {
    const at = latestAt(a) ?? "";
    const bt = latestAt(b) ?? "";
    return bt.localeCompare(at) || titleOf(a).localeCompare(titleOf(b));
  };
}

/**
 * Direct conversations as Messages lists them, on the web and the phone:
 * newest first (`compareLatestFirst`), and those the member pinned ahead of
 * the rest (the sort is stable). Returns a new list.
 */
export function orderConversations<T extends { id: string }>(
  conversations: readonly T[],
  by: {
    latestAt: (conversation: T) => string | undefined;
    title: (conversation: T) => string;
    pinned: (conversation: T) => boolean;
  },
): T[] {
  return [...conversations]
    .sort(compareLatestFirst<T>(by.latestAt, by.title))
    .sort((a, b) => Number(!by.pinned(a)) - Number(!by.pinned(b)));
}

/**
 * The order of rows inside a section (owner, 2026-11-11, #4178): the
 * chapter's `display_order` first, a row without one after every row with
 * one, then A to Z by the title the row shows, then id so two rows with one
 * title still sort the same way every time. A chapter nobody has arranged has
 * no `display_order` anywhere, so it reads A to Z, as it did before; so do
 * DMs, which never carry one. Pinned ignores it (`byTitle` in
 * `arrangeChannelSidebar`): pins carry no order of their own.
 *
 * Exported because web's rail computes a drop's new order from the same
 * sequence the section draws.
 */
export function compareChannelOrder<C extends SidebarChannelLike>(
  titleOf: (channel: C) => string,
): (a: C, b: C) => number {
  return (a, b) => {
    const ao = a.display_order ?? null;
    const bo = b.display_order ?? null;
    if (ao !== bo) {
      if (ao === null) return 1;
      if (bo === null) return -1;
      return ao - bo;
    }
    return (
      titleOf(a).localeCompare(titleOf(b)) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  };
}

/**
 * Whether a row addresses the member, which is what the red badge means: an
 * @-mention, or anything unread in a direct message (foundations.md §5).
 */
export function isAddressed(
  channel: Pick<SidebarChannelLike, "type">,
  counts: SidebarUnreadCounts,
): boolean {
  return countsAddressMember(isDirectChannel(channel), counts);
}

/**
 * The number a channel's badge draws, or 0 for none (owner decision
 * 2026-11-07, after a tester: "do I care how many messages got sent"): its
 * mentions, or a direct message's unread count. A channel that is merely
 * unread draws no number; its bold name says so.
 */
export function addressedCount(
  isDirect: boolean,
  counts: SidebarUnreadCounts,
): number {
  if (counts.mentionCount > 0) return counts.mentionCount;
  return isDirect ? counts.unreadCount : 0;
}

/**
 * The chat half of the app icon badge: the sum of the numbers the channel rows
 * draw (`addressedCount`), so the icon never counts what no row shows.
 */
export function addressedUnreadTotal(
  rows: readonly {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  isDirect: (channelId: string) => boolean,
): number {
  let total = 0;
  for (const row of rows) {
    total += addressedCount(isDirect(row.channel_id), {
      unreadCount: row.unread_count,
      mentionCount: row.mention_count,
    });
  }
  return total;
}

/**
 * The counts the phone's Chat and Messages tabs wear, and web's Messages row
 * (#8300; Paul, 2026-12-19): `pings`, the mentions the chapter's channel rows
 * count, and `conversations`, how many direct conversations address the
 * member, one each however long. A channel that is only unread adds nothing.
 * Both 0 while the channels or the counts are unknown: an unknown count is
 * never drawn as a number.
 */
export function chatTabCounts(
  channels: readonly Pick<SidebarChannelLike, "id" | "type">[] | undefined,
  unread: ReadonlyMap<string, SidebarUnreadCounts> | undefined,
): { pings: number; conversations: number } {
  const counts = { pings: 0, conversations: 0 };
  if (!channels || !unread) return counts;
  for (const channel of channels) {
    const row = unread.get(channel.id);
    if (!row) continue;
    if (isDirectChannel(channel)) {
      if (isAddressed(channel, row)) counts.conversations += 1;
    } else {
      counts.pings += row.mentionCount;
    }
  }
  return counts;
}

/** `isAddressed` for a caller that knows only whether the row is a DM. */
export function countsAddressMember(
  isDirect: boolean,
  counts: SidebarUnreadCounts,
): boolean {
  return counts.mentionCount > 0 || (isDirect && counts.unreadCount > 0);
}

/**
 * Whether a row draws as unread (bold name, unread dot). A muted channel
 * stays quiet unless it addresses the member: a mention, or a direct
 * message, gets past a mute as it does for push. Shawn, 2026-11-13 (#3999):
 * the same rule decides what a folded section keeps in view and what Unread
 * only keeps, so neither holds a channel whose row reads as read.
 */
export function countsLookUnread(
  isDirect: boolean,
  counts: SidebarUnreadCounts,
  muted: boolean,
): boolean {
  const addressed = countsAddressMember(isDirect, counts);
  // A mention implies an unread row even if the two counts ever disagree: a
  // red badge on a read-styled row is a contradiction on screen.
  const unread = counts.unreadCount > 0 || addressed;
  return unread && (!muted || addressed);
}

/**
 * Which channels hold a thread, among those listed under it
 * (`sidebarThreadsByChannel`), with replies new to the member (#5277). Thread
 * replies never count toward a channel's own unread (chat README § Message
 * threads), so the rail's Unread only filter and a folded section read this
 * too, or the only sign of those replies would be filtered away. One rule
 * for the phone's channel list and web's rail (#5300).
 */
export function channelsWithUnreadThreads(
  byChannel: ReadonlyMap<string, readonly { readonly unread_count: number }[]>,
): Set<string> {
  const ids = new Set<string>();
  for (const [channelId, threads] of byChannel) {
    if (threads.some((thread) => thread.unread_count > 0)) ids.add(channelId);
  }
  return ids;
}

/**
 * What the arrangement reads as unread (#5277): the server's counts, plus one
 * for a channel whose listed thread has new replies, so Unread only keeps that
 * channel and its thread rows, and a folded section keeps it in view. A
 * row's own badge still reads the server's counts alone. `undefined` (counts
 * unknown) stays `undefined`, so no filter hides a row on missing data.
 */
export function withUnreadThreadChannels(
  counts: ReadonlyMap<string, SidebarUnreadCounts> | undefined,
  unreadThreadChannelIds: ReadonlySet<string>,
): ReadonlyMap<string, SidebarUnreadCounts> | undefined {
  if (!counts || unreadThreadChannelIds.size === 0) return counts;
  const merged = new Map(counts);
  for (const channelId of unreadThreadChannelIds) {
    const own = merged.get(channelId);
    if ((own?.unreadCount ?? 0) === 0)
      merged.set(channelId, {
        unreadCount: 1,
        mentionCount: own?.mentionCount ?? 0,
      });
  }
  return merged;
}

export function arrangeChannelSidebar<C extends SidebarChannelLike>(
  input: ArrangeSidebarInput<C>,
): ArrangedSidebar<C> {
  const {
    sections,
    pinnedIds,
    collapsed,
    filters,
    activeChannelId,
    titleOf,
    unreadByChannelId,
    mutedChannelIds,
  } = input;
  const quiets =
    input.quietsPlainUnread ??
    ((channelId: string) => mutedChannelIds?.has(channelId) ?? false);

  // The counts the filters and folding read (rows read the server's counts
  // directly). A muted channel's plain unread is quiet here (#3999, Shawn
  // 2026-11-13): a folded section doesn't keep it in view and Unread only
  // drops it, as its row (`countsLookUnread`) reads as read. Nothing here
  // changes what the server holds.
  const countsOf = (channel: C): SidebarUnreadCounts => {
    const counts = unreadByChannelId?.get(channel.id) ?? NO_UNREAD;
    if (
      quiets(channel.id) &&
      !countsLookUnread(isDirectChannel(channel), counts, true)
    ) {
      return NO_UNREAD;
    }
    return counts;
  };

  // A filter applies only while its data is known. Hiding rows on missing
  // counts would tell the member "nothing unread" when the truth is "we don't
  // know", the failure the unread rule exists to prevent.
  const applyUnreadOnly = filters.unreadOnly && unreadByChannelId !== undefined;
  const applyHideMuted = filters.hideMuted && mutedChannelIds !== undefined;

  const hasSomethingNew = (channel: C) => {
    const counts = countsOf(channel);
    return counts.unreadCount > 0 || isAddressed(channel, counts);
  };

  const passes = (channel: C, pinned: boolean) => {
    if (pinned || channel.id === activeChannelId) return true;
    if (applyUnreadOnly && !hasSomethingNew(channel)) return false;
    const addressed = isAddressed(channel, countsOf(channel));
    // A mention gets past a mute, the same way it does for push.
    if (applyHideMuted && mutedChannelIds.has(channel.id) && !addressed) {
      return false;
    }
    return true;
  };

  const byTitle = (a: C, b: C) =>
    titleOf(a).localeCompare(titleOf(b)) ||
    // Deterministic between two rows that show the same title.
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const byOrder = compareChannelOrder(titleOf);
  // Channels are always in the chapter's order (Paul, 2026-11-24, #5947:
  // "Channels are in the chapter order. No other sorting needed"; the
  // member's Recent and A–Z sorts of #2877 are gone). Pinned stays A to Z,
  // since pins carry no chapter order.
  const sortRows = (isPinned: boolean) => (isPinned ? byTitle : byOrder);

  const pinned: C[] = [];
  const rest = sections.map((section) => ({
    key: section.key,
    label: section.label,
    channels: [] as C[],
  }));
  let anyChannel = false;
  sections.forEach((section, index) => {
    for (const channel of section.channels) {
      anyChannel = true;
      if (pinnedIds.has(channel.id)) pinned.push(channel);
      else rest[index]!.channels.push(channel);
    }
  });

  const build = (
    key: SidebarSectionKey,
    label: string,
    channels: C[],
    isPinned: boolean,
  ): ArrangedSidebarSection<C> | null => {
    const kept = channels
      .filter((c) => passes(c, isPinned))
      .sort(sortRows(isPinned));
    if (kept.length === 0) return null;
    const folded = collapsed.has(key);
    return {
      key,
      label,
      // Folding hides what the member has read, never what is new (#6053,
      // Discord's collapsed categories): the open channel, so the list always
      // has a row marked current, and every channel with an unread the
      // member would see on its row. A muted channel's plain unread is quiet
      // (`countsOf`), so it folds away like a read one; a mention still shows.
      rows: folded
        ? kept.filter((c) => c.id === activeChannelId || hasSomethingNew(c))
        : kept,
      collapsed: folded,
    };
  };

  const arranged = [
    build("pinned", PINNED_SECTION_LABEL, pinned, true),
    ...rest.map((section) =>
      build(section.key, section.label, section.channels, false),
    ),
  ].filter((section): section is ArrangedSidebarSection<C> => section !== null);

  return {
    sections: arranged,
    emptiedByFilters: anyChannel && arranged.length === 0,
  };
}

/**
 * The sections Fold all or Unfold all writes (#6053), one per section whose
 * state it changes. Fold all folds the headings the member sees (`drawn`, the
 * arrangement's sections), never a section hidden by a pin or a filter, which
 * would otherwise come back folded once unpinned or unfiltered. Unfold all
 * unfolds every folded section of the list (`all`, the arrangement's input),
 * hidden ones included, so nothing stays folded out of sight. Both leave out
 * Pinned, which holds what the member chose to keep in view, and Direct
 * messages, which web lists on its own page and the phone on its Messages tab.
 */
export function foldAllWrites({
  drawn,
  all,
  collapsed,
  fold,
}: {
  drawn: readonly { key: SidebarSectionKey }[];
  all: readonly { key: SidebarSectionKey }[];
  collapsed: ReadonlySet<string>;
  fold: boolean;
}): SidebarSectionKey[] {
  return (fold ? drawn : all)
    .map((section) => section.key)
    .filter(
      (key) =>
        key !== "pinned" && key !== "direct" && collapsed.has(key) !== fold,
    );
}

/**
 * Whether the list waits before it draws: a filter is on and what it reads is
 * still on its way. Drawing first would show every channel, then take rows
 * away under the member's pointer. A read that failed doesn't wait: the filter
 * then hides nothing.
 */
export function filtersWait(
  filters: SidebarFilters,
  reads: { counts: { isPending: boolean }; levels: { isPending: boolean } },
): boolean {
  return (
    (filters.unreadOnly && reads.counts.isPending) ||
    (filters.hideMuted && reads.levels.isPending)
  );
}

// ── Copy ─────────────────────────────────────────────────────────────────────
//
// One wording for both clients. "Pin to top" rather than a bare "Pin": the
// channel menu already has a "Pinned" panel for pinned *messages*, which are
// chapter-wide, and this pin is the member's own.

export const PIN_TO_TOP_LABEL = "Pin to top";
export const UNPIN_FROM_TOP_LABEL = "Unpin from top";

/**
 * A heading's menu (#6053): fold or unfold this section, or every section of
 * the channel list at once. Folding hides only what the member has read.
 */
export const FOLD_ALL_LABEL = "Fold all categories";
export const UNFOLD_ALL_LABEL = "Unfold all categories";
export function foldSectionLabel(label: string, collapsed: boolean): string {
  return collapsed ? `Unfold ${label}` : `Fold ${label}`;
}

export const UNREAD_ONLY_LABEL = "Unread only";
export const HIDE_MUTED_LABEL = "Hide muted";

/**
 * The control both clients keep the two filters behind (mobile since
 * 2026-11-06). "Filters on" lights it while either filter shortens the list.
 * It held a sort too (#2877) until Paul's call of 2026-11-24 (#5947):
 * channels are always in the chapter's order.
 */
export const FILTER_CHANNELS_LABEL = "Filter channels";
export const FILTER_CHANNELS_ON_LABEL = "Filter channels, filters on";

export const NO_MATCHING_CHANNELS = "No channels match your filters.";
export const SHOW_ALL_CHANNELS_LABEL = "Show all channels";

export const SIDEBAR_SAVE_FAILED_TITLE = "Couldn't save your channel list";
export const SIDEBAR_SAVE_FAILED_BODY = "Nothing changed.";

/**
 * The two as one line, for a toast: what the new tree on web and on the
 * phone shows when a fold or a filter didn't save (#6980).
 */
export const SIDEBAR_SAVE_FAILED_LINE = `${SIDEBAR_SAVE_FAILED_TITLE}. ${SIDEBAR_SAVE_FAILED_BODY}`;

// ── The filter symbol's menu ─────────────────────────────────────────────────

/** Which entry of the channel list's filter menu: each app draws its glyph. */
export type ChannelListFilterKind =
  "unread_only" | "hide_muted" | "fold_all" | "unfold_all";

export type ChannelListFilterEntry =
  | "separator"
  | {
      kind: ChannelListFilterKind;
      label: string;
      /** Set on the two filters: whether it is on. */
      checked?: boolean;
      onSelect: () => void;
    };

/**
 * The entries under the channel list's filter symbol in the new tree, the
 * same on web and the phone (#6670, #6980): Unread only, Hide muted, then a
 * line and Fold all or Unfold all, which shows only when there is more than
 * one heading to fold. Unfold all shows once every heading drawn is folded.
 * The writes are `foldAllWrites`'s, so pass `all` as every section before
 * the pins and filters arrange it, or a section a filter hides stays folded
 * out of sight. `filtersOn` lights the symbol.
 */
export function channelListFilterMenu({
  drawn,
  all,
  collapsed,
  filters,
  setFilter,
  setCollapsed,
}: {
  /** The arrangement's sections, as drawn. */
  drawn: readonly { key: SidebarSectionKey; collapsed: boolean }[];
  /** Every section before the pins and filters arrange them. */
  all: readonly { key: SidebarSectionKey }[];
  collapsed: ReadonlySet<string>;
  filters: SidebarFilters;
  setFilter: (
    change: { unread_only: boolean } | { hide_muted: boolean },
  ) => void;
  setCollapsed: (write: {
    sectionKey: SidebarSectionKey;
    collapsed: boolean;
  }) => void;
}): { entries: ChannelListFilterEntry[]; filtersOn: boolean } {
  const foldable = drawn.filter((section) => section.key !== "pinned");
  const allFolded =
    foldable.length > 0 && foldable.every((section) => section.collapsed);
  const entries: ChannelListFilterEntry[] = [
    {
      kind: "unread_only",
      label: UNREAD_ONLY_LABEL,
      checked: filters.unreadOnly,
      onSelect: () => setFilter({ unread_only: !filters.unreadOnly }),
    },
    {
      kind: "hide_muted",
      label: HIDE_MUTED_LABEL,
      checked: filters.hideMuted,
      onSelect: () => setFilter({ hide_muted: !filters.hideMuted }),
    },
  ];
  if (foldable.length > 1) {
    entries.push("separator", {
      kind: allFolded ? "unfold_all" : "fold_all",
      label: allFolded ? UNFOLD_ALL_LABEL : FOLD_ALL_LABEL,
      onSelect: () => {
        for (const sectionKey of foldAllWrites({
          drawn,
          all,
          collapsed,
          fold: !allFolded,
        })) {
          setCollapsed({ sectionKey, collapsed: !allFolded });
        }
      },
    });
  }
  return { entries, filtersOn: filters.unreadOnly || filters.hideMuted };
}
