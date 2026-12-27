import type { ControlSize } from "../control-size/control-size";

/**
 * `Field` gives a control its label and its error. The label sits above it,
 * small and muted. Pass what is wrong once the person has left the field or
 * pressed the form's commit, never while they are still typing. There is no
 * helper sentence: a label that needs one is the wrong label.
 */
export type FieldProps = {
  label: string;
  /**
   * The page's title already asks for this one field ("What's your
   * email?"): the label isn't drawn, and a screen reader still hears it.
   */
  labelHidden?: boolean;
  /** What is wrong, in plain words, one line under the control. */
  error?: string | null;
  /**
   * What is wrong with it, said in the label's place: over the house, where a
   * line under the field would crowd the button or push it off the keyboard.
   * Null while nothing is.
   */
  wrong?: string | null;
};

/** `large` on a page, `base` in web's dialogs and popovers, `small` in a row. */
export type FieldSize = Exclude<ControlSize, "chip">;

/** The size as the look names it: a page's own is what it starts from. */
export const sizePick = (size: FieldSize) =>
  size === "large" ? undefined : size;

export type SearchFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** What it searches: "Search 47 actives". */
  placeholder?: string;
  /** Its name for a screen reader, when the placeholder isn't it. */
  label?: string;
  autoFocus?: boolean;
  disabled?: boolean;
};
