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
