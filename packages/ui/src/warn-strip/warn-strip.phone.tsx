import { Text, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { warnStripLook } from "./warn-strip.look";
import type { WarnStripProps } from "./warn-strip.model";

const ui = phoneLook(warnStripLook);

/** A strip on top of a page that says what waits, with what answers it. */
export function WarnStrip({ symbol, lead, action }: WarnStripProps) {
  const mark = ui("symbol");
  return (
    <View {...ui("frame")}>
      <View {...ui("says")}>
        <View {...mark}>
          <Symbol name={symbol} tint={colorsOf(mark).color} />
        </View>
        <Text {...ui("lead")}>{lead}</Text>
      </View>
      {action}
    </View>
  );
}
