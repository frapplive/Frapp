import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { color } from "@repo/theme/phone";
import { useId } from "react";
import { View } from "react-native";
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { crestLook } from "./crest.look";
import { CREST_LIGHT, type CrestProps } from "./crest.model";

const ui = phoneLook(crestLook);

/** Frapp's crest. It says nothing by itself: the words beside it do. */
export function Crest({ size, light }: CrestProps) {
  const id = useId();
  const { strength, gone } = CREST_LIGHT[size === "large" ? "large" : "line"];
  const around = typeof light === "function" ? light : asDrawn;
  return (
    <View
      {...ui("frame", { size })}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {light ? (
        <View {...ui("light", { size })} pointerEvents="none">
          {around(
            <Svg {...ui("fade")}>
              <Defs>
                <RadialGradient id={id}>
                  <Stop
                    offset="0"
                    stopColor={color.houseGold}
                    stopOpacity={strength}
                  />
                  <Stop
                    offset={String(gone)}
                    stopColor={color.houseGold}
                    stopOpacity={0}
                  />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${id})`} />
            </Svg>,
          )}
        </View>
      ) : null}
      <Svg viewBox={FRAPP_CREST_VIEW_BOX} {...ui("mark", { size })}>
        <Path d={FRAPP_CREST_PATH} fillRule="evenodd" {...ui("shape")} />
      </Svg>
    </View>
  );
}
