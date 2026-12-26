import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { boxLook } from "./box.look";
import { DRAWN, type BoxProps } from "./box.model";

const ui = phoneLook(boxLook);

/** A box to tick. What a tick does is the caller's, whose press lies over it. */
export function TickBox({ state, size, on }: BoxProps) {
  return (
    <View {...ui("frame", { size })}>
      <Svg viewBox={DRAWN.view} width="100%" height="100%">
        <Path
          d={DRAWN.line}
          fill="none"
          strokeWidth={DRAWN.lineWidth}
          strokeLinecap="round"
          strokeDasharray={state === "free" ? DRAWN.dashes : undefined}
          {...ui("line", { on })}
        />
        {state === "done" ? (
          <Path
            d={DRAWN.tick}
            fill="none"
            strokeWidth={DRAWN.tickWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...ui("tick", { on })}
          />
        ) : null}
      </Svg>
    </View>
  );
}
