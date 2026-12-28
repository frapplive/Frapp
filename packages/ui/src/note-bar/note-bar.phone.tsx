import { size } from "@repo/theme/phone";
import { StyleSheet, Text, View } from "react-native";
import { IconButton } from "../icon-button/icon-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { LineAction } from "../message-line/message-line.phone";
import { BAR_EDGE } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";
import { noteBarLook } from "./note-bar.look";
import type { NoteBarProps } from "./note-bar.model";

export type { NoteBarLine } from "./note-bar.model";

const ui = phoneLook(noteBarLook);

/**
 * What a screen has to say over its message box, and the press for each. It
 * takes the whole width of the bar it stands in.
 */
export function NoteBar({ label, lines, dismiss }: NoteBarProps) {
  const frame = ui("frame");
  return (
    <View
      {...frame}
      accessibilityLabel={label}
      style={[frame.style, styles.inBar]}
    >
      <View {...ui("lines")}>
        {lines.map(({ symbol, says, action }, index) => {
          const line = ui("line", { line: index ? "next" : undefined });
          return (
            <View key={says} {...line}>
              <Symbol name={symbol} size="small" tint={colorsOf(line).color} />
              <Text {...ui("says")}>{says}</Text>
              <LineAction {...action} />
            </View>
          );
        })}
      </View>
      <IconButton
        size="small"
        symbol="close"
        label={dismiss.label}
        onPress={dismiss.onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  inBar: { paddingLeft: BAR_EDGE + size.controlInset },
});
