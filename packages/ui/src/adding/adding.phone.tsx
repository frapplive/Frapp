import { Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { addingLook } from "./adding.look";
import type { AddingProps } from "./adding.model";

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
