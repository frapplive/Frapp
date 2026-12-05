import { StyleSheet, Text, View } from "react-native";
import { countLabel } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";

/**
 * Something new in a channel: a dot in the main button's colour, as web's
 * sidebar and the phone's bell draw it (R6Side). Never the chapter's
 * colour, which marks only what is selected, on or a link. Decorative: the
 * row says it in words.
 */
export function UnreadDot() {
  return (
    <View
      testID="unread-dot"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.dot}
    />
  );
}

/**
 * How many messages address the member (a mention): a count, as web's
 * sidebar draws it (`countLabel`, one rule with web). Decorative, as the dot.
 */
export function UnreadCount({ count }: { count: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="unread-count"
      style={styles.count}
    >
      <Text style={styles.countText}>{countLabel(count)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: size.unreadDot,
    height: size.unreadDot,
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
  },
  count: {
    minWidth: size.countSmall,
    height: size.countSmall,
    borderRadius: radius.full,
    paddingHorizontal: space[1.5],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.mainButton,
  },
  countText: { ...text("small", "bold"), color: color.onMainButton },
});
