import { DRIVE_STATE_MARK } from "@repo/hooks/google-drive-line";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { driveMarkLook } from "./drive-mark.look";
import {
  DRIVE_MARK_BOX,
  type DriveMarkProps,
  ofSymbol,
} from "./drive-mark.model";

const ui = phoneLook(driveMarkLook);
const { box, center, radius, gap, strokeWidth, paths } = DRIVE_STATE_MARK;
const SIDE = { width: ofSymbol(box), height: ofSymbol(box) };

/** The Drive symbol, with its state on the corner. Its press says it. */
export function DriveMark({ state }: DriveMarkProps) {
  const frame = ui("frame", { state });
  const mark = ui("mark");
  const at = { cx: center.x, cy: center.y };
  return (
    <View {...frame}>
      <Symbol name="drive" tint={colorsOf(frame).color} />
      <Svg
        viewBox={DRIVE_MARK_BOX}
        testID={mark.testID}
        style={[mark.style, SIDE]}
      >
        <Circle {...at} r={radius + gap} {...ui("gap")} />
        <Circle {...at} r={radius} {...ui("disc", { state })} />
        <Path
          d={paths[state]}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...ui("sign", { by: "touch" })}
        />
      </Svg>
    </View>
  );
}
