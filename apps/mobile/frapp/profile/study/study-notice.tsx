import { StyleSheet, Text } from "react-native";
import { color, size, text } from "../../theme";

/**
 * The panel's notice (a session that ended, one picked back up), under the
 * control it is about, so what is above it never moves when one arrives.
 * Nothing at all without one, so an empty line takes no room. A refused or
 * failed Start or End is the panel's error toast.
 */
export function StudyNotice({
  notice,
  inset = false,
}: {
  notice: string | null;
  /** Standing on its own in the panel, so it takes the screen's inset. */
  inset?: boolean;
}) {
  if (!notice) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.notice, inset && styles.inset]}
    >
      {notice}
    </Text>
  );
}

const styles = StyleSheet.create({
  notice: { ...text("meta"), color: color.textMuted },
  inset: { paddingHorizontal: size.screenInset },
});
