import { View } from "react-native";
import { useNotificationList } from "@repo/hooks/use-notification-list";
import { NOTIFICATIONS_WORDS } from "@repo/validation";
import { color } from "@repo/theme/phone";
import { SettingsRow } from "../settings/settings-rows";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "../ui/toast";
import { NotificationRow, useOpenNotification } from "./notification-row";
import { SHELL_PATHS } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/** How many of the unread ones are on your Profile. */
const NEWEST = 2;

/**
 * Your notifications, on your Profile under your numbers: the newest unread
 * ones and the way to all of them. With nothing unread it is one row.
 */
export function OwnNotifications() {
  const open = useShellNav();
  const { places } = useShellAccess();
  const { today, earlier, unreadCount } = useNotificationList({
    hasPlace: (place) => places.includes(place),
    toasts: { errorToast },
  });
  const openItem = useOpenNotification();
  const all = () => open(SHELL_PATHS.notifications);
  const newest = [...today, ...earlier]
    .filter((item) => item.unread)
    .slice(0, NEWEST);
  if (newest.length === 0) {
    return (
      <Group>
        <SettingsRow
          symbol="notifications"
          title={NOTIFICATIONS_WORDS.title}
          onOpen={all}
        />
      </Group>
    );
  }
  return (
    <View>
      <SectionHeader
        title={NOTIFICATIONS_WORDS.title}
        count={unreadCount}
        countTone="unread"
      />
      <Group>
        {newest.map((item) => (
          <NotificationRow
            key={item.key}
            item={item}
            // One that opens nothing opens the list, where it still is:
            // read, it leaves this one.
            onPress={(pressed, path) =>
              openItem(pressed, path ?? SHELL_PATHS.notifications)
            }
          />
        ))}
        <Row
          title={NOTIFICATIONS_WORDS.seeAll}
          label={NOTIFICATIONS_WORDS.seeAllLabel}
          track="See all notifications"
          trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
          onOpen={all}
        />
      </Group>
    </View>
  );
}
