import type { ReactNode } from "react";

/**
 * A "To" line: its word, what is picked as chips, and the box to type the next
 * in, all inside one field that grows a line at a time (Mail's, and
 * Messages') up to three, then scrolls inside, with the line being typed kept
 * in view. A press anywhere in it is a press in its box; Backspace in an empty
 * box takes the last chip back.
 */
export type ToFieldProps = {
  /** Its word, drawn first in the line: "To". */
  label: string;
  /** What a screen reader calls the box: "Email addresses". */
  inputLabel: string;
  /** What is picked so far, each a `Chip` with an X. */
  chips: ReactNode;
  /** What is typed for the next one. */
  value: string;
  /** Backspace with nothing typed: takes the last chip back. */
  onBackspaceEmpty: () => void;
  /** Nobody can be added beside who is picked: their chip stands alone. */
  closed?: boolean;
};
