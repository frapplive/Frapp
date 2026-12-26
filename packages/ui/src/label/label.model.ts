type LabelInk = "good" | "bad" | "plain";

/** What something is, in a word. Its ink never says it alone. */
export type LabelWord = { word: string; ink: LabelInk };

export type LabelProps = LabelWord & {
  /** Printed on dark paper, not on a sheet. */
  night?: boolean;
};

export const labelPicks = ({ ink, night }: LabelProps) =>
  night ? { night: ink } : { ink };
