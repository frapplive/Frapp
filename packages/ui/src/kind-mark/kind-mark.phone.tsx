import { View } from "react-native";
import { phoneLook } from "../look/phone";
import { kindMarkLook } from "./kind-mark.look";
import type { KindMarkProps } from "./kind-mark.model";

const ui = phoneLook(kindMarkLook);

/** An event type, as the ticket its events are drawn on. */
export function KindTicket({ color }: KindMarkProps) {
  return (
    <View {...ui("ticket")} {...UNSAID}>
      <View {...ui("stub", { color })} />
      <View {...ui("rest", { color })}>
        <View {...ui("line", { of: "name" })} />
        <View {...ui("line", { of: "place" })} />
      </View>
    </View>
  );
}

/** A recruitment stage, in the color everyone in it wears. */
export function KindBar({ color }: KindMarkProps) {
  return <View {...ui("bar", { color })} {...UNSAID} />;
}

/** The row beside it says what it is in words. */
const UNSAID = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;
