import { StyleSheet, Text, View } from "react-native";
import { radius, size, space, text } from "../theme";
import { useAccent } from "../ui/provider";

/**
 * Something new in a channel: a dot in the chapter's colour, as web's
 * sidebar draws it (R6Side). Decorative: the row says it in words.
 */
export function UnreadDot() {
  const accent = useAccent();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.dot, { backgroundColor: accent.primary }]}
    />
  );
}

/**
 * How many messages address the member (a mention): a count in the
 * chapter's colour, as web's sidebar draws it. Decorative, as the dot.
 */
export function UnreadCount({ count }: { count: number }) {
  const accent = useAccent();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.count, { backgroundColor: accent.primary }]}
    >
      <Text style={[styles.countText, { color: accent.onPrimary }]}>
        {count > 99 ? "99+" : count}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: size.unreadDot,
    height: size.unreadDot,
    borderRadius: radius.full,
  },
  count: {
    minWidth: size.countSmall,
    height: size.countSmall,
    borderRadius: radius.full,
    paddingHorizontal: space[1.5],
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { ...text("small", "bold") },
});
