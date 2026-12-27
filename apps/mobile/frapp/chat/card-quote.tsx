import { StyleSheet, Text, View } from "react-native";
import { color, space, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";

/**
 * A member's own words on a card, behind a rule so they read as quoted: why
 * points changed, what hours were for, the question Frapp was asked.
 */
export function CardQuote({ text: words }: { text: string }) {
  return (
    <View style={styles.quote}>
      <Text style={styles.words}>{emojiText(words, "meta")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  quote: {
    marginTop: space[1.5],
    borderLeftWidth: space[0.5],
    borderLeftColor: color.lineStrong,
    paddingLeft: space[2.5],
  },
  words: { ...text("meta"), color: color.textMuted },
});
