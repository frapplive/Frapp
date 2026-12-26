import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { nowLook } from "./now.look";
import type { NowProps } from "./now.model";

const ui = phoneLook(nowLook);

/** What is happening to it right now. */
export function Now({ word }: NowProps) {
  return (
    <View {...ui("frame")} accessible accessibilityLabel={word}>
      <View {...ui("dot")} />
      <Text {...ui("word")}>{word}</Text>
    </View>
  );
}
