import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { color, radius, size, space, text } from "@repo/theme/phone";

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
 *
 * `mark` is a point it has to reach (a vote's quorum): a tick across the bar
 * with its words over it.
 */
export function ProgressBar({
  share,
  size: step = "thin",
  fill = color.text,
  then,
  mark,
  testID,
}: {
  /** From 0 to 1. */
  share: number;
  /** `thin` in a row; `thick` where a screen is about it. */
  size?: "thin" | "thick";
  fill?: string;
  then?: { share: number; fill: string };
  mark?: { share: number; label: string };
  testID?: string;
}) {
  const bar = (
    <View style={[styles.bar, step === "thick" && styles.barThick]}>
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
  if (!mark) return bar;
  const left = along(mark.share);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.markWords, { left }]}>
        <Text style={styles.markLabel} numberOfLines={1}>
          {mark.label}
        </Text>
      </View>
      <View style={styles.marked}>
        {bar}
        <View testID="progress-mark" style={[styles.mark, { left }]} />
      </View>
    </View>
  );
}

/** The room a mark's words are centred in, half to each side of it. */
const MARK_WORDS = size.progressFigure;
const HALF_MARK_WORDS = MARK_WORDS / 2;
const HALF_TICK = space[0.5] / 2;

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    height: space[1],
    overflow: "hidden",
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  barThick: { height: space[2] },
  barFill: { height: "100%", borderRadius: radius.bar },
  barNext: { marginLeft: StyleSheet.hairlineWidth },
  // In flow, so it grows with the phone's text size and pushes the bar down.
  markWords: {
    width: MARK_WORDS,
    marginLeft: -HALF_MARK_WORDS,
    alignItems: "center",
  },
  markLabel: { ...text("meta"), color: color.textMuted },
  // The tick stands past the bar at both edges.
  marked: { paddingVertical: space[1.5] },
  mark: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: space[0.5],
    marginLeft: -HALF_TICK,
    borderRadius: radius.full,
    backgroundColor: color.text,
  },
  parts: { flexDirection: "row", gap: space[1] },
  part: {
    flex: 1,
    height: size.stepDashHeight,
    borderRadius: radius.full,
    backgroundColor: color.lineStrong,
  },
  partDone: { backgroundColor: color.ok },
});
