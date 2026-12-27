import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { chapterLook } from "../look/phone";
import { wide } from "../look/share";
import { progressLook } from "./progress.look";
import {
  ringOf,
  sharesOf,
  stepsOf,
  type ProgressBarProps,
  type ProgressRingProps,
  type ProgressStepsProps,
} from "./progress.model";

const useLook = chapterLook(progressLook);

/** How far along something is. The figure beside it says it in words. */
export function ProgressBar(props: ProgressBarProps) {
  const ui = useLook();
  return (
    <View {...ui("bar")}>
      {sharesOf(props).map(({ share, tone }, at) => {
        const fill = ui("fill", { tone });
        return (
          <View
            key={at}
            {...fill}
            style={[fill.style, { width: wide(share) }]}
          />
        );
      })}
    </View>
  );
}

/** How many of a few things are done, as one bar with a part for each. */
export function ProgressSteps(props: ProgressStepsProps) {
  const ui = useLook();
  return (
    <View {...ui("steps")}>
      {stepsOf(props).map((step, at) => (
        <View key={at} {...ui("step", { step })} />
      ))}
    </View>
  );
}

/** How far along something is, as a ring filled from the top, clockwise. */
export function ProgressRing(props: ProgressRingProps) {
  const { size, tone, on } = props;
  const { view, circle, drawn } = ringOf(props);
  const ui = useLook();
  return (
    <Svg width={size} height={size} viewBox={view}>
      <Circle {...circle} {...ui("track", { on })} />
      {drawn ? (
        <Circle {...circle} {...drawn} {...ui("drawn", { tone })} />
      ) : null}
    </Svg>
  );
}
