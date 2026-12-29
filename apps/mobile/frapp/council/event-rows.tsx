import { StyleSheet, Text, View } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";
import { ProgressBar } from "@repo/ui/phone/progress";

/** The screen's one figure, with its bar while there is something to fill. */
export function Headline({
  words,
  share = null,
  late,
}: {
  words: string;
  share?: number | null;
  /** Short of what was asked, with the event near. */
  late?: boolean;
}) {
  return (
    <View style={styles.headline}>
      <Text style={styles.figure}>{words}</Text>
      {share === null ? null : (
        <ProgressBar share={share} tone={late ? "late" : undefined} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headline: { gap: space[2], paddingHorizontal: size.screenInset },
  figure: {
    ...text("title"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
