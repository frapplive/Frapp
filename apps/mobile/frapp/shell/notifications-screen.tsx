import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useMemberDisplayNames,
  useNotifications,
} from "@repo/hooks";
import { canTryAgain, failureLine } from "@repo/hooks/error-copy";
import {
  groupNotificationsBySource,
  notificationBadgeLook,
  notificationChatTarget,
  notificationItemTarget,
  notificationKindLabel,
  notificationLook,
  notificationNoticeGlyph,
  notificationTarget,
  notificationTitle,
  notificationWhen,
  splitNotificationsByDay,
  type NotificationEntry,
  type NotificationFilter,
  type NotificationBadgeGlyph,
  type NotificationKind,
  type NotificationNoticeGlyph,
  suggestionsNoticeSource,
} from "@repo/hooks/notification-rows";
import { NOTIFICATIONS_WORDS, SHELL_WORDS } from "@repo/validation";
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
import { CHAT_REPORTS_HOME } from "@repo/hooks/settings-old-links";
import { minutesArrivalRoute } from "../resources/open-file";
import {
  CALENDAR_TASKS_PATH,
  calendarPostingPath,
  channelPath,
  eventPath,
  notificationTargetPath,
  settingsPageRoute,
  taskPath,
} from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";
import { usePointWords } from "@repo/hooks/use-point-words";

/** Chapter › Chat's report queue, a screen of its own (3F7, #7449). */
const REPORT_QUEUE_PATH = settingsPageRoute(
  { id: CHAT_REPORTS_HOME.page },
  { tab: CHAT_REPORTS_HOME.tab, view: CHAT_REPORTS_HOME.view },
);

type NotificationRow = {
  id: string;
  title: string;
  body?: string | null;
  data?: unknown;
  /** The chat message a chat row is about, kept in its own column. */
  chat_message_id?: string | null;
  read_at?: string | null;
  created_at: string;
};

/**
 * The phone's symbol for each glyph a notice can wear
 * (`notificationNoticeGlyph` in `@repo/hooks`): the shared rule says which
 * glyph a kind wears, and this says how the new tree draws it, the same
 * meanings as web's `NOTICE_SYMBOLS`, so a new glyph is added once (#6672).
 */
const NOTICE_SYMBOLS: Record<NotificationNoticeGlyph, SymbolName> = {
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
};

/** The phone's symbol for each badge glyph (`notificationBadgeLook`). */
const BADGE_SYMBOLS: Record<NotificationBadgeGlyph, SymbolName> = {
  direct: "messages",
  chat: "chat",
  announcement: "announcement",
};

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
 * (`notificationTargetPath`: the chapter turned Calendar off, say). A new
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
  const words = usePointWords();
  const open = useShellNav();
  const { places } = useShellAccess();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkNotificationsRead();
  const names = useMemberDisplayNames();

  const rows = useMemo(
    () => (notifications.data ?? []) as NotificationRow[],
    [notifications.data],
  );
  const unreadCount = rows.filter((row) => !row.read_at).length;
  const entries = useMemo(
    () =>
      groupNotificationsBySource(rows, {
        isUnread: (row) => !row.read_at,
        filter,
      }),
    [rows, filter],
  );
  const now = new Date();
  const { today, earlier } = splitNotificationsByDay(entries, now);

  const read = (entry: NotificationEntry<NotificationRow>) => {
    if (entry.unreadIds.length === 1 && entry.unreadIds[0]) {
      markRead.mutate(entry.unreadIds[0]);
    } else if (entry.unreadIds.length > 1) {
      markAllRead.mutate({ ids: entry.unreadIds });
    }
  };

  const readAll = () =>
    markAllRead.mutate(undefined, {
      onError: (error) =>
        errorToast({
          line: failureLine(error, NOTIFICATIONS_WORDS.markAllReadFailed),
          track: "notifications: mark all read failed",
          retry: canTryAgain(error) ? readAll : undefined,
        }),
    });

  const group = (label: string, list: NotificationEntry<NotificationRow>[]) =>
    list.length === 0 ? null : (
      <View>
        <SectionHeader title={label} />
        <Group>
          {list.map((entry) => {
            const row = entry.lead;
            const look = notificationLook(row);
            const person = look.personId ? names.nameFor(look.personId) : null;
            const title = notificationTitle(row.title);
            const when = notificationWhen(row.created_at, now);
            const unread = entry.unreadIds.length > 0;
            // A new report opens the report queue in Settings (3F10, #7452).
            // Suggested tasks open their minutes, read first so they land
            // where `minutesOpening` places them, or Calendar's Tasks for
            // last year's (#7811), as the push and web's bell do.
            const suggestions = suggestionsNoticeSource(row);
            const page = notificationTargetPath(
              notificationTarget(row, (id) => Object.hasOwn(names.byId, id)),
              places,
            );
            const chat = page ? notificationChatTarget(row) : null;
            const item = page ? notificationItemTarget(row) : null;
            const path =
              look.kind === "reports"
                ? REPORT_QUEUE_PATH
                : chat
                  ? channelPath(
                      chat.channelId,
                      chat.threadRootId ?? chat.messageId ?? undefined,
                    )
                  : item
                    ? item.kind === "event"
                      ? eventPath(item.eventId)
                      : item.kind === "task"
                        ? taskPath(item.taskId)
                        : calendarPostingPath(item.postingId)
                    : suggestions && page
                      ? suggestions.meetingId
                        ? minutesArrivalRoute(suggestions.meetingId)
                        : CALENDAR_TASKS_PATH
                      : page;
            const kind = notificationKindLabel(look.kind, words);
            return (
              <Row
                key={entry.key}
                size="large"
                emphasis={unread ? "unread" : "read"}
                lead={
                  <View style={styles.lead}>
                    <View style={styles.dotSlot}>
                      {unread ? <View style={styles.dot} /> : null}
                    </View>
                    {look.personId ? (
                      <Face
                        name={person}
                        src={names.avatarFor(look.personId)}
                        tint={names.avatarTintFor(look.personId)}
                        size="medium"
                        badge={kindBadge(look.kind)}
                      />
                    ) : (
                      <Face
                        name={null}
                        shape="notice"
                        size="medium"
                        symbol={
                          NOTICE_SYMBOLS[notificationNoticeGlyph(look.kind)]
                        }
                      />
                    )}
                  </View>
                }
                title={title}
                meta={row.body ?? undefined}
                trailing={
                  when ? (
                    <Text style={styles.when}>{when.time}</Text>
                  ) : undefined
                }
                label={[
                  unread ? NOTIFICATIONS_WORDS.unread : null,
                  kind,
                  title,
                  row.body,
                  when?.time,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onOpen={
                  path || unread
                    ? () => {
                        read(entry);
                        if (path) open(path);
                      }
                    : undefined
                }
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
              disabled={unreadCount === 0 || markAllRead.isPending}
              onPress={readAll}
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
      ) : rows.length === 0 ? (
        <View style={styles.nothing}>
          <Text style={styles.nothingTitle}>
            {NOTIFICATIONS_WORDS.nothingYet}
          </Text>
          <Text style={styles.nothingLine}>
            {NOTIFICATIONS_WORDS.nothingYetLine}
          </Text>
        </View>
      ) : entries.length === 0 ? (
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
          {group(NOTIFICATIONS_WORDS.today, today)}
          {group(NOTIFICATIONS_WORDS.earlier, earlier)}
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
