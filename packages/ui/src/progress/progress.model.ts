/** What a share means. With none it is yours, in the color of words. */
type ProgressTone = "others" | "good" | "late" | "chapter" | "frapp";
type Share = {
  /** From 0 to 1. */
  share: number;
  tone?: ProgressTone;
};
export type ProgressBarProps = Share & {
  /** A second share after the first: a time's yes, then its if needed. */
  then?: Share;
};

/** What there is to fill. An empty share draws nothing, and leaves no gap. */
export const sharesOf = ({ then, ...first }: ProgressBarProps) =>
  [first, ...(then ? [then] : [])].filter(({ share }) => share > 0);

export type ProgressStepsProps = { done: number; total: number };
export const stepsOf = ({ done, total }: ProgressStepsProps) =>
  Array.from({ length: total }, (_, at) => (at < done ? "done" : undefined));

export type ProgressRingProps = Pick<Share, "share"> & {
  /** How far across it is, and how thick its line. */
  size: number;
  line: number;
  /** Over a picture, whose own colors lie behind it. */
  on?: "photo";
};

/** A whole circle, and the share of it drawn from the top, clockwise. */
export function ringOf({ share, size, line }: ProgressRingProps) {
  const middle = size / 2;
  const r = (size - line) / 2;
  const around = 2 * Math.PI * r;
  return {
    view: `0 0 ${size} ${size}`,
    circle: { cx: middle, cy: middle, r, strokeWidth: line, fill: "none" },
    drawn:
      share > 0
        ? ({
            strokeLinecap: "round",
            strokeDasharray: `${around} ${around}`,
            strokeDashoffset: around * (1 - Math.min(1, share)),
            transform: `rotate(-90 ${middle} ${middle})`,
          } as const)
        : null,
  };
}
