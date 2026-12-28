/**
 * Lines being written as they read (`Points`): the minutes' In short and
 * Announcements. Return starts a new line under the caret's, and there is no
 * break inside one. Backspace at a line's start joins it to the one above. A
 * pasted block becomes a line each.
 */
export type BulletBoxProps = {
  /** The section's text, one point a line. */
  value: string;
  onChange: (value: string) => void;
  /** What the lines are, for a screen reader: "In short". */
  label: string;
  /** What the first line says while it is empty. */
  placeholder?: string;
  /** Just opened, to be typed in at once. */
  autoFocus?: boolean;
};

/** What each of its fields is given, whichever side draws it. */
export const bulletField = (
  { label, placeholder = "", autoFocus = false }: BulletBoxProps,
  index: number,
  lines: readonly string[],
) => ({
  label,
  placeholder: lines.length === 1 ? placeholder : "",
  autoFocus: autoFocus && index === 0,
  value: lines[index]!,
});

export const ADD_LINE_TRACK = "bullet-box: add a line";
