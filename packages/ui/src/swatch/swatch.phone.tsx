import { View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { swatchLook } from "./swatch.look";
import { swatchPicks, type SwatchProps } from "./swatch.model";

const ui = phoneLook(swatchLook);

/** One color to pick. Its press names it. */
export function Swatch(props: SwatchProps) {
  const { hex, as } = props;
  const picks = swatchPicks(props, true);
  const frame = ui("frame", picks.frame);
  const paint = ui("paint", picks.paint);
  const check = picks.check ? ui("check", picks.check) : null;
  const color = { backgroundColor: hex };
  if (as === "whole")
    return <View testID={frame.testID} style={[frame.style, color]} />;
  return (
    <View {...frame}>
      <View testID={paint.testID} style={[paint.style, color]}>
        {check ? (
          <View {...check}>
            <Symbol name="check" size="small" tint={colorsOf(check).color} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
