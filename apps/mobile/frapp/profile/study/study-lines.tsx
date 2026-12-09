import { StyleSheet, Text, View } from "react-native";
import { color, size, space, text } from "../../theme";

/**
 * The panel's notice (a session that ended, one picked back up) and failure
 * (a refused or failed Start or End) lines, under the control that was
 * pressed, so what is above them never moves when one arrives. In words, in
 * place: a toast would leave before a refusal could be read (rulebook § 5).
 * Nothing at all when there is neither, so an empty line takes no room.
 */
export function StudyLines({
  notice,
  failure,
  inset = false,
}: {
  notice: string | null;
  failure: string | null;
  /** Standing on its own in the panel, so it takes the screen's inset. */
  inset?: boolean;
}) {
  if (!notice && !failure) return null;
  return (
    <View
      style={[styles.lines, inset && styles.inset]}
      accessibilityLiveRegion="polite"
    >
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {failure ? (
        <Text style={styles.failure} accessibilityRole="alert">
          {failure}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lines: { gap: space[1] },
  inset: { paddingHorizontal: size.screenInset },
  notice: { ...text("meta"), color: color.textMuted },
  failure: { ...text("meta"), color: color.bad },
});
