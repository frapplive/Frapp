import { StyleSheet, Text, View } from "react-native";
import { usePushReminder } from "@/lib/notifications/use-push-primer";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Symbol } from "@repo/ui/phone/symbol";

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
      <View style={styles.head}>
        <View style={styles.symbol}>
          <Symbol name="notificationsOff" size="small" tint={color.text} />
        </View>
        <View style={styles.words}>
          <Text style={styles.title}>{NOTIFICATIONS_CARD_WORDS.title}</Text>
          <Text style={styles.body}>{NOTIFICATIONS_CARD_WORDS.body}</Text>
        </View>
        <IconButton
          size="small"
          symbol="close"
          label={NOTIFICATIONS_CARD_WORDS.close}
          onPress={reminder.dismiss}
        />
      </View>
      <View style={styles.action}>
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: size.screenInset,
    marginTop: space[1.5],
    marginBottom: space[1],
    paddingTop: space[1],
    paddingBottom: space[3],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingLeft: space[3.5],
    paddingRight: space[1],
  },
  symbol: { paddingTop: space[2.5] },
  words: { flex: 1, paddingTop: space[2] },
  title: { ...text("bodyLarge", "semibold"), color: color.text },
  body: { ...text("meta"), color: color.textMuted },
  action: {
    alignItems: "flex-end",
    paddingTop: space[2.5],
    paddingRight: space[3.5],
  },
});
