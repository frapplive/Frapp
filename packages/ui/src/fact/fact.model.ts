import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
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

/** A fact, and what its press does. */
export type FactRowProps = Pick<FactProps, "label"> & {
  /** `null` reads Add: one of your chapter's own fields you haven't filled in. */
  value?: string | null;
  /** A symbol after the value, and the word pointing at it or a tap shows. */
  mark?: { symbol: "lock" | "hidden"; word: string } | null;
  /** What pointing at the value or a tap on it adds: "3rd of 47". */
  word?: string | null;
  /** A press goes to a page of its own. */
  opens?: boolean;
  /** What a press is recorded as. */
  track?: string;
};

/** What the row says it holds: what is there, or that it can be added. */
export const factSaid = (value: string | null | undefined) =>
  value ?? OWN_PROFILE_WORDS.add;

/**
 * An address breaks before its "@" when it needs two lines: two of one
 * person's can differ only at the end.
 */
export function splitAtSign(value: string): [string, string] | null {
  const at = value.lastIndexOf("@");
  return at < 1 ? null : [value.slice(0, at), value.slice(at)];
}
