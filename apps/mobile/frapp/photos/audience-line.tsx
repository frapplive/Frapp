import { StyleSheet, Text, View } from "react-native";
import { color, space, text } from "@repo/theme/phone";
import { Symbol } from "../ui/symbol";

/**
 * Who will see photos from a locked channel, said before they are added:
 * Add photos, and chat's New album. Web's
 * `apps/web/frapp/photos/audience-line.tsx`.
 */
export function AudienceLine({ children }: { children: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.line}>
      <Symbol name="lock" size="small" tint={color.textMuted} />
      <Text style={styles.words}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  words: { ...text("label"), color: color.textMuted, flexShrink: 1 },
});
