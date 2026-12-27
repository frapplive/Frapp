/**
 * A whole number typed in place (#7573): a small right-aligned box at the end
 * of its row, with its unit after it ("days", "points"), instead of a
 * full-width field stacked under a label.
 *
 * Leaving it, or the key that says done, is the caller's commit. Inside a
 * `Field` it takes the field's label and error; in a row, `label` names it,
 * with its unit.
 */
export type NumberFieldProps = {
  /** What the box shows: digits, or "" for none. */
  value: string;
  /** Called with digits only, never past `max`'s length. */
  onChange: (next: string) => void;
  /** What it is, for a screen reader, outside a `Field`. */
  label?: string;
  /** The unit after the box: "days". */
  unit?: string;
  max?: number;
  /**
   * For a number that isn't whole (hours to owe, "1.5"): what the box keeps
   * of what was typed, in place of digits up to `max`'s length.
   */
  typed?: (text: string) => string;
  /** What a blank box means: "No limit". */
  placeholder?: string;
  disabled?: boolean;
  /** Wrong, where no `Field` around it says so. */
  invalid?: boolean;
  /** Leaving the box, or saying done. */
  onCommit?: () => void;
};

type Takes = Pick<NumberFieldProps, "max" | "typed">;

/** The most it takes. What `typed` keeps can be longer than its `max`: "1.25" of 500. */
export const longestOf = ({ max, typed }: Takes) =>
  max === undefined || typed ? undefined : String(max).length;

/** What the box holds after `next` was typed in it; null leaves it as it was. */
export function kept(next: string, takes: Takes): string | null {
  if (takes.typed) return takes.typed(next);
  const longest = longestOf(takes);
  if (!/^\d*$/.test(next)) return null;
  return longest !== undefined && next.length > longest ? null : next;
}

/**
 * Its name in a row. The unit beside it is hidden from a screen reader, so
 * the name carries it: "Needs follow-up after (days)".
 */
export const nameWith = ({ label, unit }: NumberFieldProps) =>
  label && unit ? `${label} (${unit})` : label;
