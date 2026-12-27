import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { scanCodeLook } from "./scan-code.look";
import { codeView, markPlace, type ScanCodeProps } from "./scan-code.model";

const ui = phoneLook(scanCodeLook);

/** A code to scan, with whose it is in the middle. */
export function ScanCode({ drawing, label, mark, size }: ScanCodeProps) {
  const place = markPlace(drawing);
  const spot = ui("mark");
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      {...ui("tile", { size })}
    >
      <Svg viewBox={codeView(drawing)} {...ui("squares")}>
        <Path d={drawing.path} {...ui("dark")} />
      </Svg>
      {mark && place ? (
        <View testID={spot.testID} style={[spot.style, place]}>
          {mark}
        </View>
      ) : null}
    </View>
  );
}
