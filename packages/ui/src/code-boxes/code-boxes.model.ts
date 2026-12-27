import { space } from "@repo/theme/tokens";

/**
 * An emailed code as one box per digit, across the whole width (Paul,
 * 2026-12-23: "Email code should take full width not be left justified"). One
 * field holds the code over the boxes, so the suggestion from Mail, a paste or
 * typing all fill it the same way, and a press on any box puts the caret back
 * in it.
 *
 * The field keeps the keyboard while a code is checked and after a wrong one:
 * it is never disabled, which on a phone puts the keyboard away. What is typed
 * while it is checked is left out.
 */
export type CodeBoxesProps = {
  value: string;
  onChange: (value: string) => void;
  length: number;
  /** What the code is, for a screen reader: "6-digit code". */
  label: string;
  /** The whole code is in, and on its way to being checked. */
  checking?: boolean;
  /** How many codes were wrong. Each one more shakes the boxes. */
  wrong?: number;
  invalid?: boolean;
  autoFocus?: boolean;
  /** Called with the code once the last box is filled. */
  onComplete?: (code: string) => void;
};

/** How far the boxes go each way when a code is wrong. */
export const SHAKE = [-space[2], space[1.5], -space[1], space[0.5], 0];

/**
 * What the edge of one box says. A box with a digit in it is edged in gold
 * over the house, and all of them are while the code is checked.
 */
export function edgeOf(
  at: number,
  {
    value,
    length,
    checking = false,
    invalid = false,
    focused,
    onHouse,
  }: Pick<CodeBoxesProps, "value" | "length" | "checking" | "invalid"> & {
    focused: boolean;
    onHouse: boolean;
  },
) {
  // After a wrong code too: it is where the next one is typed.
  const next = Math.min(value.length, length - 1);
  if (focused && !checking && at === next)
    return onHouse ? "nextOnHouse" : "next";
  if (invalid) return onHouse ? "wrongOnHouse" : "wrong";
  return onHouse && (checking || at < value.length) ? "in" : undefined;
}
