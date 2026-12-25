import { StyleSheet, View } from "react-native";
import { useNotifications } from "@repo/hooks";
import { notificationsLabel } from "@repo/validation";
import { color, radius, size, space } from "@repo/theme/phone";
import { IconButton } from "../ui/button";

/**
 * The bell atop Chat (R10Phones): a round glass button that opens
 * Notifications. It wears a dot while anything is unread and says how many
 * to a screen reader (R15Shell: no dot once everything is read).
 *
 * The count is read on load and on refetch, as web's is; live counts come
 * with Stage 2 (#6450).
 */
export function BellButton({ onPress }: { onPress: () => void }) {
  const notifications = useNotifications();
  const rows = (notifications.data ?? []) as { read_at?: string | null }[];
  const unread = rows.filter((row) => !row.read_at).length;
  return (
    <View>
      <IconButton
        track="bell-button: notifications label"
        surface="glass"
        symbol="notifications"
        label={notificationsLabel(unread)}
        onPress={onPress}
      />
      {unread > 0 ? (
        <View pointerEvents="none" style={styles.dot} testID="bell-dot" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: "absolute",
    top: space[2],
    right: space[2],
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
  },
});
