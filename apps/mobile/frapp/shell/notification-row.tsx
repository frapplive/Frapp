import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import {
  notificationBadgeLook,
  notificationNoticeGlyph,
  notificationPromise,
  type NotificationBadgeGlyph,
  type NotificationKind,
  type NotificationNoticeGlyph,
} from "@repo/hooks/notification-rows";
import type { NotificationItem } from "@repo/hooks/use-notification-list";
import { getRecorder } from "@repo/observability/identified-posthog";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { FrappFace } from "../suggestions/parts";
import { Face } from "@repo/ui/phone/face";
import { Row } from "../ui/row";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { notificationPath, screensOf } from "./notification-path";
import { ONE_PRESS, useShellNav } from "./use-shell-nav";

/**
 * The phone's symbol for each glyph a notice can wear
 * (`notificationNoticeGlyph` in `@repo/hooks`): the shared rule says which
 * glyph a kind wears, and this says how the new tree draws it, the same
 * meanings as web's `NOTICE_SYMBOLS`, so a new glyph is added once (#6672).
 */
const NOTICE_SYMBOLS: Record<
  Exclude<NotificationNoticeGlyph, "frapp">,
  SymbolName
> = {
  tasks: "task",
  events: "event",
  billing: "billing",
  points: "points",
  service: "hours",
  reports: "reports",
  folder: "folder",
  activity: "activity",
  announcement: "announcement",
  notifications: "notifications",
  recruitment: "recruitment",
  council: "council",
  vote: "vote",
};

/** The phone's symbol for each badge glyph (`notificationBadgeLook`). */
const BADGE_SYMBOLS: Record<NotificationBadgeGlyph, SymbolName> = {
  direct: "messages",
  chat: "chat",
  announcement: "announcement",
};

/** The face of a notice no person is behind: its symbol, or Frapp's mark. */
function NoticeFace({ kind }: { kind: NotificationKind }) {
  const glyph = notificationNoticeGlyph(kind);
  return glyph === "frapp" ? (
    <FrappFace size="medium" />
  ) : (
    <Face
      name={null}
      shape="notice"
      size="medium"
      symbol={NOTICE_SYMBOLS[glyph]}
    />
  );
}

/** What a person's face wears on its corner for a kind, or nothing. */
function kindBadge(kind: NotificationKind) {
  const badge = notificationBadgeLook(kind);
  if (!badge) return undefined;
  if ("mark" in badge) return badge.mark;
  return <Symbol name={BADGE_SYMBOLS[badge.glyph]} size="badge" />;
}

/**
 * What a press on a notification does: it is read, and the place it belongs
 * to opens (`NOTIFICATION_PLACE` in `@repo/hooks`).
 */
export function useOpenNotification() {
  const open = useShellNav();
  // A row's screen is on its way, and the list still shows until it covers it.
  // Another row pressed then is not pressed at all: it opens nothing, stays
  // unread, and the first is still the one the recorder follows. It lets go
  // by itself too: on Profile, one that leads to Profile brings no new screen.
  const left = useRef(-Infinity);
  useFocusEffect(
    useCallback(() => {
      left.current = -Infinity;
    }, []),
  );
  return (item: NotificationItem, path: string | null) => {
    const now = Date.now();
    if (now - left.current < ONE_PRESS) return;
    if (path) left.current = now;
    item.read();
    const press = getRecorder()?.notificationPressed(() => ({
      id: item.key,
      was: "open",
      ...notificationPromise(item, item.destination, screensOf),
    }));
    if (path) {
      press?.went();
      open(path);
    } else press?.stayed();
  };
}

/** One notification, in the list of them and on your Profile. */
export function NotificationRow({
  item,
  onPress,
}: {
  item: NotificationItem;
  onPress: ReturnType<typeof useOpenNotification>;
}) {
  const { unread, person, time } = item;
  const path = item.destination && notificationPath(item.destination);
  return (
    <Row
      size="large"
      emphasis={unread ? "unread" : "read"}
      lead={
        <View style={styles.lead}>
          <View style={styles.dotSlot}>
            {unread ? <View style={styles.dot} /> : null}
          </View>
          {person ? (
            <Face
              name={person.name}
              src={person.src}
              tint={person.tint}
              size="medium"
              badge={kindBadge(item.kind)}
            />
          ) : (
            <NoticeFace kind={item.kind} />
          )}
        </View>
      }
      wrap
      title={item.title}
      meta={item.body ?? undefined}
      trailing={time ? <Text style={styles.when}>{time}</Text> : undefined}
      label={item.label}
      onOpen={path || unread ? () => onPress(item, path) : undefined}
    />
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dotSlot: { width: size.dot, alignItems: "center" },
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
  },
  when: { ...text("small"), color: color.textFaint },
});
