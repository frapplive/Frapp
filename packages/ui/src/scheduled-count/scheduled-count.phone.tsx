import { Pressable, StyleSheet, Text, View } from "react-native";
import { size } from "@repo/theme/phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { RowArrow } from "../row/row.phone";
import { BAR_EDGE } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";
import { scheduledCountLook } from "./scheduled-count.look";
import {
  scheduledCountSaid,
  type ScheduledCountProps,
} from "./scheduled-count.model";

export { scheduledMenu, scheduledRow } from "./scheduled-count.model";

const ui = phoneLook(scheduledCountLook);

/** What is scheduled here, across the bar over the words being written. */
export function ScheduledCount({ onOpen, ...count }: ScheduledCountProps) {
  const { words, spoken, symbol } = scheduledCountSaid(count);
  const mark = ui("mark", { mark: count.failed > 0 ? "bad" : undefined });
  const at = (pressed: boolean) =>
    ui("row", { by: "touch", press: pressed ? "down" : undefined });
  return (
    <Pressable
      {...pressTag("Scheduled messages")}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={onOpen}
      style={({ pressed }) => [at(pressed).style, styles.across]}
    >
      <View {...mark}>
        <Symbol name={symbol} size="small" tint={colorsOf(mark).color} />
      </View>
      <Text {...ui("words", { by: "touch" })} numberOfLines={1}>
        {words}
      </Text>
      <RowArrow />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  across: { paddingHorizontal: BAR_EDGE + size.controlInset },
});
