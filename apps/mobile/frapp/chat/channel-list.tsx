import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  NO_MATCHING_CHANNELS,
  UNREAD_ONLY_LABEL,
  addressedCount,
  arrangeChannelSidebar,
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
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
} from "@repo/hooks";
import {
  CHANNEL_LIST_WORDS,
  isDirectChannel,
  showAllLabel,
} from "@repo/validation";
import { color, size, space } from "../theme";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { UnreadCount, UnreadDot } from "./unread-marks";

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
 * counts could not be read: unknown is never drawn as read (P5.9). Direct
 * messages are not here; they are the Messages tab.
 */
export function ChannelList({
  onOpen,
}: {
  onOpen: (channelId: string) => void;
}) {
  const channelsQuery = useChannels();
  const categoriesQuery = useCategories();
  const unread = sidebarUnreadCounts(useChannelUnreadCounts());
  const levels = useChannelNotificationPreferences();
  // The same reads web's list makes (#6471): Hide muted reads `muted`,
  // unread styling, Unread only and folds read `quiets`.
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
      activeChannelId: null,
      titleOf: (channel) => channel.name,
      unreadByChannelId: unread,
      mutedChannelIds: muted,
      quietsPlainUnread: quiets,
    });
  }, [listed, categoriesQuery.data, preferences, unread, muted, quiets]);

  if (channelsQuery.data === undefined) {
    return channelsQuery.isError ? (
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
        <SkeletonRow lead="none" size="compact" width="long" />
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" width="long" />
      </Skeleton>
    );
  }

  if (listed.length === 0) {
    return <EmptyLine line={CHANNEL_LIST_WORDS.none} />;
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
            size="meta"
            label={showAllLabel(listed.length)}
            onPress={() => setFilter.mutate({ unread_only: false })}
          />
        }
      />,
    );
  }
  const flat: ReactNode[] = [];
  for (const section of arranged.sections) {
    const rows = section.rows.map((channel) => {
      const counts = unread?.get(channel.id);
      const looksUnread = counts
        ? countsLookUnread(false, counts, quiets(channel.id))
        : false;
      const addressed = counts ? addressedCount(false, counts) : 0;
      return (
        <Row
          key={`${section.key}-${channel.id}`}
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
        />
      );
    });
    // Unread only is one flat list: its headings would be all it kept.
    if (unreadOnly) {
      flat.push(...rows);
      continue;
    }
    blocks.push(
      <View key={`section-${section.key}`} style={styles.section}>
        <SectionHeader
          title={section.label}
          folded={section.collapsed}
          onFoldedChange={(folded) =>
            setCollapsed.mutate({ sectionKey: section.key, collapsed: folded })
          }
        />
        {rows.length > 0 ? <Group>{rows}</Group> : null}
      </View>,
    );
  }
  if (unreadOnly && flat.length > 0) {
    blocks.push(<Group key="unread-rows">{flat}</Group>);
  }

  return (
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
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2] },
  section: { gap: space[1] },
  inset: { paddingHorizontal: size.screenInset },
});
