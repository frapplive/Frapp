import { failureLine } from "@repo/hooks/error-copy";
import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  FILTER_CHANNELS_LABEL,
  FILTER_CHANNELS_ON_LABEL,
  NO_MATCHING_CHANNELS,
  SIDEBAR_SAVE_FAILED_LINE,
  UNREAD_ONLY_LABEL,
  addressedCount,
  arrangeChannelSidebar,
  filtersWait,
  channelsWithUnreadThreads,
  channelListFilterMenu,
  countsLookUnread,
  groupChannelsByCategory,
  quietsPlainUnread,
  sidebarMutedChannelIds,
  sidebarSections,
  sidebarUnreadCounts,
  unreadAnnouncement,
  unreadStylingMutedIds,
  useCategories,
  useChannelNotificationPreferences,
  useChannelUnreadCounts,
  useChannels,
  useChapterChatBackgroundWhile,
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  usePermissionList,
  withUnreadThreadChannels,
  CHAPTER_CHANNELS_WORDS,
  type ChannelListFilterKind,
  type ChapterCategoryRow,
  useSidebarThreads,
} from "@repo/hooks";
import { useChannelsLand, useHomePlaces } from "@repo/hooks/home-places";
import { useKeptShell, useWhileOut } from "@repo/hooks/kept-shell";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  unreadJumpRowKey,
  unreadJumpTargets,
  type UnreadJumpTarget,
} from "@repo/hooks/unread-jump";
import {
  CHANNEL_LIST_WORDS,
  canCreateChannel,
  isDirectChannel,
  showAllLabel,
} from "@repo/validation";
import { color, radius, size, space } from "../theme";
import { IconButton } from "../ui/button";
import { Menu, type MenuEntry, useMenu, useThingMenu } from "../ui/menu";
import { Group, Row, type SpokenAction } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { channelPinnedPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { AskChatRows } from "./ask-chat-rows";
import { useChannelRowMenus } from "./channel-row-menu";
import { ThreadRows } from "./thread-rows";
import { UnreadCount, UnreadDot } from "../ui/unread-marks";

/**
 * A fold or a filter that didn't save: the hook re-reads what is saved,
 * and this says so, in web's words.
 */
const SAVE_FAILED = {
  onError: (error: unknown) =>
    errorToast({
      line: failureLine(error, SIDEBAR_SAVE_FAILED_LINE),
      track: "channel-list: sidebar save failed line",
    }),
};

/** Each filter entry's glyph (the entries are `channelListFilterMenu`'s). */
const FILTER_SYMBOL: Record<ChannelListFilterKind, SymbolName> = {
  unread_only: "unread",
  hide_muted: "channel",
  fold_all: "open",
  unfold_all: "expand",
};

/** A channel, as far as the list reads it. */
export type ListedChannel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
  is_default?: boolean;
  can_post?: boolean;
};

/**
 * The chapter's channels on the Chat tab (#6851, the phone's half of
 * R6Side): Pinned first, then each category in the chapter's order, each
 * under a heading that folds. A folded category keeps showing what is
 * unread in it, and Unread only is one flat list with a way back to all.
 *
 * Nothing about the order is decided here: it is `arrangeChannelSidebar`
 * in `@repo/hooks`, the rule web's sidebar reads, and a fold or a filter is
 * saved to the member's account, so it follows them between the phone and
 * the web. The words are web's (`CHANNEL_LIST_WORDS`).
 *
 * A row shows a count only where something addresses the member (a
 * mention), a dot where there is something new, and nothing where the
 * counts could not be read: unknown is never drawn as read. Direct
 * messages are not here; they are the Messages tab.
 *
 * Unread only, Hide muted and Fold all are under the filter symbol at the
 * right end of the line over the list, the entries, order and words of
 * web's (#6980). The symbol wears the chapter's colour while a filter is on;
 * it holds only how the list is viewed.
 *
 * A long press on a row opens that channel's own menu (#7833,
 * `useChannelRowMenus`), and whoever may make channels has a + beside the
 * filter symbol for New channel, as web's sidebar does. A long press on a
 * category's heading opens that category's menu: New channel there and,
 * for an officer who manages channels, Arrange channels (#7696; out of the
 * filter menu since #7899, which is the view's, not the officer's), Rename,
 * Who can see and post, and Delete category.
 */
export function ChannelList({
  onOpen,
  onArrange,
  holding = false,
  returnTo = null,
  unreadJump,
}: {
  onOpen: (channelId: string) => void;
  /** Opens Arrange channels; given only to who may arrange them. */
  onArrange?: () => void;
  /**
   * The swipe left's action, offered to a screen reader on every row
   * ("Return to #Brothers", `swipe-to-last.tsx`), since a swipe isn't
   * discoverable there.
   */
  returnTo?: SpokenAction | null;
  /**
   * Keeps the skeleton up while launch may still open the last channel
   * over the list (`launch-channel.ts`), so the list never flashes first.
   */
  holding?: boolean;
  /**
   * Chat home's unread pills (#7872): the list says which rows are unread
   * (`unreadJumpTargets`, web's rule too) and registers each one's view, and
   * the screen measures them as it scrolls (`useUnreadJump`).
   */
  unreadJump?: {
    onTargets: (targets: UnreadJumpTarget[]) => void;
    refFor: (key: string) => (node: View | null) => void;
    litKey: string | null;
  };
}) {
  const channelsQuery = useChannels();
  const categoriesQuery = useCategories();
  // The kept headings while the live ones are out (#8691), so the sections
  // stand in place from the first draw.
  const keptCategories = useWhileOut(
    categoriesQuery,
    useKeptShell()?.categories,
  );
  const sectionHeads = categoriesQuery.data ?? keptCategories;
  // With none kept, the channels wait for their headings: drawn without them,
  // every row would move as they came.
  const headsComing = sectionHeads === undefined && onFirstTry(categoriesQuery);
  // On a first visit the list lands with the sections over it.
  const { waiting, landed } = useHomePlaces();
  // The chapter's chat background, read with the list (in the app's first
  // batch where the list opens first), so a channel that follows it opens
  // on it rather than plain while its messages load (#8028).
  useChapterChatBackgroundWhile(true);
  // Built once per answer, never per draw: everything below is memoized on
  // them, and a new Map or Set each draw re-arranged the list and named new
  // unread targets every time it drew (the 2026-12-15 loop, below).
  const unreadCounts = useChannelUnreadCounts();
  const unread = useMemo(
    () =>
      sidebarUnreadCounts({
        data: unreadCounts.data,
        isError: unreadCounts.isError,
      }),
    [unreadCounts.data, unreadCounts.isError],
  );
  const levels = useChannelNotificationPreferences();
  // The same reads web's list makes (#6471): Hide muted reads `muted`,
  // unread styling, Unread only and folds read `quiets`.
  const muted = useMemo(
    () =>
      sidebarMutedChannelIds({ data: levels.data, isError: levels.isError }),
    [levels.data, levels.isError],
  );
  const quiets = useMemo(() => {
    const stylingMuted = unreadStylingMutedIds(levels.data);
    return (channelId: string) => quietsPlainUnread(stylingMuted, channelId);
  }, [levels.data]);
  const preferences = useSidebarPreferences();
  const filtersComing = filtersWait(preferences.filters, {
    counts: unreadCounts,
    levels,
  });
  useChannelsLand(landed, channelsQuery, headsComing || filtersComing);
  const setFilter = useSetSidebarFilter(SAVE_FAILED);
  const setCollapsed = useSetSidebarSectionCollapsed(SAVE_FAILED);
  const filterMenu = useMenu();
  const filterButton = useRef<View>(null);
  const categoryRows = useMemo(
    () => (categoriesQuery.data ?? []) as ChapterCategoryRow[],
    [categoriesQuery.data],
  );
  const nav = useShellNav();
  const menus = useChannelRowMenus({
    onOpen,
    onArrange,
    // The same rows as the header's More and web's right click (#7899 row 1).
    pinnedMessages: (channel) => nav(channelPinnedPath(channel.id)),
    categories: categoryRows,
    isUnread: (channelId) => {
      const counts = unread?.get(channelId);
      return counts
        ? countsLookUnread(false, counts, quiets(channelId))
        : false;
    },
  });
  const canCreate = canCreateChannel(usePermissionList());

  const listed = useMemo(
    () =>
      ((channelsQuery.data ?? []) as ListedChannel[]).filter(
        (channel) => !isDirectChannel(channel) && !channel.hidden,
      ),
    [channelsQuery.data],
  );

  // Every section before the pins and filters arrange it: Unfold all reads
  // it, so a section a filter hides doesn't stay folded out of sight.
  const inputSections = useMemo(
    () =>
      sidebarSections(
        groupChannelsByCategory(
          listed,
          (sectionHeads ?? []) as readonly { id: string; name: string }[],
        ),
        { channels: CHANNEL_LIST_WORDS.channels, direct: "" },
      ).filter((section) => section.key !== "direct"),
    [listed, sectionHeads],
  );

  // A channel's active threads sit under it (#5277). Their replies never
  // count toward the channel, so a channel with an unread thread is
  // arranged as unread (Unread only keeps it, a fold keeps it in view)
  // while its own dot still reads the server's counts.
  const threadsByChannel = useSidebarThreads();
  // One set for the arrangement and the unread pills: a channel with a
  // thread that has new replies counts as unread to both (#5277).
  const threadChannels = useMemo(
    () => channelsWithUnreadThreads(threadsByChannel),
    [threadsByChannel],
  );
  const arranged = useMemo(
    () =>
      arrangeChannelSidebar({
        sections: inputSections,
        pinnedIds: preferences.pinnedIds,
        collapsed: preferences.collapsed,
        filters: preferences.filters,
        activeChannelId: null,
        titleOf: (channel) => channel.name,
        unreadByChannelId: withUnreadThreadChannels(unread, threadChannels),
        mutedChannelIds: muted,
        quietsPlainUnread: quiets,
      }),
    [inputSections, preferences, unread, threadChannels, muted, quiets],
  );

  const targets = useMemo(
    () =>
      unreadJumpTargets(arranged, {
        unreadByChannelId: unread,
        mutedChannelIds: muted,
        quietsPlainUnread: quiets,
        activeChannelId: null,
        // A channel whose only news is a thread reply is pointed to too.
        unreadThreadChannelIds: threadChannels,
      }),
    [arranged, unread, muted, quiets, threadChannels],
  );
  // Told only when what the targets say changes. Chat home keeps them in
  // state and draws this list again when they arrive, so telling it a new
  // array with the same rows drew the two in turn forever (2026-12-15): the
  // phone's JS thread never rested, and a channel opened over chat home
  // waited 5 to 45 seconds for its first read to leave.
  // The callback is read at the moment of telling, so a caller that passes a
  // new one each draw starts nothing either.
  const tellTargets = useRef(unreadJump?.onTargets);
  useEffect(() => {
    tellTargets.current = unreadJump?.onTargets;
  });
  // Where the rows sit is part of what is said: a pin or a reorder moves an
  // unread row without changing the targets or the content's height, and a
  // new array is what tells chat home's pills to measure again.
  const told = useRef<string | null>(null);
  const said = `${targetsSay(targets)}|${rowsSay(arranged)}`;
  useEffect(() => {
    if (told.current === said) return;
    told.current = said;
    tellTargets.current?.(targets);
    // `targets` is what `said` says: telling again for the same words is the
    // loop this guards against.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said]);

  // The entries and their rule are shared with web
  // (`channelListFilterMenu`); only the glyphs are the phone's.
  const filterRule = channelListFilterMenu({
    drawn: arranged.sections,
    all: inputSections,
    collapsed: preferences.collapsed,
    filters: preferences.filters,
    setFilter: (change) => setFilter.mutate(change),
    setCollapsed: (write) => setCollapsed.mutate(write),
  });
  const listMenu: MenuEntry[] = filterRule.entries.map((entry) =>
    entry === "separator"
      ? entry
      : {
          label: entry.label,
          track: `Channel filter: ${entry.kind}`,
          icon: FILTER_SYMBOL[entry.kind],
          checked: entry.checked,
          onSelect: entry.onSelect,
        },
  );
  const filtersOn = filterRule.filtersOn;
  const head = (
    <View style={styles.head}>
      <View style={styles.rule} />
      {canCreate ? (
        <IconButton
          symbol="plus"
          size="base"
          label={CHAPTER_CHANNELS_WORDS.newChannel}
          onPress={menus.newChannel}
        />
      ) : null}
      <View ref={filterButton} collapsable={false}>
        <IconButton
          symbol="filter"
          size="base"
          label={filtersOn ? FILTER_CHANNELS_ON_LABEL : FILTER_CHANNELS_LABEL}
          tone={filtersOn ? "on" : "plain"}
          held={filterMenu.at !== null}
          onPress={(event) => filterMenu.openAt(event, filterButton.current)}
        />
      </View>
      <Menu at={filterMenu.at} entries={listMenu} onClose={filterMenu.close} />
      {menus.node}
    </View>
  );

  if (
    channelsQuery.data === undefined ||
    headsComing ||
    holding ||
    waiting ||
    filtersComing
  ) {
    const body = channelsQuery.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={CHANNEL_LIST_WORDS.failed}
          error={channelsQuery.error}
          retrying={channelsQuery.isFetching}
          onRetry={() => void channelsQuery.refetch()}
        />
      </View>
    ) : (
      <Skeleton label={CHANNEL_LIST_WORDS.loading}>
        <SkeletonHeading over="section" />
        <Group look="bare">
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" width="short" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
        <SkeletonHeading over="section" />
        <Group look="bare">
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" width="long" />
        </Group>
      </Skeleton>
    );
    return (
      <View style={styles.list}>
        {/* The line under the sections would move as they land. */}
        {waiting ? null : head}
        <AskChatRows />
        {body}
      </View>
    );
  }

  if (listed.length === 0) {
    return (
      <View style={styles.list}>
        {head}
        <AskChatRows />
        <EmptyLine line={CHANNEL_LIST_WORDS.none} />
      </View>
    );
  }

  const unreadOnly = preferences.filters.unreadOnly;
  const blocks: ReactNode[] = [];
  if (unreadOnly) {
    blocks.push(
      <SectionHeader
        key="unread-only"
        title={UNREAD_ONLY_LABEL}
        action={
          <LinkButton
            track="channel-list: show all label"
            size="meta"
            label={showAllLabel(listed.length)}
            onPress={() => setFilter.mutate({ unread_only: false })}
          />
        }
      />,
    );
  }
  const spoken = returnTo ? [returnTo] : undefined;
  const flat: ReactNode[] = [];
  for (const section of arranged.sections) {
    const rows = section.rows.map((channel) => {
      const counts = unread?.get(channel.id);
      const looksUnread = counts
        ? countsLookUnread(false, counts, quiets(channel.id))
        : false;
      const addressed = counts ? addressedCount(false, counts) : 0;
      const jumpKey = unreadJumpRowKey(channel.id);
      const row = (
        <Row
          size="compact"
          lead={
            <Symbol
              name="channel"
              size="small"
              tint={looksUnread ? color.text : color.textFaint}
            />
          }
          title={channel.name}
          emphasis={looksUnread ? "unread" : "read"}
          label={
            counts && looksUnread
              ? `${channel.name}, ${unreadAnnouncement(counts)}`
              : channel.name
          }
          trailing={
            addressed > 0 ? (
              <UnreadCount count={addressed} />
            ) : looksUnread ? (
              <UnreadDot />
            ) : undefined
          }
          onOpen={() => onOpen(channel.id)}
          menu={menus.entriesFor(channel)}
          spokenActions={spoken}
        />
      );
      const threads = (
        <ThreadRows
          threads={threadsByChannel.get(channel.id)}
          channelLabel={`#${channel.name}`}
        />
      );
      // Measured by the screen while it is unread; lit a moment after a pill
      // lands on it.
      return unreadJump ? (
        <View
          key={`${section.key}-${channel.id}`}
          ref={unreadJump.refFor(jumpKey)}
          collapsable={false}
          style={unreadJump.litKey === jumpKey ? styles.lit : undefined}
        >
          {row}
          {threads}
        </View>
      ) : (
        <Fragment key={`${section.key}-${channel.id}`}>
          {row}
          {threads}
        </Fragment>
      );
    });
    // Unread only is one flat list: its headings would be all it kept.
    if (unreadOnly) {
      flat.push(...rows);
      continue;
    }
    blocks.push(
      <View key={`section-${section.key}`} style={styles.section}>
        <CategoryHeading
          title={section.label}
          folded={section.collapsed}
          onFoldedChange={(folded) =>
            setCollapsed.mutate({ sectionKey: section.key, collapsed: folded })
          }
          entries={menus.sectionEntriesFor(section.key)}
        />
        {rows.length > 0 ? <Group look="bare">{rows}</Group> : null}
      </View>,
    );
  }
  if (unreadOnly && flat.length > 0) {
    blocks.push(
      <Group key="unread-rows" look="bare">
        {flat}
      </Group>,
    );
  }

  return (
    <View style={styles.list}>
      {head}
      <AskChatRows />
      <View
        accessibilityRole="list"
        accessibilityLabel={CHANNEL_LIST_WORDS.list}
        style={styles.list}
      >
        {blocks}
        {arranged.emptiedByFilters ? (
          <EmptyLine line={NO_MATCHING_CHANNELS} />
        ) : null}
      </View>
    </View>
  );
}

/** Where every drawn row sits, section by section, in order. */
function rowsSay(arranged: {
  sections: readonly { key: string; rows: readonly { id: string }[] }[];
}): string {
  return arranged.sections
    .map(
      (section) =>
        `${section.key}:${section.rows.map((row) => row.id).join(",")}`,
    )
    .join(";");
}

/** What a list of unread targets says, to tell one list from another. */
function targetsSay(targets: readonly UnreadJumpTarget[]): string {
  return targets
    .map((target) => `${target.key}${target.addressed ? "!" : ""}`)
    .join(",");
}

const styles = StyleSheet.create({
  list: { gap: space[2] },
  section: { gap: space[1] },
  inset: { paddingHorizontal: size.screenInset },
  lit: { backgroundColor: color.held, borderRadius: radius.control },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingLeft: size.screenInset,
    paddingRight: space[1],
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.line,
  },
});

/**
 * A section's heading that folds it, and whose long press opens its menu
 * (`useChannelRowMenus`' `sectionEntriesFor`): New channel in that category
 * for who may make one (#7833), and the officer's rows (#7899). A heading
 * with nothing to offer opens nothing.
 */
function CategoryHeading({
  title,
  folded,
  onFoldedChange,
  entries,
}: {
  title: string;
  folded: boolean;
  onFoldedChange: (folded: boolean) => void;
  entries: readonly MenuEntry[];
}) {
  const thing = useThingMenu(entries, { label: title });
  return (
    <>
      <SectionHeader
        title={title}
        folded={folded}
        onFoldedChange={onFoldedChange}
        menu={thing.has ? thing : undefined}
      />
      {thing.node}
    </>
  );
}
