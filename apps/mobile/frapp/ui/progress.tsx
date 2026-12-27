import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { color, radius, size, space } from "@repo/theme/phone";

/**
 * How far along something is, as a ring: a faint track and the share done
 * drawn round it from the top, clockwise (a photo going up, the setup row).
 * Drawing only: what it sits in says the progress in words. Web's
 * `ui/progress.tsx` draws the same.
 */
export function ProgressRing({
  share,
  size: across,
  line,
  track,
  fill,
  testID,
}: {
  /** From 0 to 1; at 0 only the track is drawn. */
  share: number;
  size: number;
  line: number;
  track: string;
  fill: string;
  testID?: string;
}) {
  const middle = across / 2;
  const r = (across - line) / 2;
  const around = 2 * Math.PI * r;
  const ring = { cx: middle, cy: middle, r, strokeWidth: line, fill: "none" };
  return (
    <Svg
      width={across}
      height={across}
      viewBox={`0 0 ${across} ${across}`}
      testID={testID}
    >
      <Circle {...ring} stroke={track} />
      {share > 0 ? (
        <Circle
          {...ring}
          stroke={fill}
          strokeLinecap="round"
          strokeDasharray={`${around} ${around}`}
          strokeDashoffset={around * (1 - Math.min(1, share))}
          transform={`rotate(-90 ${middle} ${middle})`}
        />
      ) : null}
    </Svg>
  );
}

/** How many of a few things are done, as one bar in parts: a part for each. */
export function ProgressParts({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  return (
    <View style={styles.parts} testID="progress-parts">
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[styles.part, index < done && styles.partDone]}
        />
      ))}
    </View>
  );
}

const along = (share: number) =>
  `${Math.min(1, Math.max(0, share)) * 100}%` as const;

/**
 * How far along something is, as one bar. Drawing only: the figure beside it
 * says it in words, as web's does.
 *
 * `then` is a second share after the first, in its own colour, with a thin
 * gap between the two (a time's yes, then its if needed).
 */
export function ProgressBar({
  share,
  fill = color.text,
  then,
  testID,
}: {
  /** From 0 to 1. */
  share: number;
  fill?: string;
  then?: { share: number; fill: string };
  testID?: string;
}) {
  return (
    <View style={styles.bar}>
      <View
        testID={testID}
        style={[styles.barFill, { width: along(share), backgroundColor: fill }]}
      />
      {then && then.share > 0 ? (
        <View
          style={[
            styles.barFill,
            { width: along(then.share), backgroundColor: then.fill },
            share > 0 && styles.barNext,
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    height: space[1],
    overflow: "hidden",
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  barFill: { height: "100%", borderRadius: radius.bar },
  barNext: { marginLeft: StyleSheet.hairlineWidth },
  parts: { flexDirection: "row", gap: space[1] },
  part: {
    flex: 1,
    height: size.stepDashHeight,
    borderRadius: radius.full,
    backgroundColor: color.lineStrong,
  },
  partDone: { backgroundColor: color.ok },
});
