import { LOCKED_WORDS } from "@repo/validation";
import type { ReactNode } from "react";

/**
 * Facts and things you change look different (Paul, 2026-12-14). What the
 * viewer can't change is drawn as a fact, and its lock's word says why. Never
 * a greyed field, a greyed switch or a "Your role can't…" sentence under the
 * form: `disabled` stays for a moment a control can't be used (offline, a save
 * out).
 */

export type LockedValueProps = {
  /** The value in words: "On", "30 days", "Founders". */
  children: ReactNode;
  why?: string | null;
  /**
   * `muted` in a row's trailing place; `body` in a field's place, where it
   * reads as the field's value.
   */
  tone?: "muted" | "body";
};

export type ViewOnlyProps = { why?: string | null };

/** The mark's words, its reason, and what a screen reader hears. */
export const viewOnlySays = ({ why }: ViewOnlyProps) => {
  const reason = why || LOCKED_WORDS.why;
  return {
    words: LOCKED_WORDS.viewOnly,
    reason,
    name: `${LOCKED_WORDS.viewOnly}. ${reason}`,
  };
};
