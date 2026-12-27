import { color, motion, radius, space } from "@repo/theme/phone";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import type { Box } from "../popover/popover.model";

/**
 * What is around a thing held down goes dark, so the thing is what is left to
 * see beside its menu (#9165), as iMessage's and WhatsApp's do. The thing is
 * the one on the page, not a copy: the dark has a hole where it is.
 */
export function Held({ thing }: { thing: Box }) {
  const frame = useWindowDimensions();
  // The dark is the hole's own border, wide enough to reach every edge, so
  // the hole has a thing's rounded corners.
  const reach = Math.max(frame.width, frame.height);
  // A row that runs the screen's width stands in from its sides, so it reads
  // as one thing.
  const left = Math.max(thing.x, IN_FROM_SIDES);
  const right = Math.min(thing.x + thing.width, frame.width - IN_FROM_SIDES);
  const width = Math.max(0, right - left);
  return (
    <Animated.View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      entering={FadeIn.duration(motion.standard.duration)}
      exiting={FadeOut.duration(motion.standard.duration)}
      testID="held"
    >
      <View
        style={[
          styles.dark,
          {
            left: left - reach,
            top: thing.y - reach,
            width: width + reach + reach,
            height: thing.height + reach + reach,
            borderWidth: reach,
            borderRadius: reach + radius.group,
          },
        ]}
      />
      <View
        style={[
          styles.edge,
          {
            left,
            top: thing.y,
            width,
            height: thing.height,
          },
        ]}
      />
    </Animated.View>
  );
}

const IN_FROM_SIDES = space[1.5];

const styles = StyleSheet.create({
  dark: { position: "absolute", borderColor: color.scrim },
  edge: {
    position: "absolute",
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
  },
});
