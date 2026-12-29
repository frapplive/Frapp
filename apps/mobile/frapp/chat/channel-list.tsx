import { failureLine } from "@repo/hooks/error-copy";
import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  channelPreviewLine,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import { formatListTime } from "@repo/formatting";
import {
  NO_MATCHING_CHANNELS,
  SIDEBAR_SAVE_FAILED_LINE,
  addressedCount,
  arrangeChannelSidebar,
  filtersWait,
  channelsWithUnreadThreads,
  channelListFilterMenu,
  councilSections,
  countsLookUnread,
  groupChannelsByCategory,
  isSharedRow,
  previewNames,
  quietsPlainUnread,
  sharedChannelLine,
  sidebarMutedChannelIds,
  sidebarSections,
  sidebarUnreadCounts,
  unreadAnnouncement,
  unreadStylingMutedIds,
  useAllLatest,
  useAllLevels,
  useAllUnread,
  useCategories,
  useChannels,
  useChapterChatBackgroundWhile,
  useIsCouncil,
  useMemberDisplayNames,
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSharedConversations,
  useSidebarPreferences,
  usePermissionList,
  useViewerUserId,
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
  isAnnouncementChannel,
  isBetweenChapters,
  isDirectChannel,
  showAllLabel,
} from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import {
  Menu,
  type MenuEntry,
  useMenu,
  useThingMenu,
} from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row, type SpokenAction } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { channelPinnedPath, membersPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { useChannelRowMenus } from "./channel-row-menu";
import { ThreadRows } from "./thread-rows";
import { UnreadCount, UnreadDot } from "@repo/ui/phone/unread";
import { ShownWord } from "@repo/ui/phone/view-word";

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
type ListedChannel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  photo_album_id?: string | null;
  hidden?: boolean;
  is_default?: boolean;
  can_post?: boolean;
  is_read_only?: boolean;
};

/** What a channel is, before its name: for some, for all to read, or neither. */
function markOf(channel: ListedChannel): SymbolName {
  const { name, type, is_read_only = false } = channel;
  if (isAnnouncementChannel({ name, type, is_read_only }))
    return "announcement";
  if (type === "COUNCIL_ANNOUNCEMENTS") return "announcement";
  return type === "PUBLIC" || isBetweenChapters(channel) ? "channel" : "lock";
}

/**
 * The chapter's channels on the Chat tab, in two parts: the `list`, and the
 * `word` beside the tab's title that says what the list shows (#6851, the phone's half of
 * R6Side): Pinned first, then each category in the chapter's order, each
 * under a heading that folds. A folded category keeps showing what is
 * unread in it, and Unread only ends with the way back to all.
 *
 * Nothing about the order is decided here: it is `arrangeChannelSidebar`
 * in `@repo/hooks`, the rule web's sidebar reads, and a fold or a filter is
 * saved to the member's account, so it follows them between the phone and
 * the web. The words are web's (`CHANNEL_LIST_WORDS`).
 *
 * A channel is one quiet line until something is new in it. Then it is bold,
 * with the last thing said and when under it (Paul, 2026-12-25: "just right",
 * from three ways drawn), and a dot, or a count where something addresses the
 * member. Where the counts could not be read nothing is marked: unknown is
 * never drawn as read. Direct messages are not here; they are in Messages.
 *
 * The word is Everything, Unread or Not muted, in the chapter's color while
 * a filter is on (#9142). Its menu is Unread only, Hide muted and Fold all,
 * the entries, order and words of web's (#6980), then New channel for whoever
 * may make one.
 *
 * A long press on a row opens that channel's own menu (#7833,
 * `useChannelRowMenus`). A long press on a category's heading opens that category's menu: New channel there and,
 * for an officer who manages channels, Arrange channels (#7696; out of the
 * filter menu since #7899, which is the view's, not the officer's), Rename,
 * Who can see and post, and Delete category.
 */
export function useChannelList({
  onOpen,
  onArrange,
  returnTo = null,
  unreadJump,
  above,
  aboveComing,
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
   * Chat home's unread pills (#7872): the list says which rows are unread
   * (`unreadJumpTargets`, web's rule too) and registers each one's view, and
   * the screen measures them as it scrolls (`useUnreadJump`).
   */
  unreadJump?: {
    onTargets: (targets: UnreadJumpTarget[]) => void;
    refFor: (key: string) => (node: View | null) => void;
    litKey: string | null;
  };
  /** Over the channels, landing with them: the member's conversations. */
  above?: ReactNode;
  /** Its place while they are on their way. */
  aboveComing?: ReactNode;
}): { word: ReactNode; list: ReactNode } {
  const channelsQuery = useChannels();
  const { data: shared } = useSharedConversations();
  const isCouncil = useIsCouncil();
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
  const unreadCounts = useAllUnread();
  const unread = useMemo(
    () =>
      sidebarUnreadCounts({
        data: unreadCounts.data,
        isError: unreadCounts.isError,
      }),
    [unreadCounts.data, unreadCounts.isError],
  );
  const levels = useAllLevels();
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
  const latest = useAllLatest();
  const lastById = useMemo(
    () =>
      new Map(
        ((latest.data ?? []) as ChannelLatestMessage[]).map((row) => [
          row.channel_id,
          row,
        ]),
      ),
    [latest.data],
  );
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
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
    people: (channel) => nav(membersPath(channel.id)),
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
    () => [
      ...sidebarSections(
        groupChannelsByCategory(
          listed,
          (sectionHeads ?? []) as readonly { id: string; name: string }[],
        ),
        { channels: CHANNEL_LIST_WORDS.channels, direct: "" },
      ).filter((section) => section.key !== "direct"),
      // Last, so nothing above moves when their read lands.
      ...councilSections(shared, isCouncil),
    ],
    [listed, sectionHeads, shared, isCouncil],
  );
  const count = inputSections.reduce(
    (sum, { channels }) => sum + channels.length,
    0,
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
  if (canCreate) {
    listMenu.push("separator", {
      label: CHAPTER_CHANNELS_WORDS.newChannel,
      icon: "plus",
      onSelect: menus.newChannel,
    });
  }
  const { filtersOn } = filterRule;
  const { unreadOnly, hideMuted } = preferences.filters;
  const showing = unreadOnly
    ? CHANNEL_LIST_WORDS.unread
    : hideMuted
      ? CHANNEL_LIST_WORDS.notMuted
      : CHANNEL_LIST_WORDS.everything;
  const word = (
    <>
      <ShownWord
        ref={filterButton}
        words={showing}
        lit={filtersOn}
        label={CHANNEL_LIST_WORDS.list}
        track="Channel list view"
        open={filterMenu.at !== null}
        onPress={(event) => filterMenu.openAt(event, filterButton.current)}
      />
      <Menu at={filterMenu.at} entries={listMenu} onClose={filterMenu.close} />
      {menus.node}
    </>
  );

  if (
    channelsQuery.data === undefined ||
    headsComing ||
    waiting ||
    filtersComing
  ) {
    const body = channelsQuery.isError ? (
      <ErrorCard
        title={CHANNEL_LIST_WORDS.failed}
        error={channelsQuery.error}
        retrying={channelsQuery.isFetching}
        onRetry={() => void channelsQuery.refetch()}
      />
    ) : (
      <Skeleton label={CHANNEL_LIST_WORDS.loading}>
        {aboveComing}
        <SkeletonHeading />
        <Group look="ground">
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" width="short" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
        <SkeletonHeading />
        <Group look="ground">
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" width="long" />
        </Group>
      </Skeleton>
    );
    return { word, list: body };
  }

  if (count === 0) {
    return {
      word,
      list: (
        <>
          {above}
          <EmptyLine line={CHANNEL_LIST_WORDS.none} />
        </>
      ),
    };
  }

  const blocks: ReactNode[] = [];
  const spoken = returnTo ? [returnTo] : undefined;
  for (const section of arranged.sections) {
    const rows = section.rows.map((channel) => {
      const counts = unread?.get(channel.id);
      const looksUnread = counts
        ? countsLookUnread(false, counts, quiets(channel.id))
        : false;
      const addressed = counts ? addressedCount(false, counts) : 0;
      const jumpKey = unreadJumpRowKey(channel.id);
      const last = looksUnread ? lastById.get(channel.id) : undefined;
      const line = last
        ? channelPreviewLine(last, {
            isOneToOne: false,
            viewerId,
            ...previewNames(nameFor),
          })
        : isSharedRow(channel)
          ? sharedChannelLine(channel)
          : undefined;
      const mark =
        addressed > 0 ? <UnreadCount count={addressed} /> : <UnreadDot />;
      const row = (
        <Row
          size="compact"
          lead={
            <Symbol
              name={markOf(channel)}
              tint={looksUnread ? color.text : color.textFaint}
            />
          }
          title={channel.name}
          meta={line}
          emphasis={looksUnread ? "unread" : "read"}
          label={
            counts && looksUnread
              ? [channel.name, unreadAnnouncement(counts), line]
                  .filter(Boolean)
                  .join(", ")
              : [channel.name, line].filter(Boolean).join(", ")
          }
          trailing={
            looksUnread ? (
              last ? (
                <View style={styles.end}>
                  <Text style={styles.when}>
                    {formatListTime(last.created_at)}
                  </Text>
                  <View style={styles.mark}>{mark}</View>
                </View>
              ) : (
                mark
              )
            ) : muted?.has(channel.id) ? (
              <Symbol
                name="notificationsOff"
                size="small"
                tint={color.textFaint}
              />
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
    // Unread only keeps the headings that still have something under them.
    if (unreadOnly && rows.length === 0) continue;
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
        {rows.length > 0 ? <Group look="ground">{rows}</Group> : null}
      </View>,
    );
  }

  return {
    word,
    list: (
      <>
        {above}
        <View
          accessibilityRole="list"
          accessibilityLabel={CHANNEL_LIST_WORDS.list}
          style={styles.list}
        >
          {blocks}
          {arranged.emptiedByFilters ? (
            <EmptyLine line={NO_MATCHING_CHANNELS} />
          ) : null}
          {unreadOnly ? (
            <View style={styles.all}>
              <LinkButton
                label={showAllLabel(count)}
                track="Show all channels"
                onPress={() => setFilter.mutate({ unread_only: false })}
              />
            </View>
          ) : null}
        </View>
      </>
    ),
  };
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
  list: { gap: space[3] },
  section: { gap: space[1] },
  all: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
  // The time stands level with the name, and the mark with the last line.
  end: { alignItems: "flex-end" },
  when: {
    ...text("meta"),
    color: color.textMuted,
    lineHeight: text("bodyLarge").lineHeight,
  },
  mark: { minHeight: text("meta").lineHeight, justifyContent: "center" },
  lit: { backgroundColor: color.held, borderRadius: radius.control },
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
        size="label"
        title={title}
        folded={folded}
        onFoldedChange={onFoldedChange}
        menu={thing.has ? thing : undefined}
      />
      {thing.node}
    </>
  );
}
