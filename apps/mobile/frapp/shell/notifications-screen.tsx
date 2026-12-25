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
import {
  useNotificationList,
  type NotificationItem,
} from "@repo/hooks/use-notification-list";
import { getRecorder } from "@repo/observability/identified-posthog";
import { NOTIFICATIONS_WORDS, SHELL_WORDS } from "@repo/validation";
import { FrappFace } from "../suggestions/parts";
import { color, radius, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { notificationPath, screensOf } from "./notification-path";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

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
 * Notifications (R10Phones, "Notifications"; R15Shell for nothing unread and
 * for someone new): one inbox, opened by the bell atop Chat. Today, then
 * Earlier, newest first; what is unread is white and bold with a dot before
 * it. All and Unread are the page's two views, and Mark all read is greyed
 * when nothing is unread. A press marks the notification read and opens the
 * place it belongs to (`NOTIFICATION_PLACE` in `@repo/hooks`).
 *
 * A notification with nowhere to go is pressable only while it is unread:
 * the press reads it, and a read one does nothing, so it is not drawn as a
 * door. That is one about something with no page of its own (billing, a
 * report, an import), and one whose place this member's shell doesn't have
 * (`notificationDestination`: the chapter turned Calendar off, say). A new
 * member's notice opens their page, and a points or service hours notice
 * your Profile on that tab (3D7, #7439).
 *
 * A person's face wears the kind's badge on its corner, and a notice no
 * person is behind is a round, neutral tile with its kind's symbol (#6672;
 * the boards draw no tile hue, so `NOTIFICATION_TILE_HUE` is not drawn).
 *
 * An approver's "<Name> logged 2 service hours" opens Waiting for review
 * in Settings › Points and hours (#7897), as web's bell does.
 *
 * Not built, and named in the PR: a row that carries its own action
 * (the board's Approve and Decline, in place in the list), which needs the
 * backend brief (B0);
 * and the bold name inside a title, which web draws and the phone's `Row`
 * has no slot for.
 */
export function NotificationsScreen() {
  const open = useShellNav();
  const { places } = useShellAccess();
  const list = useNotificationList({
    hasPlace: (place) => places.includes(place),
    toasts: { errorToast },
  });
  const { notifications, filter, setFilter, unreadCount } = list;

  // A row's screen is on its way, and the list still shows until it covers it.
  // Another row pressed then is not pressed at all: it opens nothing, stays
  // unread, and the first is still the one the recorder follows.
  const leaving = useRef(false);
  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
    }, []),
  );
  const openItem = (item: NotificationItem, path: string | null) => {
    if (leaving.current) return;
    leaving.current = path !== null;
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

  const group = (label: string, items: NotificationItem[]) =>
    items.length === 0 ? null : (
      <View>
        <SectionHeader title={label} />
        <Group>
          {items.map((item) => {
            const { unread, person, time } = item;
            const path = item.destination && notificationPath(item.destination);
            return (
              <Row
                key={item.key}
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
                trailing={
                  time ? <Text style={styles.when}>{time}</Text> : undefined
                }
                label={item.label}
                onOpen={path || unread ? () => openItem(item, path) : undefined}
              />
            );
          })}
        </Group>
      </View>
    );

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={SHELL_WORDS.chat}
          title={NOTIFICATIONS_WORDS.title}
          action={
            <LinkButton
              label={NOTIFICATIONS_WORDS.markAllRead}
              disabled={list.readAllOff}
              onPress={list.readAll}
            />
          }
          views={
            <ViewSwitch
              label={NOTIFICATIONS_WORDS.title}
              value={filter}
              onChange={setFilter}
              views={[
                { value: "all", label: NOTIFICATIONS_WORDS.all },
                {
                  value: "unread",
                  label: NOTIFICATIONS_WORDS.unread,
                  count: unreadCount > 0 ? unreadCount : undefined,
                },
              ]}
            />
          }
        />
      }
    >
      {notifications.data === undefined ? (
        notifications.isError ? (
          <ErrorCard
            title={NOTIFICATIONS_WORDS.failed}
            error={notifications.error}
            retrying={notifications.isFetching}
            onRetry={() => void notifications.refetch()}
          />
        ) : (
          <Skeleton label={NOTIFICATIONS_WORDS.loading}>
            <SkeletonRow lead="person" size="large" />
            <SkeletonRow lead="person" size="large" />
            <SkeletonRow lead="person" size="large" />
          </Skeleton>
        )
      ) : list.nothingYet ? (
        <View style={styles.nothing}>
          <Text style={styles.nothingTitle}>
            {NOTIFICATIONS_WORDS.nothingYet}
          </Text>
          <Text style={styles.nothingLine}>
            {NOTIFICATIONS_WORDS.nothingYetLine}
          </Text>
        </View>
      ) : list.nothingShown ? (
        <EmptyLine
          line={NOTIFICATIONS_WORDS.nothingUnread}
          action={
            <LinkButton
              size="meta"
              label={NOTIFICATIONS_WORDS.showAll}
              onPress={() => setFilter("all")}
            />
          }
        />
      ) : (
        <View style={styles.groups}>
          {group(NOTIFICATIONS_WORDS.today, list.today)}
          {group(NOTIFICATIONS_WORDS.earlier, list.earlier)}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  lead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dotSlot: { width: size.dot, alignItems: "center" },
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
  },
  when: { ...text("small"), color: color.textFaint },
  nothing: {
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[8],
  },
  nothingTitle: { ...text("body", "semibold"), color: color.text },
  nothingLine: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
