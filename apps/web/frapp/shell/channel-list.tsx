"use client";

import { ArrowDown, ChevronDown, ChevronRight, Hash } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  FOLD_ALL_LABEL,
  HIDE_MUTED_LABEL,
  NO_MATCHING_CHANNELS,
  UNFOLD_ALL_LABEL,
  UNREAD_ONLY_LABEL,
  addressedCount,
  arrangeChannelSidebar,
  countsLookUnread,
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
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
} from "@repo/hooks";
import { isDirectChannel } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { scrollWithin } from "../ui/scroll-within";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { Count, UnreadDot } from "./count";

export const CHANNEL_LIST_WORDS = {
  /** The heading over channels in no category (R6Side, day one). */
  channels: "Channels",
  list: "Channels",
  failed: "The channels didn't load",
  loading: "Loading the channels",
  none: "No channels yet.",
} as const;

/** "1 more unread", "3 more unread": what is unread further down the list. */
export function moreUnreadLabel(count: number): string {
  return `${count} more unread`;
}

/** "Show all 61": back from Unread only to the whole list. */
export function showAllLabel(count: number): string {
  return `Show all ${count}`;
}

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
  "fr:mt-1.5 fr:flex fr:h-chip fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-chip fr:border-0 fr:bg-transparent fr:pr-3 fr:pl-2.5 fr:text-left fr:text-small fr:font-semibold fr:text-text-faint fr:hover:text-text";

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
 * Direct messages are not here; they are the Messages page.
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
  const categoriesQuery = useCategories();
  const unread = sidebarUnreadCounts(useChannelUnreadCounts());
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
  const setFilter = useSetSidebarFilter();
  const setCollapsed = useSetSidebarSectionCollapsed();

  const listed = useMemo(
    () =>
      ((channelsQuery.data ?? []) as ListedChannel[]).filter(
        (channel) => !isDirectChannel(channel) && !channel.hidden,
      ),
    [channelsQuery.data],
  );

  const arranged = useMemo(() => {
    const grouped = groupChannelsByCategory(
      listed,
      (categoriesQuery.data ?? []) as { id: string; name: string }[],
    );
    return arrangeChannelSidebar({
      sections: sidebarSections(grouped, {
        channels: CHANNEL_LIST_WORDS.channels,
        direct: "",
      }).filter((section) => section.key !== "direct"),
      pinnedIds: preferences.pinnedIds,
      collapsed: preferences.collapsed,
      filters: preferences.filters,
      activeChannelId: openChannelId,
      titleOf: (channel) => channel.name,
      unreadByChannelId: unread,
      mutedChannelIds: muted,
      quietsPlainUnread: quiets,
    });
  }, [
    listed,
    categoriesQuery.data,
    preferences,
    openChannelId,
    unread,
    muted,
    quiets,
  ]);

  const foldable = arranged.sections.filter(
    (section) => section.key !== "pinned",
  );
  const allFolded =
    foldable.length > 0 && foldable.every((section) => section.collapsed);

  const listMenu: MenuEntry[] = [
    {
      label: UNREAD_ONLY_LABEL,
      icon: <UnreadDot />,
      checked: preferences.filters.unreadOnly,
      onSelect: () =>
        setFilter.mutate({ unread_only: !preferences.filters.unreadOnly }),
    },
    {
      label: HIDE_MUTED_LABEL,
      icon: <Hash aria-hidden="true" />,
      checked: preferences.filters.hideMuted,
      onSelect: () =>
        setFilter.mutate({ hide_muted: !preferences.filters.hideMuted }),
    },
    ...(foldable.length > 1
      ? [
          "separator" as const,
          {
            label: allFolded ? UNFOLD_ALL_LABEL : FOLD_ALL_LABEL,
            icon: allFolded ? (
              <ChevronDown aria-hidden="true" />
            ) : (
              <ChevronRight aria-hidden="true" />
            ),
            onSelect: () => {
              for (const section of foldable) {
                if (section.collapsed === allFolded) {
                  setCollapsed.mutate({
                    sectionKey: section.key,
                    collapsed: !allFolded,
                  });
                }
              }
            },
          } satisfies MenuEntry,
        ]
      : []),
  ];

  if (channelsQuery.data === undefined) {
    return channelsQuery.isError ? (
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
      const Chevron = section.collapsed ? ChevronRight : ChevronDown;
      rows.push(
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
          <Chevron aria-hidden="true" className="fr:size-3 fr:shrink-0" />
          <span aria-hidden="true" className="fr:truncate">
            <EmojiText text={section.label} />
          </span>
        </button>,
      );
    }
    for (const channel of section.rows) {
      const counts = unread?.get(channel.id);
      const looksUnread = counts
        ? countsLookUnread(false, counts, quiets(channel.id))
        : false;
      const addressed = counts ? addressedCount(false, counts) : 0;
      const current = channel.id === openChannelId;
      const state = current ? "current" : looksUnread ? "unread" : "read";
      rows.push(
        <button
          key={`${section.key}-${channel.id}`}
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
          <Hash
            aria-hidden="true"
            className={cn(
              "fr:size-icon-small fr:shrink-0",
              current ? "fr:text-accent-text" : "fr:text-text-faint",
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
        </button>,
      );
    }
  }

  return (
    <ChannelScroller menu={listMenu} label={CHANNEL_LIST_WORDS.list}>
      {rows}
      {listed.length === 0 ? (
        <EmptyLine>{CHANNEL_LIST_WORDS.none}</EmptyLine>
      ) : arranged.emptiedByFilters ? (
        <EmptyLine>{NO_MATCHING_CHANNELS}</EmptyLine>
      ) : null}
    </ChannelScroller>
  );
}

/**
 * The list's scrolling body, with the pill that says what is unread below
 * the fold (R6Side: "1 more unread") and scrolls to it. A right click
 * anywhere on the list opens its filters.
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
  const [below, setBelow] = useState<HTMLElement[]>([]);

  const measure = useCallback(() => {
    const node = scroller.current;
    if (!node) return;
    const floor = node.getBoundingClientRect().bottom;
    const hidden = [
      ...node.querySelectorAll<HTMLElement>('[data-unread="true"]'),
    ].filter((row) => row.getBoundingClientRect().top >= floor);
    setBelow((previous) =>
      previous.length === hidden.length &&
      previous.every((row, index) => row === hidden[index])
        ? previous
        : hidden,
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

  return (
    <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
      <ContextMenu entries={menu}>
        <div
          ref={scroller}
          role="group"
          aria-label={label}
          onScroll={measure}
          className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:pb-2"
        >
          {children}
        </div>
      </ContextMenu>
      {below.length > 0 ? (
        <button
          type="button"
          onClick={() =>
            scrollWithin(below[0], {
              block: "center",
              behavior: "smooth",
              container: scroller.current,
            })
          }
          className={cn(
            "fr:absolute fr:bottom-2 fr:left-1/2 fr:z-sticky fr:flex fr:h-control-small fr:-translate-x-1/2 fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-button fr:border-0 fr:bg-main-button fr:px-3 fr:text-small fr:font-bold fr:whitespace-nowrap fr:text-on-main-button fr:shadow-bar fr:hover:bg-main-button-hover",
            FOCUS_CLASS,
          )}
        >
          {moreUnreadLabel(below.length)}
          <ArrowDown aria-hidden="true" className="fr:size-3.5" />
        </button>
      ) : null}
    </div>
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
