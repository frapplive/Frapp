import { color, size } from "@repo/theme/phone";
import { Pressable, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { newPillLook } from "./new-pill.look";
import { newPillDrawn, type NewPillProps } from "./new-pill.model";

const ui = phoneLook(newPillLook);
const REACH = touchReach(size.controlSmall);
const at = (pressed: boolean) =>
  ui("press", { press: pressed ? "fill" : undefined });

/** How many new messages there are and where, and Mark as read. */
export function NewPill({
  onJump,
  onMarkRead,
  ...props
}: NewPillProps & { onJump: () => void; onMarkRead: () => void }) {
  const { jump, read } = newPillDrawn(props);
  return (
    <View {...ui("frame")}>
      <Pressable
        {...pressTag(jump.track)}
        testID={at(false).testID}
        accessibilityRole="button"
        accessibilityLabel={jump.says}
        hitSlop={REACH}
        onPress={onJump}
        style={({ pressed }) => at(pressed).style}
      >
        <Text {...ui("words")}>{jump.words}</Text>
        <Symbol name={jump.symbol} size="small" tint={color.text} />
      </Pressable>
      <View {...ui("rule")} />
      <Pressable
        {...pressTag(read.words)}
        testID={at(false).testID}
        accessibilityRole="button"
        accessibilityLabel={read.words}
        hitSlop={REACH}
        onPress={onMarkRead}
        style={({ pressed }) => at(pressed).style}
      >
        <Text {...ui("words", { is: "quiet" })}>{read.words}</Text>
      </Pressable>
    </View>
  );
}
