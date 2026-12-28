import type { ReactNode } from "react";

export type Figure = {
  key: string;
  /** "60", "2.5". */
  figure: string;
  /** "Points", "Service hours". */
  label: string;
};

export type FiguresProps = {
  figures: readonly Figure[];
  /** Wraps a number in what a press on it does. It fills its share of the row. */
  around: (figure: Figure, drawn: ReactNode) => ReactNode;
};

/** How many numbers a member usually has, while theirs load. */
export const USUAL = [0, 1, 2] as const;
export const cellPicks = (at: number) =>
  ({ place: at > 0 ? "next" : undefined }) as const;
