import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { channelPreviewLine } from "@repo/chat-core/channel-preview";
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
  useMemberDisplayNames,
  useNowDate,
  useNowOrNext,
  useViewerUserId,
} from "@repo/hooks";
import { CHANNELS_HOME_WORDS, isDirectChannel } from "@repo/validation";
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
import { eventPath } from "../shell/places";
import { UnreadCount } from "../ui/unread-marks";

/** The words "While you were away" draws (#7872), as today's says them. */
export const HOME_CARD_WORDS = {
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
 * Now, or Up next while nothing is on, at the top of chat home (#8304;
 * `useNowOrNext`, one rule with web): a row for each event under way, till
 * when in green and then the member's own mark or the place; else the one
 * event ahead. A row opens its event. With neither it draws nothing: it is
 * a glance above the channels, never an empty card.
 */
export function NowOrNext({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  // A council has no events, and their routes refuse it (#5933).
  const shown = useNowOrNext({ enabled: useServesChapterFeatures() });
  if (!shown) return null;
  if (shown.kind === "next") {
    return (
      <View>
        <SectionHeader title={CHANNELS_HOME_WORDS.upNext} />
        <Group>
          <Row
            size="compact"
            track="Up next event"
            lead={<Symbol name="event" size="small" tint={color.textMuted} />}
            title={shown.title}
            meta={shown.meta}
            onOpen={() => onOpenPath(eventPath(shown.eventId))}
          />
        </Group>
      </View>
    );
  }
  return (
    <View>
      <SectionHeader title={CHANNELS_HOME_WORDS.now} />
      <Group>
        {shown.rows.map((row) => (
          <Row
            key={row.eventId}
            size="compact"
            track="Now event"
            lead={
              <View>
                <Symbol name="event" size="small" tint={color.textMuted} />
                <View style={styles.live} />
              </View>
            }
            title={row.title}
            metaLive={row.until}
            meta={row.rest ?? undefined}
            onOpen={() => onOpenPath(eventPath(row.eventId))}
          />
        ))}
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
  // On, as the green of its line says: a dot at the symbol's corner, cut
  // out of the pane it sits on.
  live: {
    position: "absolute",
    top: -space[1],
    right: -space[1],
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    borderWidth: space[0.5],
    borderColor: color.pane,
    backgroundColor: color.ok,
  },
  tile: {
    width: size.face,
    height: size.face,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    backgroundColor: color.fillHover,
  },
});
