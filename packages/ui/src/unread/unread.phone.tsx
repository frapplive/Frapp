import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { unreadLook } from "./unread.look";
import { unreadLabel, type UnreadCountProps } from "./unread.model";

const ui = phoneLook(unreadLook);

/** The row says it in words, so a mark is for the eye. */
const UNREAD = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/** Something new, with no number to give. */
export function UnreadDot() {
  return <View {...ui("dot")} {...UNREAD} />;
}

/** How many things there address someone. */
export function UnreadCount({ count, size = "small" }: UnreadCountProps) {
  const label = unreadLabel(count);
  if (label === null) return null;
  return (
    <View
      {...ui("count", { size: size === "base" ? size : undefined })}
      {...UNREAD}
    >
      <Text {...ui("figure")} style={[ui("figure").style, styles.figure]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  figure: { fontVariant: ["tabular-nums"] },
});
