import { View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { tearLook } from "./tear.look";
import { TEAR, type TearProps } from "./tear.model";

const ui = phoneLook(tearLook);

/** The strip a ticket tears along. */
export function Tear({ stub, body, size }: TearProps) {
  return (
    <View {...ui("frame", { size })}>
      <Svg viewBox={TEAR.box} {...ui("bite", { size })}>
        <Path d={TEAR.stub} {...ui("stub", stub)} />
        <Path d={TEAR.body} {...ui("body", { cut: body })} />
      </Svg>
      <View {...ui("seam")}>
        <Svg {...ui("line")}>
          <Rect width="50%" height="100%" {...ui("stub", stub)} />
          <Rect
            x="50%"
            width="50%"
            height="100%"
            {...ui("body", { cut: body })}
          />
          <Line
            x1="50%"
            x2="50%"
            y2="100%"
            strokeWidth={2}
            strokeDasharray={TEAR.holes}
            {...ui("holes")}
          />
        </Svg>
      </View>
      <Svg viewBox={TEAR.box} {...ui("bite", { size })}>
        <Path d={TEAR.stubBottom} {...ui("stub", stub)} />
        <Path d={TEAR.bodyBottom} {...ui("body", { cut: body })} />
      </Svg>
    </View>
  );
}
