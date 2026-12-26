type LabelInk = "good" | "bad" | "plain";

/** What something is, in a word. Its ink never says it alone. */
export type LabelWord = { word: string; ink: LabelInk };

export type LabelProps = LabelWord & {
  /** Printed on dark paper, not on a sheet: a ticket's color, or a task's card. */
  on?: "ticket" | "card";
};

export const labelPicks = ({ ink, on }: LabelProps) =>
  on ? { [on]: ink } : { ink };

export type LabelsProps = Pick<LabelProps, "on"> & {
  labels: readonly LabelWord[];
};
