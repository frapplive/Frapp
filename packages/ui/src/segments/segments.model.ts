import type { ControlSize } from "../control-size/control-size";

/** What holding an answer means: nothing more, a yes, or a caution. */
export type SegmentTone = "plain" | "ok" | "warn";

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** How many are in it: "Actives 47". */
  count?: number;
  /** A count that asks for action, in the warning color: "Tasks 5". */
  countTone?: "warn";
  tone?: SegmentTone;
  disabled?: boolean;
};

/** What a group of segments is of. */
export type SegmentsSaid<T extends string> = {
  options: readonly SegmentOption<T>[];
  /** `null` while none is held: nothing answered, or a search over the views. */
  value: T | null;
  onChange: (value: T) => void;
  /** What is being picked, for a screen reader: "Proof", "Calendar views". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
};

export type ChoiceProps<T extends string> = SegmentsSaid<T> & {
  /**
   * A press on the held answer takes it back (attendance's Here, Late,
   * Excused).
   */
  clearable?: boolean;
};

/** The group's name and the option's value, both written in code. */
export const segmentTrack = (group: string, option: string) =>
  `${group}: ${option}`;

/** "Tasks, 5", never "Tasks5". */
export const segmentSays = ({
  label,
  count,
}: Pick<SegmentOption<string>, "label" | "count">) =>
  count === undefined ? label : `${label}, ${count}`;

type SegmentStep = Extract<ControlSize, "small" | "base" | "large">;

/** What a segment wears, worked out once for both drawings. */
export function segmentPicks(
  { tone = "plain", countTone, disabled }: SegmentOption<string>,
  { held, size }: { held: boolean; size: SegmentStep },
) {
  const step = size === "base" ? undefined : size;
  return {
    segment: {
      held: held ? tone : undefined,
      off: disabled ? "off" : undefined,
    },
    inside: { size: step },
    count: { size: step, waits: countTone === "warn" ? "waits" : undefined },
    /** What it wears while it is used. The one held is already picked. */
    live: held || disabled ? {} : ({ hover: "rest", press: "rest" } as const),
  } as const;
}

/** The track's own step. */
export const trackPicks = (size: SegmentStep) =>
  ({ size: size === "base" ? undefined : size }) as const;
