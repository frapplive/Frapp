import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { color, radius, size, space, text } from "@repo/theme/phone";
import type { PhoneControlSize } from "@repo/ui/control-size";
import { pressTag } from "@repo/ui/phone/press-name";
import { touchReach } from "@repo/ui/phone/touch";

type SegmentTone = "plain" | "ok" | "warn";
/** The track is a button's height: `large` (44), or `small` (32) in a row. */
export type SegmentSize = PhoneControlSize;

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** How many are in it: "Actives 47". */
  count?: number;
  /** What holding this answer means. */
  tone?: SegmentTone;
  disabled?: boolean;
};

/** What the track's padding takes from its height, top and bottom. */
const TRACK_PAD = space[0.5];
const segmentHeight = (track: number) => track - 2 * TRACK_PAD;
/**
 * A segment fills what the track leaves (40 of 44, 28 of 32); a touch
 * answers across 44, up and down only, so it never takes its neighbour's.
 */
const SEGMENT_REACH = {
  large: touchReach(segmentHeight(size.controlLarge)),
  small: touchReach(segmentHeight(size.controlSmall)),
} as const satisfies Record<SegmentSize, unknown>;

const HELD_INK: Record<SegmentTone, string> = {
  plain: color.text,
  ok: color.ok,
  warn: color.warn,
};

/**
 * Two to four short answers that stay visible in a form or on a row (Proof:
 * None, Photo, Link; attendance: Here, Late, Excused): the boards' segment
 * (`.seg`), a rounded track with the answer held a step lighter
 * (`fillThumb`). Never a page's views, which are the word under its name
 * (`ViewWord`), and never the chapter's color (Paul, 2026-12-01, #6445).
 */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
  track,
  size: step = "large",
  clearable = false,
}: {
  options: readonly SegmentOption<T>[];
  /** `null` while nothing is answered: no segment is held. */
  value: T | null;
  onChange: (value: T) => void;
  /** What is being answered, for a screen reader: "Proof". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  size?: SegmentSize;
  /**
   * A press on the held answer is passed on as well, for an answer a second
   * tap takes back (attendance's Here, Late, Excused). Web's `Choice`
   * always passes it on.
   */
  clearable?: boolean;
}) {
  const pad = [styles.pad, step === "small" && styles.padSmall];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.track, step === "small" && styles.trackSmall]}
    >
      {options.map((option) => {
        const held = option.value === value;
        const tone = option.tone ?? "plain";
        const ink = option.disabled
          ? color.textOff
          : held
            ? HELD_INK[tone]
            : color.textMuted;
        return (
          <Pressable
            key={option.value}
            // The group's name and the option's value, both written in code.
            {...pressTag(`${track ?? label}: ${option.value}`)}
            accessibilityRole="radio"
            accessibilityLabel={
              option.count === undefined
                ? option.label
                : `${option.label}, ${option.count}`
            }
            accessibilityState={{ checked: held, disabled: option.disabled }}
            disabled={option.disabled}
            hitSlop={SEGMENT_REACH[step]}
            onPress={() => {
              if (held && !clearable) return;
              selectionHaptic();
              onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.segment,
              held && styles.held,
              held && tone === "ok" && styles.heldOk,
              held && tone === "warn" && styles.heldWarn,
              pressed && !held && styles.pressed,
            ]}
          >
            <View style={pad} />
            <Text
              numberOfLines={1}
              style={[
                step === "small" ? styles.labelSmall : styles.label,
                styles.words,
                { color: ink },
              ]}
            >
              {option.label}
            </Text>
            {option.count === undefined ? null : (
              <Text
                style={[
                  step === "small" ? styles.labelSmall : styles.label,
                  styles.count,
                  { color: ink },
                ]}
              >
                {option.count}
              </Text>
            )}
            <View style={pad} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The track is the control: its outer height is a button's or a field's
  // of the same size, so the three line up side by side (#6706), in the one
  // control fill with no outline (#8315). The segments fill what its padding
  // leaves.
  track: {
    flexDirection: "row",
    alignItems: "stretch",
    alignSelf: "flex-start",
    maxWidth: "100%",
    height: size.controlLarge,
    padding: TRACK_PAD,
    borderRadius: radius.button,
    backgroundColor: color.fillControl,
  },
  trackSmall: { height: size.controlSmall },
  segment: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 1,
    borderRadius: radius.button,
  },
  // The room beside the words, which gives way before they do where four
  // answers meet a small phone.
  pad: { width: space[3.5], minWidth: space[1.5], flexShrink: 1 },
  padSmall: { width: space[3] },
  words: { flexShrink: 0 },
  held: { backgroundColor: color.fillThumb },
  heldOk: { backgroundColor: color.okWash },
  heldWarn: { backgroundColor: color.warnWash },
  pressed: { backgroundColor: color.fillHover },
  label: { ...text("label", "semibold") },
  labelSmall: { ...text("meta", "semibold") },
  count: { marginLeft: space[1.5], fontVariant: ["tabular-nums"] },
});
