import { size, space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PhoneControlSize } from "../control-size/control-size";
import { selectionHaptic } from "../haptics/haptics.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { touchReach } from "../touch/touch.phone";
import { segmentsLook } from "./segments.look";
import {
  type ChoiceProps,
  segmentPicks,
  segmentSays,
  segmentTrack,
  trackPicks,
} from "./segments.model";

export type { SegmentOption } from "./segments.model";

const ui = phoneLook(segmentsLook);

/** The track is a button's height: `large` (44), or `small` (32) in a row. */
export type SegmentSize = PhoneControlSize;

/**
 * A segment fills what its track's padding leaves (40 of 44, 28 of 32); a touch
 * answers across 44, up and down only, so it never takes its neighbor's.
 */
const reachIn = (track: number) => touchReach(track - 2 * space[0.5]);
const SEGMENT_REACH = {
  large: reachIn(size.controlLarge),
  small: reachIn(size.controlSmall),
} as const satisfies Record<SegmentSize, unknown>;

/**
 * Two to four short answers that stay visible in a form or on a row (Proof:
 * None, Photo, Link; attendance: Here, Late, Excused). Never a page's views,
 * which are the word under its name (`ViewWord`).
 */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
  track,
  size: step = "large",
  clearable = false,
}: ChoiceProps<T> & { size?: SegmentSize }) {
  const holder = ui("track", trackPicks(step));
  return (
    <View
      {...holder}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[holder.style, styles.stands]}
    >
      {options.map((option) => {
        const held = option.value === value;
        const { segment, inside, count, live } = segmentPicks(option, {
          held,
          size: step,
        });
        const at = (pressed: boolean) =>
          ui("segment", {
            ...segment,
            press: pressed ? live.press : undefined,
          });
        const { color: ink } = colorsOf(at(false));
        const words = ui("words", inside);
        const many = ui("count", count);
        return (
          <Pressable
            key={option.value}
            {...pressTag(segmentTrack(track ?? label, option.value))}
            testID={at(false).testID}
            accessibilityRole="radio"
            accessibilityLabel={segmentSays(option)}
            accessibilityState={{ checked: held, disabled: option.disabled }}
            disabled={option.disabled}
            hitSlop={SEGMENT_REACH[step]}
            onPress={() => {
              if (held && !clearable) return;
              selectionHaptic();
              onChange(option.value);
            }}
            style={({ pressed }) => at(pressed).style}
          >
            <View {...ui("pad", inside)} />
            <Text
              {...words}
              numberOfLines={1}
              style={[{ color: ink }, words.style]}
            >
              {option.label}
            </Text>
            {option.count === undefined ? null : (
              <Text
                {...many}
                style={[{ color: ink }, many.style, styles.figure]}
              >
                {option.count}
              </Text>
            )}
            <View {...ui("pad", inside)} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // As wide as its answers in a column.
  stands: { alignSelf: "flex-start" },
  figure: { fontVariant: ["tabular-nums"] },
});
