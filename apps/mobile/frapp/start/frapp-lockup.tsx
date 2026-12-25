import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { START_WORDS } from "@repo/validation";
import { accent, color, space, text } from "@repo/theme/phone";

/**
 * Frapp's crest and its name side by side, over the house on the first
 * screens. The crest is Frapp's gold, never a chapter's colour
 * (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup() {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={START_WORDS.brand}
      style={styles.lockup}
    >
      <Svg width={space[6]} height={space[7]} viewBox={FRAPP_CREST_VIEW_BOX}>
        <Path d={FRAPP_CREST_PATH} fill={accent.primary} fillRule="evenodd" />
      </Svg>
      <Text style={styles.name}>{START_WORDS.brand}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: { flexDirection: "row", alignItems: "center", gap: space[2] },
  name: { ...text("heading", "bold"), color: color.text },
});
