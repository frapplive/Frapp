import type { ReactNode } from "react";

/** What is wrong with a row, or with a part that isn't one (a name). */
export type RowProblemProps = { error?: string | null };

/**
 * A row of a form: its name, with what it is set to at its end. With no name
 * what it holds is the row (a bio). What is wrong with it stands under it.
 */
export type FormRowProps = RowProblemProps & {
  title?: string;
  children: ReactNode;
};

/** A row typed where it stands: a press anywhere on it starts typing. */
export type TypeRowProps = RowProblemProps & {
  title: string;
  value: string;
  onChange: (value: string) => void;
  /** What it says while it is blank. */
  placeholder?: string;
  maxLength?: number;
  /** A number, one with a point in it, or a phone's: the keyboard that comes up. */
  kind?: "number" | "decimal" | "phone";
  /** The field the form was opened to change. */
  autoFocus?: boolean;
  /** Leaving it: a phone number is written out. */
  onBlur?: () => void;
};
