import {
  type AccessibilityRole,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
} from "react-native";
import { ASK_COPY, ASK_NAME_PARTS } from "@repo/validation";
import { color, text } from "../theme";

export type WordmarkRole = "display" | "title" | "body" | "label";

/**
 * Frapp Intelligence's own wordmark (#8548): "Frapp" in Figtree 600 and
 * `color.text`, a space, "Intelligence" in Figtree 300 and `color.houseGold`.
 * One line, cut with an ellipsis like any title; a screen reader hears
 * "Frapp Intelligence" as one name.
 */
export function Wordmark({
  role = "body",
  accessibilityRole,
  style,
}: {
  role?: WordmarkRole;
  accessibilityRole?: AccessibilityRole;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      accessibilityRole={accessibilityRole}
      accessibilityLabel={ASK_COPY.name}
      numberOfLines={1}
      style={[text(role), styles.root, style]}
    >
      <Text style={[text(role, "semibold"), styles.lead]}>
        {ASK_NAME_PARTS[0]}
      </Text>
      {" "}
      <Text style={[text(role, "light"), styles.tail]}>
        {ASK_NAME_PARTS[1]}
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  lead: { color: color.text },
  tail: { color: color.houseGold },
});
