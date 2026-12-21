import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { channelPreviewLine } from "@repo/chat-core/channel-preview";
import { formatEventRelativeWhen, formatEventWhenOr } from "@repo/formatting";
import {
  resolveAuthorLabel,
  resolveAuthorName,
  sidebarMutedChannelIds,
  sidebarUnreadCounts,
  useActiveChapterId,
  useChannelLatestMessages,
  useChannelNotificationPreferences,
  useChannelUnreadCounts,
  useChannels,
  useEvents,
  useMemberDisplayNames,
  useNowDate,
  useOwnOpenTasks,
  useViewerUserId,
} from "@repo/hooks";
import {
  formatDueDate,
  formatEventTime,
  isDueUrgent,
  selectNextEvent,
  selectNextTask,
} from "@repo/hooks/up-next";
import { isDirectChannel } from "@repo/validation";
import {
  announcementChannelIds,
  awayRows,
  awaySinceLabel,
  type AwayRow,
} from "@/lib/chat/away-updates";
import { useChatAway } from "@/lib/chat/use-chat-away";
import { useServesChapterFeatures } from "@/lib/tenant-kind";
import { color, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Symbol, type SymbolName } from "../ui/symbol";
import { eventPath, taskPath } from "../shell/places";
import { UnreadCount } from "../ui/unread-marks";

/** The words chat home's two cards draw (#7872), as today's say them. */
export const HOME_CARD_WORDS = {
  upNext: "Up next",
  away: "While you were away",
  closeAway: "Close While you were away",
} as const;

const AWAY_SYMBOL: Record<AwayRow["kind"], SymbolName> = {
  mention: "mention",
  announcement: "announcement",
  busy: "channel",
};

/**
 * "While you were away" at the top of chat home (#5464; #7872 brings it to
 * the new look, as drawn 12-14): after hours off Chat, the few channels with
 * something new since, a mention first, then announcements, then the
 * busiest (`awayRows`, today's rule). Each row is its kind's symbol, the
 * channel and its last message; only a mention carries a count. A tap opens
 * the channel; the card leaves once those are read, or on its x.
 */
export function AwayCard({ onOpen }: { onOpen: (channelId: string) => void }) {
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const focused = useIsFocused();
  const now = useNowDate();
  const away = useChatAway({ viewerId, chapterId, focused });
  const stretch = away.stretch;
  const open = stretch !== null && !stretch.closed;
  const channelsQuery = useChannels();
  const unread = sidebarUnreadCounts(useChannelUnreadCounts());
  const muted = sidebarMutedChannelIds(useChannelNotificationPreferences());
  const { nameFor } = useMemberDisplayNames();
  const latest = useChannelLatestMessages({ enabled: open });
  const rows = useMemo(() => {
    if (!open || !unread || !latest.data || !channelsQuery.data) return null;
    const channels = (
      channelsQuery.data as {
        id: string;
        name: string;
        type: string;
        hidden?: boolean;
      }[]
    ).filter((channel) => !isDirectChannel(channel) && !channel.hidden);
    const latestById = new Map(latest.data.map((row) => [row.channel_id, row]));
    return awayRows({
      channels,
      unread,
      announcementIds: announcementChannelIds(channelsQuery.data),
      mutedIds: muted,
      latestAt: new Map(
        latest.data.map((row) => [row.channel_id, row.created_at]),
      ),
      since: stretch.since,
      onlyIds: stretch.ids,
      previewOf: (channelId) => {
        const message = latestById.get(channelId);
        return message
          ? channelPreviewLine(message, {
              isOneToOne: false,
              viewerId,
              nameOf: (author) => resolveAuthorName(author, nameFor),
              fallbackLabel: (author) =>
                resolveAuthorLabel(author, nameFor, null),
            })
          : null;
      },
    });
  }, [
    open,
    stretch,
    unread,
    latest.data,
    channelsQuery.data,
    muted,
    viewerId,
    nameFor,
  ]);
  // The first rows fix what the card is about; none left ends the stretch.
  const { freeze, end } = away;
  // `freeze` ignores a stretch already fixed, so each new stretch (back
  // after hours away, another chapter) is fixed by its own first rows.
  useEffect(() => {
    if (!stretch || rows === null) return;
    if (rows.length === 0) end();
    else if (stretch.ids === null) freeze(rows.map((row) => row.channelId));
  }, [stretch, rows, freeze, end]);
  if (!stretch || !rows || rows.length === 0) return null;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{HOME_CARD_WORDS.away}</Text>
        <Text style={styles.since}>
          {awaySinceLabel(stretch.since, now.getTime())}
        </Text>
        <View style={styles.close}>
          <IconButton
            size="base"
            symbol="close"
            label={HOME_CARD_WORDS.closeAway}
            onPress={away.close}
          />
        </View>
      </View>
      <Group look="bare">
        {rows.map((row) => (
          <Row
            key={row.channelId}
            size="compact"
            lead={
              <View style={styles.tile}>
                <Symbol
                  name={AWAY_SYMBOL[row.kind]}
                  size="small"
                  tint={row.kind === "mention" ? color.bad : color.textMuted}
                />
              </View>
            }
            title={row.name}
            meta={row.preview ?? undefined}
            emphasis="unread"
            trailing={
              row.mentions > 0 ? (
                <UnreadCount count={row.mentions} />
              ) : undefined
            }
            onOpen={() => onOpen(row.channelId)}
          />
        ))}
      </Group>
    </View>
  );
}

/**
 * Up next at the top of chat home (s04; #7872): the viewer's next event and
 * nearest owed task (`selectNextEvent`, `selectNextTask`, today's rules),
 * each a row that opens it. With neither it draws nothing: it is a glance
 * above the channels, never an empty card.
 */
export function UpNext({ onOpenPath }: { onOpenPath: (path: string) => void }) {
  const viewerId = useViewerUserId();
  const now = useNowDate();
  // A council has no events or tasks, and their routes refuse it (#5933).
  const chapterFeatures = useServesChapterFeatures();
  const events = useEvents({ enabled: chapterFeatures }).data;
  const tasks = useOwnOpenTasks({ enabled: chapterFeatures }).data;
  const event = useMemo(() => selectNextEvent(events, now), [events, now]);
  const task = useMemo(
    () => selectNextTask(tasks, viewerId),
    [tasks, viewerId],
  );
  if (!event && !task) return null;
  // A dated event by its day ("Tomorrow · All day"), never a midnight.
  const when = event
    ? formatEventWhenOr(
        event,
        (start) => formatEventTime(start, now),
        (shape) => formatEventRelativeWhen(shape, now),
      )
    : "";
  const due = task ? formatDueDate(task.due_date, now) : "";
  return (
    <View>
      <SectionHeader title={HOME_CARD_WORDS.upNext} />
      <Group>
        {event ? (
          <Row
            size="compact"
            lead={<Symbol name="event" size="small" tint={color.textMuted} />}
            title={event.name}
            meta={[when, event.location].filter(Boolean).join(" · ")}
            onOpen={() => onOpenPath(eventPath(event.id))}
          />
        ) : null}
        {task ? (
          <Row
            size="compact"
            lead={<Symbol name="task" size="small" tint={color.textMuted} />}
            title={task.title}
            meta={due}
            metaTone={isDueUrgent(task.due_date, now) ? "bad" : "muted"}
            onOpen={() => onOpenPath(taskPath(task.id))}
          />
        ) : null}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: size.screenInset,
    paddingTop: space[2],
    paddingBottom: space[1],
    borderRadius: radius.group,
    backgroundColor: color.raised,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[4],
    paddingRight: space[1],
  },
  title: { ...text("meta", "bold"), color: color.text },
  since: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  close: { marginLeft: "auto" },
  tile: {
    width: size.face,
    height: size.face,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    backgroundColor: color.fillHover,
  },
});
