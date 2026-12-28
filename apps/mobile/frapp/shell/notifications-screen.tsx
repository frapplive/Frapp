import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  useNotificationList,
  type NotificationItem,
} from "@repo/hooks/use-notification-list";
import { NOTIFICATIONS_WORDS, SHELL_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { ViewWord } from "@repo/ui/phone/view-word";
import { NotificationRow, useOpenNotification } from "./notification-row";
import { NOTIFICATION_SETTINGS_PATH } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * Notifications (R10Phones, "Notifications"; R15Shell for nothing unread and
 * for someone new): one inbox, opened from your Profile. Today, then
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

  const openItem = useOpenNotification();

  // Over the newest of them, and never the bar's button: people open this to
  // read, and what it does can't be undone.
  const readAll = (
    <LinkButton
      label={NOTIFICATIONS_WORDS.markAllRead}
      disabled={list.readAllOff}
      onPress={list.readAll}
    />
  );
  const group = (
    label: string,
    items: NotificationItem[],
    action?: ReactNode,
  ) =>
    items.length === 0 ? null : (
      <View>
        <SectionHeader title={label} action={action} />
        <Group>
          {items.map((item) => (
            <NotificationRow key={item.key} item={item} onPress={openItem} />
          ))}
        </Group>
      </View>
    );

  return (
    <Screen
      refreshable
      header={
        <Header
          title={NOTIFICATIONS_WORDS.title}
          picture="bell"
          view={
            <View style={styles.words}>
              <ViewWord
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
              <LinkButton
                label={SHELL_WORDS.settings}
                track="Notification settings"
                tone="words"
                onPress={() => open(NOTIFICATION_SETTINGS_PATH)}
              />
            </View>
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
        <EmptyPlace place="notifications" />
      ) : list.nothingShown ? (
        <EmptyPlace
          place="notifications"
          line={NOTIFICATIONS_WORDS.nothingUnread}
          also={
            <Button
              label={NOTIFICATIONS_WORDS.showAll}
              onPress={() => setFilter("all")}
            />
          }
        />
      ) : (
        <View style={styles.groups}>
          {group(NOTIFICATIONS_WORDS.today, list.today, readAll)}
          {group(
            NOTIFICATIONS_WORDS.earlier,
            list.earlier,
            list.today.length === 0 ? readAll : undefined,
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  words: { flexDirection: "row", alignItems: "center", gap: space[4] },
});
