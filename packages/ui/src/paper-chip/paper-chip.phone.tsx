import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { paperChipLook } from "./paper-chip.look";
import {
  CHECK,
  chipPicks,
  roleDot,
  type PaperChipProps,
} from "./paper-chip.model";

const ui = phoneLook(paperChipLook);

/** A pill on a colored card. What a press does is the caller's, around it. */
export function PaperChip(props: PaperChipProps) {
  const { size, state, color, fill, dotted } = chipPicks(props);
  const dot = ui("dot", { color });
  const word = ui("word", { state });
  return (
    <View {...ui("frame", { size, picked: fill })}>
      {props.picked ? (
        <Svg viewBox={CHECK.view} {...ui("check")}>
          <Path
            d={CHECK.line}
            fill="none"
            strokeWidth={CHECK.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...ui("tick")}
          />
        </Svg>
      ) : null}
      {dotted ? (
        <View {...dot} style={[dot.style, roleDot(props.roleColor)]} />
      ) : null}
      {props.lead}
      <Text
        {...word}
        numberOfLines={props.end ? 1 : undefined}
        style={[word.style, SHRINKS]}
      >
        {props.word}
      </Text>
      {props.end}
    </View>
  );
}

/** Words beside a dot wrap inside the pill, where a view's own never shrink. */
const SHRINKS = { flexShrink: 1 } as const;
