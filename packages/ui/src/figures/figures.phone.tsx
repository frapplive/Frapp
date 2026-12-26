import { Fragment } from "react";
import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { figuresLook } from "./figures.look";
import type { FiguresProps } from "./figures.model";

const ui = phoneLook(figuresLook);

/** A few numbers side by side. What a press does is the caller's. */
export function Figures({ figures, around }: FiguresProps) {
  return (
    <View {...ui("frame")}>
      {figures.map((each, at) => (
        <Fragment key={each.key}>
          {around(
            each,
            <View {...ui("cell", { place: at > 0 ? "next" : undefined })}>
              <Text {...ui("figure")} numberOfLines={1} adjustsFontSizeToFit>
                {each.figure}
              </Text>
              <Text {...ui("label")} numberOfLines={2}>
                {each.label}
              </Text>
            </View>,
          )}
        </Fragment>
      ))}
    </View>
  );
}
