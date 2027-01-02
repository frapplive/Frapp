"use client";

import { failureLine } from "@repo/hooks/error-copy";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  FILTER_CHANNELS_LABEL,
  FILTER_CHANNELS_ON_LABEL,
  NO_MATCHING_CHANNELS,
  SIDEBAR_SAVE_FAILED_LINE,
  UNREAD_ONLY_LABEL,
  addressedCount,
  arrangeChannelSidebar,
  channelsWithUnreadThreads,
  channelListFilterMenu,
  countsLookUnread,
  MANAGE_CHANNELS_PERMISSION,
  groupChannelsByCategory,
  quietsPlainUnread,
  sidebarMutedChannelIds,
  sidebarSections,
  sidebarUnreadCounts,
  unreadAnnouncement,
  unreadStylingMutedIds,
  useCategories,
  useChannels,
  useChapterChatBackgroundWhile,
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  usePermissionList,
  withUnreadThreadChannels,
  CHAPTER_CHANNELS_WORDS,
  type ArrangeCategoryInput,
  type ArrangeChannelInput,
  type ChannelListFilterKind,
  type ChapterCategoryRow,
  type SidebarSectionInput,
  useSidebarThreads,
  filtersWait,
} from "@repo/hooks";
import { useChannelsLand, useKeptHomePlaces } from "@repo/hooks/home-places";
import { useKeptShell, useWhileOut } from "@repo/hooks/kept-shell";
import {
  councilSections,
  useAllLevels,
  useAllUnread,
  useSharedConversations,
  type SharedChannel,
} from "@repo/hooks/shared-conversations";
import { useIsCouncil } from "@repo/hooks/tenant-kind";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  CHANNEL_LIST_WORDS,
  can,
  canCreateChannel,
  isDirectChannel,
  showAllLabel,
} from "@repo/validation";
import { useKeepHomeHeights } from "@/lib/shell-cache/use-kept-copy";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_INSIDE_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { ContextMenu, Menu, type MenuEntry } from "@repo/ui/web/menu";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import type { MenuRowLead } from "@repo/ui/web/menu-row";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { useChannelRowMenus } from "./channel-menu";
import {
  CHANNEL_ROW_BASE_CLASS,
  ChannelListSkeleton,
} from "./channel-list-skeleton";
import { HomeSections } from "./home-sections";
import { LEAD_UNDER_GRIP_CLASS, ListHeading } from "./list-heading";
import { useRouter } from "@repo/ui/web/page-move";
import { chatAddress, chatPaneAddress, useOpenChannel } from "./open-channel";
import { warmsAddress } from "./warms-address";
import { listsThread, ThreadRows } from "./thread-rows";
import { UnreadCount, UnreadDot } from "@repo/ui/web/unread";
import { UnreadPill } from "@repo/ui/web/unread-pill";
import { railItems, useRailDrag } from "./rail-drag";

/**
 * A fold or a filter that didn't save: the hook re-reads what is saved,
 * and this says so, in today's words.
 */
const SAVE_FAILED = {
  onError: (error: unknown) =>
    errorToast({
      line: failureLine(error, SIDEBAR_SAVE_FAILED_LINE),
      track: "channel-list: sidebar save failed line",
    }),
};

/** Each filter entry's glyph (the entries are `channelListFilterMenu`'s). */
const FILTER_LEAD: Record<ChannelListFilterKind, MenuRowLead> = {
  unread_only: { mark: <UnreadDot /> },
  hide_muted: { icon: "channel" },
  fold_all: { icon: "open" },
  unfold_all: { icon: "expand" },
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
};

/** A whole list per state: `cn` joins and never merges. */
const CHANNEL_ROW_CLASSES = {
  current: "fr:bg-accent-subtle-bg fr:font-semibold fr:text-accent-text",
  unread: "fr:bg-transparent fr:font-bold fr:text-text fr:hover:bg-fill-hover",
  read: "fr:bg-transparent fr:font-regular fr:text-text-muted fr:hover:bg-fill-hover",
} as const;

/**
 * The channel list in the sidebar (R6Side, at four sizes): a chapter on day
 * one with two channels under one heading, a new member with every category
 * open, an exec whose sixty channels fold to their headings while a folded
 * category still shows what is unread in it, and the same exec on Unread
 * only.
 *
 * How the list is arranged is not decided here. Pinned first, the chapter's
 * own order, what a fold keeps showing and what the two filters hide are
 * `arrangeChannelSidebar` in `@repo/hooks`, the same rule the phone reads,
 * and a fold or a filter is saved to the member's account, so it follows
 * them to the phone.
 *
 * A row shows a count only where something addresses the member (a
 * mention), a dot where there is something new, and nothing where the
 * counts could not be read: unknown is never drawn as read.
 *
 * Under a channel sit its active threads, as Discord's list draws them
 * (`ThreadRows`, #5277; Paul, 2026-12-17). A thread's replies never count
 * toward its channel, so a channel whose thread has new replies is arranged
 * as unread (`withUnreadThreadChannels`): Unread only keeps it and its
 * thread rows, and a folded category keeps it in view. Its own dot still
 * reads the server's counts.
 * Direct messages are not here; they are the Messages page.
 *
 * Last come the council's channels, which hold people from other chapters:
 * a section named for the council, or With the chapters in the council's own
 * list. Nobody arranges, pins or renames those, so they come after the
 * member's own and land under them without moving one.
 *
 * Over the channels, in the same scroll, is what is on or next, what waits
 * on the member, and Frapp Intelligence (`HomeSections`, #8304, #8301,
 * #8548).
 *
 * Unread only, Hide muted and Fold all are under the filter symbol at the
 * right end of the line over the channels, and a right click on the list's
 * empty space opens the same entries as a shortcut (no board draws where
 * they are turned on; #6670). The symbol wears the chapter's colour while a
 * filter is on. A right click on a channel opens that channel's own menu
 * (`useChannelRowMenus`, #7833), and the + beside the filter symbol makes a
 * channel, for whoever may (Paul's pick, 12-13: one + at the top, no hover
 * + on the headings).
 */
export function ChannelList({
  openChannelId,
  onOpen,
}: {
  /** The channel on screen, when chat is. */
  openChannelId: string | null;
  onOpen: (channelId: string) => void;
}) {
  const channelsQuery = useChannels();
  const shared = useSharedConversations().data;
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
  const places = useKeptHomePlaces(useKeepHomeHeights());
  // The chapter's chat background, read with the list (in the app's first
  // batch where the list opens first), so a channel that follows it opens
  // on it rather than plain while its messages load (#8028).
  useChapterChatBackgroundWhile(true);
  const unreadCounts = useAllUnread();
  const unread = sidebarUnreadCounts(unreadCounts);
  const threadsByChannel = useSidebarThreads();
  const levels = useAllLevels();
  // Hide muted reads `muted` (nothing hidden on missing levels); unread
  // styling, Unread only and folds read `quiets` (plain unread quiet on
  // missing levels), the one rule with the phone (#6471).
  const muted = sidebarMutedChannelIds(levels);
  const quiets = useMemo(() => {
    const stylingMuted = unreadStylingMutedIds(levels.data);
    return (channelId: string) => quietsPlainUnread(stylingMuted, channelId);
  }, [levels.data]);
  const preferences = useSidebarPreferences();
  const filtersComing = filtersWait(preferences.filters, {
    counts: unreadCounts,
    levels,
  });
  useChannelsLand(places.landed, channelsQuery, headsComing || filtersComing);
  const setFilter = useSetSidebarFilter(SAVE_FAILED);
  const setCollapsed = useSetSidebarSectionCollapsed(SAVE_FAILED);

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
    (): SidebarSectionInput<ListedChannel | SharedChannel>[] => [
      ...sidebarSections(
        groupChannelsByCategory(
          listed,
          (sectionHeads ?? []) as readonly { id: string; name: string }[],
        ),
        { channels: CHANNEL_LIST_WORDS.channels, direct: "" },
      ).filter((section) => section.key !== "direct"),
      ...councilSections(shared, isCouncil),
    ],
    [listed, sectionHeads, shared, isCouncil],
  );
  const channelCount = inputSections.reduce(
    (count, section) => count + section.channels.length,
    0,
  );

  // A folded category draws its unread channels, so a message in one adds a
  // row. While one is held (`drag`) the list keeps the rows it was picked up
  // from: only a channel or a category moved by someone else lets it go.
  const unreadNow = useMemo(
    () =>
      withUnreadThreadChannels(
        unread,
        channelsWithUnreadThreads(threadsByChannel),
      ),
    [unread, threadsByChannel],
  );
  const [unreadHeld, setUnreadHeld] = useState<typeof unreadNow | null>(null);
  const unreadDrawn = unreadHeld ?? unreadNow;

  const arranged = useMemo(() => {
    return arrangeChannelSidebar({
      sections: inputSections,
      pinnedIds: preferences.pinnedIds,
      collapsed: preferences.collapsed,
      filters: preferences.filters,
      activeChannelId: openChannelId,
      titleOf: (channel) => channel.name,
      unreadByChannelId: unreadDrawn,
      mutedChannelIds: muted,
      quietsPlainUnread: quiets,
    });
  }, [inputSections, preferences, openChannelId, unreadDrawn, muted, quiets]);

  // Each row's own menu on right click (#7833): the rows' unread state is
  // read when a menu opens, as the row draws it.
  const isUnread = (channelId: string) => {
    const counts = unread?.get(channelId);
    return counts ? countsLookUnread(false, counts, quiets(channelId)) : false;
  };
  const { threadId: openThreadId } = useOpenChannel();
  const router = useRouter();
  const menus = useChannelRowMenus({
    onOpen,
    categories: (categoriesQuery.data ?? []) as ChapterCategoryRow[],
    isUnread,
    // The same rows as the header's ⋯ and the phone's press (#7899 row 1).
    onPinnedMessages: (channel) => {
      onOpen(channel.id);
      router.push(chatPaneAddress(channel.id, "pinned"));
    },
    // Between chapters: a chapter's own channel has them in its details.
    onPeople: (channel) => {
      onOpen(channel.id);
      router.push(chatPaneAddress(channel.id, "members"));
    },
  });
  const permissionList = usePermissionList();
  const canCreate = canCreateChannel(permissionList);

  // Whoever may manage channels drags them into place (#7899 row 13); Unread
  // only draws no headings to drop under, so it has no grips. Nothing drags
  // until the live categories are in: an order worked out without them files
  // every channel under none, and the save is the whole chapter's.
  const withHeadings = !preferences.filters.unreadOnly;
  const canArrange =
    withHeadings &&
    categoriesQuery.data !== undefined &&
    can(MANAGE_CHANNELS_PERMISSION, permissionList);
  const railRows = useMemo(
    () => railItems(arranged.sections, withHeadings),
    [arranged.sections, withHeadings],
  );
  const drag = useRailDrag({
    items: railRows,
    channels: (channelsQuery.data ?? []) as ArrangeChannelInput[],
    categories: (categoriesQuery.data ?? []) as ArrangeCategoryInput[],
    enabled: canArrange,
  });
  const unreadKept = drag.holding ? unreadDrawn : null;
  if (unreadKept !== unreadHeld) setUnreadHeld(unreadKept);
  let railIndex = 0;

  // The entries and their rule are shared with the phone
  // (`channelListFilterMenu`); only the glyphs are web's.
  const filterMenu = channelListFilterMenu({
    drawn: arranged.sections,
    all: inputSections,
    collapsed: preferences.collapsed,
    filters: preferences.filters,
    setFilter: (change) => setFilter.mutate(change),
    setCollapsed: (write) => setCollapsed.mutate(write),
  });
  const listMenu: MenuEntry[] = filterMenu.entries.map((entry) =>
    entry === "separator"
      ? entry
      : {
          label: entry.label,
          track: `Channel filter: ${entry.kind}`,
          ...FILTER_LEAD[entry.kind],
          checked: entry.checked,
          onSelect: entry.onSelect,
        },
  );
  const filtersOn = filterMenu.filtersOn;
  const head = (
    <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-1 fr:pl-1">
      <span aria-hidden="true" className="fr:h-px fr:flex-1 fr:bg-line" />
      {canCreate ? (
        <IconButton
          symbol="plus"
          size="small"
          label={CHAPTER_CHANNELS_WORDS.newChannel}
          onClick={menus.newChannel}
        />
      ) : null}
      <Menu
        label={FILTER_CHANNELS_LABEL}
        entries={listMenu}
        trigger={
          <IconButton
            symbol="filter"
            size="small"
            label={filtersOn ? FILTER_CHANNELS_ON_LABEL : FILTER_CHANNELS_LABEL}
            tone={filtersOn ? "on" : "plain"}
          />
        }
      />
    </div>
  );

  // One place for the sections, loading or not: mounted anew, they would drop
  // the reads they have out and start them again.
  const listOver = (body: ReactNode) => (
    <>
      {menus.dialogs}
      <ChannelScroller menu={listMenu} label={CHANNEL_LIST_WORDS.list}>
        <HomeSections places={places} />
        {/* The line under the sections would move as they land. */}
        {places.waiting ? null : head}
        {body}
      </ChannelScroller>
    </>
  );

  if (
    channelsQuery.data === undefined ||
    headsComing ||
    filtersComing ||
    places.waiting
  ) {
    return listOver(
      channelsQuery.isError ? (
        <div className="fr:mx-1 fr:mt-2">
          <ErrorCard
            title={CHANNEL_LIST_WORDS.failed}
            error={channelsQuery.error}
            retrying={channelsQuery.isFetching}
            onRetry={() => void channelsQuery.refetch()}
          />
        </div>
      ) : (
        <ChannelListSkeleton />
      ),
    );
  }

  const rows: ReactNode[] = [];
  if (preferences.filters.unreadOnly) {
    rows.push(
      <div
        key="unread-only"
        className="fr:flex fr:h-chip fr:shrink-0 fr:items-center fr:justify-between fr:px-3 fr:text-small fr:text-text-muted"
      >
        {UNREAD_ONLY_LABEL}
        <LinkButton
          label={showAllLabel(channelCount)}
          track="channel-list: show all label"
          size="meta"
          onClick={() => setFilter.mutate({ unread_only: false })}
        />
      </div>,
    );
  }
  for (const section of arranged.sections) {
    // Unread only is one flat list: its headings would be all it kept.
    if (!preferences.filters.unreadOnly) {
      const headingMenu = menus.sectionEntriesFor(section.key);
      const index = railIndex++;
      const held = drag.heldCount(index);
      const heading = (
        <ListHeading
          title={section.label}
          count={held}
          // Its channels fold away under it while it is held.
          collapsed={section.collapsed || held !== undefined}
          held={held !== undefined}
          onClick={() =>
            setCollapsed.mutate({
              sectionKey: section.key,
              collapsed: !section.collapsed,
            })
          }
        />
      );
      // A category's heading offers New channel there to whoever may make
      // one; any other heading keeps the list's filters on a right click.
      rows.push(
        drag.row(
          index,
          section.label,
          headingMenu.length > 0 ? (
            <ContextMenu entries={headingMenu} label={section.label}>
              {heading}
            </ContextMenu>
          ) : (
            heading
          ),
        ),
      );
    }
    for (const channel of section.rows) {
      const counts = unread?.get(channel.id);
      const looksUnread = counts
        ? countsLookUnread(false, counts, quiets(channel.id))
        : false;
      const addressed = counts ? addressedCount(false, counts) : 0;
      const threads = threadsByChannel.get(channel.id);
      // An open thread listed under its channel is the current row, as in
      // Discord; the channel is only while none of its rows is.
      const current =
        channel.id === openChannelId && !listsThread(threads, openThreadId);
      const state = current ? "current" : looksUnread ? "unread" : "read";
      const index = railIndex++;
      rows.push(
        drag.row(
          index,
          channel.name,
          <ContextMenu
            entries={() => menus.entriesFor(channel)}
            label={channel.name}
          >
            <button
              type="button"
              aria-current={current ? "page" : undefined}
              data-unread={looksUnread && !current ? "true" : undefined}
              {...warmsAddress(chatAddress(channel.id))}
              onClick={() => onOpen(channel.id)}
              className={cn(
                CHANNEL_ROW_BASE_CLASS,
                "fr:cursor-pointer",
                CHANNEL_ROW_CLASSES[state],
                FOCUS_INSIDE_CLASS,
              )}
            >
              <Symbol
                name="channel"
                size="small"
                className={cn(
                  current ? "fr:text-accent-text" : "fr:text-text-faint",
                  LEAD_UNDER_GRIP_CLASS,
                )}
              />
              <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                <EmojiText text={channel.name} />
              </span>
              {counts && looksUnread ? (
                <span className="fr:sr-only">{unreadAnnouncement(counts)}</span>
              ) : null}
              {addressed > 0 ? (
                <UnreadCount count={addressed} />
              ) : looksUnread ? (
                <span className="fr:mr-1.5">
                  <UnreadDot />
                </span>
              ) : null}
            </button>
          </ContextMenu>,
          <ThreadRows
            threads={threads}
            channelLabel={`#${channel.name}`}
            view="channels"
          />,
        ),
      );
    }
  }

  return listOver(
    <>
      {rows}
      {channelCount === 0 ? (
        <EmptyLine line={CHANNEL_LIST_WORDS.none} />
      ) : arranged.emptiedByFilters ? (
        <EmptyLine line={NO_MATCHING_CHANNELS} />
      ) : null}
    </>,
  );
}

/**
 * The list's scrolling body, with a pill at the edge an unread channel is
 * scrolled past (R6Side; #6045, #7872): "Unread above" over the top, "Unread
 * below" at the foot, each scrolling to the nearest one, as the phone's chat
 * home does. A right click anywhere on the list opens its filters, a
 * shortcut to the filter symbol.
 */
function ChannelScroller({
  menu,
  label,
  children,
}: {
  menu: readonly MenuEntry[];
  label: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [out, setOut] = useState<{
    above: HTMLElement[];
    below: HTMLElement[];
  }>({ above: [], below: [] });

  const measure = useCallback(() => {
    const node = scroller.current;
    if (!node) return;
    const view = node.getBoundingClientRect();
    const above: HTMLElement[] = [];
    const below: HTMLElement[] = [];
    for (const row of node.querySelectorAll<HTMLElement>(
      '[data-unread="true"]',
    )) {
      const rect = row.getBoundingClientRect();
      if (rect.top >= view.bottom) below.push(row);
      else if (rect.bottom <= view.top) above.push(row);
    }
    const same = (a: HTMLElement[], b: HTMLElement[]) =>
      a.length === b.length && a.every((row, index) => row === b[index]);
    setOut((previous) =>
      same(previous.above, above) && same(previous.below, below)
        ? previous
        : { above, below },
    );
  }, []);

  // After every render: a count that changed, a fold, a new channel.
  useEffect(measure);
  useEffect(() => {
    const node = scroller.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  // The nearest of each side: the last above, the first below.
  const goTo = (row: HTMLElement | undefined) => {
    if (row) {
      scrollWithin(row, {
        block: "center",
        behavior: "smooth",
        container: scroller.current,
      });
    }
  };
  return (
    <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
      <ContextMenu entries={menu}>
        <div
          ref={scroller}
          role="group"
          aria-label={label}
          onScroll={measure}
          data-scroll-gutter
          className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:pb-2"
        >
          {children}
        </div>
      </ContextMenu>
      {out.above.length > 0 ? (
        <div className={cn(PILL_CLASS, "fr:top-2")}>
          <UnreadPill side="above" onClick={() => goTo(out.above.at(-1))} />
        </div>
      ) : null}
      {out.below.length > 0 ? (
        <div className={cn(PILL_CLASS, "fr:bottom-2")}>
          <UnreadPill side="below" onClick={() => goTo(out.below[0])} />
        </div>
      ) : null}
    </div>
  );
}

/** Over the list, in the middle, and under a row being dragged. */
const PILL_CLASS = "fr:absolute fr:left-1/2 fr:-translate-x-1/2";
