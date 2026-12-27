import { StyleSheet, Text, View } from "react-native";
import { color, opacity, space, text } from "@repo/theme/phone";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Who will see photos from a locked channel, said before they are added:
 * Add photos, and chat's New album. Web's
 * `apps/web/frapp/photos/audience-line.tsx`.
 */
export function AudienceLine({
  unsaid = false,
  children,
}: {
  /** Its room alone, for a line the next pick will bring. */
  unsaid?: boolean;
  children: string;
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityElementsHidden={unsaid}
      importantForAccessibility={unsaid ? "no-hide-descendants" : "auto"}
      style={[styles.line, unsaid && styles.unsaid]}
    >
      <Symbol name="lock" size="small" tint={color.textMuted} />
      <Text style={styles.words}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  unsaid: { opacity: opacity.hidden },
  words: { ...text("label"), color: color.textMuted, flexShrink: 1 },
});
