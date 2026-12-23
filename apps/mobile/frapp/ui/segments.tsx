import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import { color, radius, size, space, text } from "../theme";
import type { ControlSize } from "./control-size";
import { pressTag } from "./press-name";
import { useOnRaised } from "./surface";
import { touchReach } from "./touch";

/**
 * The boards' segment (`.seg`), in its three jobs, named as web names them.
 * One drawing: a rounded track, the current segment on the held grey, or on
 * a lighter fill on a raised surface, where that grey is the track's. Never
 * the chapter's colour: a view is not a selection of a thing (Paul,
 * 2026-12-01, #6445).
 *
 * - `ViewSwitch`: a page's views (Schedule, Month, Tasks). It lives in the page's `Header` and nowhere else: a switcher
 *   sitting over a list stays banned.
 * - `Tabs`: sections inside one page, across the body.
 * - `Choice`: two to four short answers that stay visible in a form or on a
 *   row (Proof: None, Photo, Link; attendance: Here, Late, Excused).
 */
type SegmentTone = "plain" | "ok" | "warn";
/** A switch's track is a button's height: `large` (44), or `base` (36). */
export type SegmentSize = Extract<ControlSize, "base" | "large">;

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** How many are in it: "Actives 47". */
  count?: number;
  /** A count that asks for action, drawn in the warning colour: "Tasks 5". */
  countTone?: "warn";
  /** A `Choice` only: what holding this answer means. */
  tone?: SegmentTone;
  disabled?: boolean;
};

/** What the track's edge and padding take from its height, top and bottom. */
const TRACK_EDGE = 1;
const TRACK_PAD = space[0.5];
const segmentHeight = (track: number) => track - 2 * (TRACK_EDGE + TRACK_PAD);
/**
 * A segment fills what the track leaves (38 of 44, 30 of 36); a touch
 * answers across 44, up and down only, so it never takes its neighbour's.
 */
const SEGMENT_REACH = {
  large: touchReach(segmentHeight(size.controlLarge)),
  base: touchReach(segmentHeight(size.control)),
} as const satisfies Record<SegmentSize, unknown>;

const HELD_INK: Record<SegmentTone, string> = {
  plain: color.text,
  ok: color.ok,
  warn: color.warn,
};

function Segments<T extends string>({
  role,
  options,
  value,
  onChange,
  label,
  track,
  size: step,
  stretch,
  byWords = false,
  clearable = false,
}: {
  role: "tablist" | "radiogroup";
  options: readonly SegmentOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  size: SegmentSize;
  /** Share the width of what holds it, instead of sizing to its words. */
  stretch: boolean;
  /** Stretched, each segment starts from its words' width rather than an equal share. */
  byWords?: boolean;
  /** A press on the held answer reaches `onChange` too, which clears it. */
  clearable?: boolean;
}) {
  const heldFill = useOnRaised() ? styles.heldOnRaised : styles.held;
  return (
    <View
      accessibilityRole={role}
      accessibilityLabel={label}
      style={[
        styles.track,
        step === "base" && styles.trackBase,
        !stretch && styles.trackHug,
      ]}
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
            accessibilityRole={role === "tablist" ? "tab" : "radio"}
            accessibilityLabel={
              option.count === undefined
                ? option.label
                : `${option.label}, ${option.count}`
            }
            accessibilityState={
              role === "tablist"
                ? { selected: held, disabled: option.disabled }
                : { checked: held, disabled: option.disabled }
            }
            disabled={option.disabled}
            hitSlop={SEGMENT_REACH[step]}
            onPress={() => {
              if (held && !clearable) return;
              selectionHaptic();
              onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.segment,
              step === "base" && styles.segmentBase,
              stretch && styles.segmentStretch,
              stretch && byWords && styles.segmentByWords,
              held && heldFill,
              held && tone === "ok" && styles.heldOk,
              held && tone === "warn" && styles.heldWarn,
              pressed && !held && styles.pressed,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                step === "base" ? styles.labelBase : styles.label,
                { color: ink },
              ]}
            >
              {option.label}
            </Text>
            {option.count === undefined ? null : (
              <Text
                style={[
                  step === "base" ? styles.labelBase : styles.label,
                  styles.count,
                  {
                    color:
                      option.countTone === "warn" && !option.disabled
                        ? color.warn
                        : ink,
                  },
                ]}
              >
                {option.count}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A page's views, for the `Header`'s `views` slot. On the phone the switch
 * runs the width of the screen under the title, each view an equal share,
 * as the boards draw it (R9bPhones; R2Phones). A page with one view draws no
 * switch: pass one option, or none, and nothing is drawn.
 */
export function ViewSwitch<T extends string>({
  views,
  value,
  onChange,
  label,
  track,
  byWords = false,
}: {
  views: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the views are of, for a screen reader: "Calendar views". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /**
   * Each view's share starts from its words' width, the room left shared
   * out evenly, as iOS's segmented control does when its segments size to
   * their content: for five views whose names differ in length (the
   * Directory's "All" beside "New members"), which an equal share would cut
   * off at a phone's width.
   */
  byWords?: boolean;
}) {
  if (views.length < 2) return null;
  return (
    <Segments
      role="tablist"
      options={views}
      value={value}
      onChange={onChange}
      label={label}
      track={track}
      size="large"
      stretch
      byWords={byWords}
    />
  );
}

/** Two to four short answers that stay visible in a form or on a row. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
  track,
  size: step = "base",
  clearable = false,
}: {
  options: readonly SegmentOption<T>[];
  /** `null` while nothing is answered: no segment is held. */
  value: T | null;
  onChange: (value: T) => void;
  /** What is being answered, for a screen reader: "Proof". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  size?: SegmentSize;
  /**
   * A press on the held answer is passed on as well, for an answer a second
   * tap takes back (attendance's Here, Late, Excused). Web's `Choice`
   * always passes it on.
   */
  clearable?: boolean;
}) {
  return (
    <Segments
      role="radiogroup"
      options={options}
      value={value}
      onChange={onChange}
      label={label}
      track={track}
      size={step}
      stretch={false}
      clearable={clearable}
    />
  );
}

/**
 * Sections inside one page: a full-width segment across the body, and the
 * section it shows under it. Only the shown section is mounted.
 *
 * `fills`: the section takes the height that is left and scrolls by itself,
 * so the segment stays put over a long list (a sheet's).
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  track,
  fills = false,
}: {
  tabs: readonly (SegmentOption<T> & { content: ReactNode })[];
  value: T;
  onChange: (value: T) => void;
  /** What the sections are of, for a screen reader: "Maya Kim". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  fills?: boolean;
}) {
  const shown = tabs.find((tab) => tab.value === value);
  return (
    <View style={[styles.tabs, fills && styles.fills]}>
      <View style={styles.tabsTrack}>
        <Segments
          role="tablist"
          options={tabs}
          value={value}
          onChange={onChange}
          label={label}
          track={track}
          size="large"
          stretch
        />
      </View>
      {shown ? (
        <View style={fills && styles.fills}>{shown.content}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The track is the control: its outer height is a button's or a field's
  // of the same size, so the three line up side by side (#6706). The
  // segments fill what its edge and padding leave.
  track: {
    flexDirection: "row",
    alignItems: "stretch",
    height: size.controlLarge,
    padding: TRACK_PAD,
    borderRadius: radius.button,
    borderWidth: TRACK_EDGE,
    borderColor: color.line,
    backgroundColor: color.fillHover,
  },
  trackBase: { height: size.control },
  trackHug: { alignSelf: "flex-start" },
  segment: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[1.5],
    paddingHorizontal: space[3.5],
    borderRadius: radius.button,
  },
  segmentBase: { paddingHorizontal: space[3] },
  segmentStretch: { flex: 1, paddingHorizontal: space[1] },
  segmentByWords: { flexGrow: 1, flexShrink: 1, flexBasis: "auto" },
  held: { backgroundColor: color.held },
  heldOnRaised: { backgroundColor: color.fillActive },
  heldOk: { backgroundColor: color.okWash },
  heldWarn: { backgroundColor: color.warnWash },
  pressed: { backgroundColor: color.fillHover },
  label: { ...text("label", "semibold") },
  labelBase: { ...text("meta", "semibold") },
  count: { fontVariant: ["tabular-nums"] },
  tabs: { gap: space[4] },
  fills: { flex: 1 },
  tabsTrack: { paddingHorizontal: size.screenInset },
});
