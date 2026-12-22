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
  foldSectionLabel,
  groupChannelsByCategory,
  landingChannelId,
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
  type ArrangeCategoryInput,
  type ArrangeChannelInput,
  type ChannelListFilterKind,
  type ChapterCategoryRow,
  useSidebarThreads,
} from "@repo/hooks";
import {
  CHANNEL_LIST_WORDS,
  can,
  canCreateChannel,
  isDirectChannel,
  UNREAD_JUMP_WORDS,
  showAllLabel,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, Menu, type MenuEntry } from "../ui/menu";
import { scrollWithin } from "../ui/scroll-within";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { useChannelRowMenus } from "./channel-menu";
import { useOpenChannel } from "./open-channel";
import { listsThread, ThreadRows } from "./thread-rows";
import { Count, UnreadDot } from "./count";
import {
  RAIL_LEAD_UNDER_GRIP_CLASS,
  railItems,
  useRailDrag,
} from "./rail-drag";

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
const FILTER_ICON: Record<ChannelListFilterKind, ReactNode> = {
  unread_only: <UnreadDot />,
  hide_muted: <S.channel aria-hidden="true" />,
  fold_all: <S.open aria-hidden="true" />,
  unfold_all: <S.expand aria-hidden="true" />,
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

const CHANNEL_ROW_BASE_CLASS =
  "fr:flex fr:h-nav-row-dense fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body";

/** A whole list per state: `cn` joins and never merges. */
const CHANNEL_ROW_CLASSES = {
  current: "fr:bg-accent-subtle-bg fr:font-semibold fr:text-accent-text",
  unread: "fr:bg-transparent fr:font-bold fr:text-text fr:hover:bg-fill-hover",
  read: "fr:bg-transparent fr:font-regular fr:text-text-muted fr:hover:bg-fill-hover",
} as const;

const SECTION_BUTTON_CLASS =
  "fr:mt-1.5 fr:flex fr:h-chip fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-chip fr:border-0 fr:bg-transparent fr:pr-3 fr:pl-2.5 fr:text-left fr:text-small fr:font-semibold fr:text-text-muted fr:hover:text-text";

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
 * counts could not be read: unknown is never drawn as read (P5.9).
 *
 * Under a channel sit its active threads, as Discord's list draws them
 * (`ThreadRows`, #5277; Paul, 2026-12-17). A thread's replies never count
 * toward its channel, so a channel whose thread has new replies is arranged
 * as unread (`withUnreadThreadChannels`): Unread only keeps it and its
 * thread rows, and a folded category keeps it in view. Its own dot still
 * reads the server's counts.
 * Direct messages are not here; they are the Messages page.
 *
 * Unread only, Hide muted and Fold all are under the filter symbol at the
 * right end of the line over the list, and a right click on the list's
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
  rule = true,
}: {
  /** The channel on screen, when chat is. */
  openChannelId: string | null;
  onOpen: (channelId: string) => void;
  /**
   * Draw the line that parts the list from the pages above it, with the
   * filter symbol at its end. Off where the list opens on its own (the
   * rail's popover), which keeps the symbol alone at the right.
   */
  rule?: boolean;
}) {
  const channelsQuery = useChannels();
  const categoriesQuery = useCategories();
  // The chapter's chat background, read with the list (in the app's first
  // batch where the list opens first), so a channel that follows it opens
  // on it rather than plain while its messages load (#8028).
  useChapterChatBackgroundWhile(true);
  const unread = sidebarUnreadCounts(useChannelUnreadCounts());
  const threadsByChannel = useSidebarThreads();
  const levels = useChannelNotificationPreferences();
  // Hide muted reads `muted` (nothing hidden on missing levels); unread
  // styling, Unread only and folds read `quiets` (plain unread quiet on
  // missing levels), the one rule with the phone (#6471).
  const muted = sidebarMutedChannelIds(levels);
  const quiets = useMemo(() => {
    const stylingMuted = unreadStylingMutedIds(levels.data);
    return (channelId: string) => quietsPlainUnread(stylingMuted, channelId);
  }, [levels.data]);
  const preferences = useSidebarPreferences();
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
    () =>
      sidebarSections(
        groupChannelsByCategory(
          listed,
          (categoriesQuery.data ?? []) as { id: string; name: string }[],
        ),
        { channels: CHANNEL_LIST_WORDS.channels, direct: "" },
      ).filter((section) => section.key !== "direct"),
    [listed, categoriesQuery.data],
  );

  const arranged = useMemo(() => {
    return arrangeChannelSidebar({
      sections: inputSections,
      pinnedIds: preferences.pinnedIds,
      collapsed: preferences.collapsed,
      filters: preferences.filters,
      activeChannelId: openChannelId,
      titleOf: (channel) => channel.name,
      unreadByChannelId: withUnreadThreadChannels(
        unread,
        channelsWithUnreadThreads(threadsByChannel),
      ),
      mutedChannelIds: muted,
      quietsPlainUnread: quiets,
    });
  }, [
    inputSections,
    preferences,
    openChannelId,
    unread,
    threadsByChannel,
    muted,
    quiets,
  ]);

  // Each row's own menu on right click (#7833): the rows' unread state is
  // read when a menu opens, as the row draws it.
  const isUnread = (channelId: string) => {
    const counts = unread?.get(channelId);
    return counts ? countsLookUnread(false, counts, quiets(channelId)) : false;
  };
  const { askPane, threadId: openThreadId } = useOpenChannel();
  const menus = useChannelRowMenus({
    onOpen,
    categories: (categoriesQuery.data ?? []) as ChapterCategoryRow[],
    isUnread,
    // The same rows as the header's ⋯ and the phone's press (#7899 row 1).
    onPinnedMessages: (channel) => {
      onOpen(channel.id);
      askPane(channel.id, "pinned");
    },
  });
  const permissionList = usePermissionList();
  const canCreate = canCreateChannel(permissionList);

  // Whoever may manage channels drags them into place (#7899 row 13); Unread
  // only draws no headings to drop under, so it has no grips.
  const withHeadings = !preferences.filters.unreadOnly;
  const railRows = useMemo(
    () => railItems(arranged.sections, withHeadings),
    [arranged.sections, withHeadings],
  );
  const drag = useRailDrag({
    items: railRows,
    channels: (channelsQuery.data ?? []) as ArrangeChannelInput[],
    categories: (categoriesQuery.data ?? []) as ArrangeCategoryInput[],
    enabled: withHeadings && can(MANAGE_CHANNELS_PERMISSION, permissionList),
  });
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
          icon: FILTER_ICON[entry.kind],
          checked: entry.checked,
          onSelect: entry.onSelect,
        },
  );
  const filtersOn = filterMenu.filtersOn;
  const head = (
    <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-1 fr:pl-1">
      {rule ? (
        <span aria-hidden="true" className="fr:h-px fr:flex-1 fr:bg-line" />
      ) : (
        <span className="fr:flex-1" />
      )}
      {canCreate ? (
        <IconButton
          size="small"
          label={CHAPTER_CHANNELS_WORDS.newChannel}
          onClick={menus.newChannel}
        >
          <S.plus aria-hidden="true" />
        </IconButton>
      ) : null}
      <Menu
        label={FILTER_CHANNELS_LABEL}
        entries={listMenu}
        trigger={
          <IconButton
            size="small"
            label={filtersOn ? FILTER_CHANNELS_ON_LABEL : FILTER_CHANNELS_LABEL}
            tone={filtersOn ? "on" : "plain"}
          >
            <S.filter aria-hidden="true" />
          </IconButton>
        }
      />
    </div>
  );

  if (channelsQuery.data === undefined) {
    const body = channelsQuery.isError ? (
      <ErrorCard
        title={CHANNEL_LIST_WORDS.failed}
        error={channelsQuery.error}
        retrying={channelsQuery.isFetching}
        onRetry={() => void channelsQuery.refetch()}
        className="fr:mx-1 fr:mt-2"
      />
    ) : (
      <Skeleton label={CHANNEL_LIST_WORDS.loading} className="fr:px-3 fr:pt-3">
        <SkeletonLine width="short" size="meta" />
        <SkeletonLine width="long" />
        <SkeletonLine width="medium" />
        <SkeletonLine width="long" />
      </Skeleton>
    );
    return (
      <>
        {head}
        {menus.dialogs}
        {body}
      </>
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
          track="channel-list: show all label"
          size="meta"
          onClick={() => setFilter.mutate({ unread_only: false })}
        >
          {showAllLabel(listed.length)}
        </LinkButton>
      </div>,
    );
  }
  for (const section of arranged.sections) {
    // Unread only is one flat list: its headings would be all it kept.
    if (!preferences.filters.unreadOnly) {
      const Chevron = section.collapsed ? S.open : S.expand;
      const headingMenu = menus.sectionEntriesFor(section.key);
      const heading = (
        <button
          key={`section-${section.key}`}
          type="button"
          aria-expanded={!section.collapsed}
          aria-label={foldSectionLabel(section.label, section.collapsed)}
          onClick={() =>
            setCollapsed.mutate({
              sectionKey: section.key,
              collapsed: !section.collapsed,
            })
          }
          className={cn(SECTION_BUTTON_CLASS, FOCUS_CLASS)}
        >
          <Chevron
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0"
          />
          <span aria-hidden="true" className="fr:truncate">
            <EmojiText text={section.label} />
          </span>
        </button>
      );
      // A category's heading offers New channel there to whoever may make
      // one; any other heading keeps the list's filters on a right click.
      rows.push(
        drag.row(
          railIndex++,
          `section-${section.key}`,
          section.label,
          headingMenu.length > 0 ? (
            <ContextMenu
              key={`section-${section.key}`}
              entries={headingMenu}
              label={section.label}
            >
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
          `${section.key}-${channel.id}`,
          channel.name,
          <ContextMenu
            entries={() => menus.entriesFor(channel)}
            label={channel.name}
          >
            <button
              type="button"
              aria-current={current ? "page" : undefined}
              data-unread={looksUnread && !current ? "true" : undefined}
              onClick={() => onOpen(channel.id)}
              className={cn(
                CHANNEL_ROW_BASE_CLASS,
                CHANNEL_ROW_CLASSES[state],
                FOCUS_CLASS,
              )}
            >
              <S.channel
                aria-hidden="true"
                className={cn(
                  "fr:size-icon-small fr:shrink-0",
                  current ? "fr:text-accent-text" : "fr:text-text-faint",
                  drag.grips(index) && RAIL_LEAD_UNDER_GRIP_CLASS,
                )}
              />
              <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                <EmojiText text={channel.name} />
              </span>
              {counts && looksUnread ? (
                <span className="fr:sr-only">{unreadAnnouncement(counts)}</span>
              ) : null}
              {addressed > 0 ? (
                <Count count={addressed} size="small" />
              ) : looksUnread ? (
                <UnreadDot className="fr:mr-1.5" />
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

  return (
    <>
      {head}
      {menus.dialogs}
      <ChannelScroller menu={listMenu} label={CHANNEL_LIST_WORDS.list}>
        {rows}
        {drag.live}
        {listed.length === 0 ? (
          <EmptyLine>{CHANNEL_LIST_WORDS.none}</EmptyLine>
        ) : arranged.emptiedByFilters ? (
          <EmptyLine>{NO_MATCHING_CHANNELS}</EmptyLine>
        ) : null}
      </ChannelScroller>
    </>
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
        <UnreadPill side="above" onPress={() => goTo(out.above.at(-1))} />
      ) : null}
      {out.below.length > 0 ? (
        <UnreadPill side="below" onPress={() => goTo(out.below[0])} />
      ) : null}
    </div>
  );
}

function UnreadPill({
  side,
  onPress,
}: {
  side: "above" | "below";
  onPress: () => void;
}) {
  const Arrow = side === "above" ? S.arrowUp : S.arrowDown;
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        "fr:absolute fr:left-1/2 fr:z-sticky fr:flex fr:h-control-small fr:-translate-x-1/2 fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-button fr:border-0 fr:bg-main-button fr:px-3 fr:text-small fr:font-bold fr:whitespace-nowrap fr:text-on-main-button fr:shadow-bar fr:hover:bg-main-button-hover",
        side === "above" ? "fr:top-2" : "fr:bottom-2",
        FOCUS_CLASS,
      )}
    >
      <Arrow aria-hidden="true" className="fr:size-icon-small" />
      {UNREAD_JUMP_WORDS[side]}
    </button>
  );
}

/** The channel the app lands on when none is open: the shared rule. */
export function useLandingChannel(): ListedChannel | null {
  const channels = useChannels().data as ListedChannel[] | undefined;
  return useMemo(() => {
    const listed = (channels ?? []).filter(
      (channel) => !isDirectChannel(channel),
    );
    const id = landingChannelId(listed, null);
    return listed.find((channel) => channel.id === id) ?? null;
  }, [channels]);
}
