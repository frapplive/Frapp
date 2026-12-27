type LabelInk = "good" | "bad" | "plain";

/** What something is, in a word. Its ink never says it alone. */
export type LabelWord = { word: string; ink: LabelInk };

export type LabelProps = LabelWord & {
  /** Printed on a task's charcoal, not on a ticket's color. */
  on?: "card";
};

export const labelPicks = ({ ink, on }: LabelProps) =>
  on ? { card: ink } : { ink };

export type LabelsProps = Pick<LabelProps, "on"> & {
  labels: readonly LabelWord[];
};
