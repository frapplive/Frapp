import { StyleSheet, View } from "react-native";
import { usePushReminder } from "@/lib/notifications/use-push-primer";
import { size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { NoticeStrip } from "@repo/ui/phone/notice-strip";

export const NOTIFICATIONS_CARD_WORDS = {
  title: "Notifications are off",
  body: "Mentions, messages and new events don’t reach this phone.",
  turnOn: "Turn on",
  openSettings: "Open Settings",
  close: "Close Notifications are off",
} as const;

/**
 * The second ask for notifications, at the top of Chat (#8306, as drawn
 * 12-21): what is missed while push is off, and the one button that fixes it,
 * worded for what it will do. When it shows is `shouldOfferReminder`'s.
 */
export function NotificationsCard() {
  const reminder = usePushReminder();
  if (!reminder.show) return null;
  return (
    <View style={styles.card}>
      <NoticeStrip
        card
        label={NOTIFICATIONS_CARD_WORDS.title}
        symbol="notificationsOff"
        title={NOTIFICATIONS_CARD_WORDS.title}
        line={NOTIFICATIONS_CARD_WORDS.body}
        asks={
          <Button
            variant="main"
            size="small"
            label={
              reminder.action === "settings"
                ? NOTIFICATIONS_CARD_WORDS.openSettings
                : NOTIFICATIONS_CARD_WORDS.turnOn
            }
            track="Turn on notifications"
            pending={reminder.isRequesting}
            onPress={() => void reminder.turnOn()}
          />
        }
        dismiss={{
          label: NOTIFICATIONS_CARD_WORDS.close,
          onPress: reminder.dismiss,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: size.screenInset,
    marginTop: space[1.5],
    marginBottom: space[1],
  },
});
