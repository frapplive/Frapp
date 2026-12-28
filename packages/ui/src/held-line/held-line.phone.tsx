import { StyleSheet, Text, View } from "react-native";
import { color, composerAnatomy } from "@repo/theme/phone";
import { phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { heldLineLook } from "./held-line.look";
import { heldLineDrawn, type HeldLineProps } from "./held-line.model";

export type { HeldLineProps };

const ui = phoneLook(heldLineLook);

/** What stands in the message box where nothing can be written, and why. */
export function HeldLine(props: HeldLineProps) {
  const { why, symbol, words, left, label } = heldLineDrawn(props);
  const row = ui("row", { why });
  const said = ui("words", { why });
  const time = ui("left");
  return (
    <View
      {...row}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[row.style, styles.row]}
    >
      <Symbol name={symbol} size="small" tint={color.textMuted} />
      <Text {...said} style={[said.style, styles.words]}>
        {words}
      </Text>
      {left ? (
        <Text {...time} style={[time.style, styles.left]}>
          {left}
        </Text>
      ) : null}
    </View>
  );
}

// As tall as the field whose place it takes, and taller where a long reason
// wraps.
const styles = StyleSheet.create({
  row: { minHeight: composerAnatomy.control },
  words: { paddingVertical: composerAnatomy.fieldPad },
  left: { fontVariant: ["tabular-nums"] },
});
