import type { ReactNode } from "react";

export type FactProps = {
  /** "Graduating", "Phone". */
  label: string;
  /** Left out where a `control` stands in its place. */
  value?: string;
  /** `missing` is one still to fill in, `link` one a press opens elsewhere. */
  is?: "known" | "missing" | "link";
  /** `card` stands straight on a card, outside a box of facts. */
  place?: "box" | "card";
  /** After the value: a lock, a struck-through eye. */
  mark?: ReactNode;
  /** At the row's end: an arrow, or Copy. */
  end?: ReactNode;
  /** What changes it where it stands, in the value's place: a switch, a pick. */
  control?: ReactNode;
  /** Wraps the value in what pointing at it or pressing it does. */
  around?: (drawn: ReactNode) => ReactNode;
};

/**
 * An address breaks before its "@" when it needs two lines: two of one
 * person's can differ only at the end.
 */
export function splitAtSign(value: string): [string, string] | null {
  const at = value.lastIndexOf("@");
  return at < 1 ? null : [value.slice(0, at), value.slice(at)];
}
