import { View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { doneMarkLook } from "./done-mark.look";
import type { DoneMarkProps } from "./done-mark.model";

const ui = phoneLook(doneMarkLook);

/** Whether one step of a list is done. Its row says the same in words. */
export function DoneMark({ done }: DoneMarkProps) {
  const frame = ui("frame", { state: done ? "done" : undefined });
  return (
    <View {...frame}>
      {done ? (
        <Symbol name="check" size="small" tint={colorsOf(frame).color} />
      ) : null}
    </View>
  );
}
