import { Pressable, Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { addingLook } from "./adding.look";
import type { AddingProps, AddMoreProps } from "./adding.model";

const ui = phoneLook(addingLook);

/** What adds one more to a list. The press around it is the caller's. */
export function Adding({ words }: AddingProps) {
  return (
    <View {...ui("frame")}>
      <Glyph name="plus" tone="page" />
      <Text {...ui("words")}>{words}</Text>
    </View>
  );
}

/** What adds one more to a list being written, under it: "+ Add a decision". */
export function AddMore({ track, words, onPress }: AddMoreProps) {
  const at = (pressed: boolean) =>
    ui("press", { press: pressed ? "down" : undefined });
  return (
    <Pressable
      {...pressTag(track)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={words}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Adding words={words} />
    </Pressable>
  );
}
