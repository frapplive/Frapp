import type { ReactNode } from "react";
import type { GlyphProps } from "../glyph/glyph.model";
import type { Around, Slot } from "../look/slot";

/**
 * How it went: voted through, voted down, settled with nobody counting (so
 * which way isn't known), or left for another day.
 */
type Outcome = "passed" | "failed" | "decided" | "tabled";

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type DecisionProps<At> = {
  outcome: Outcome;
  title: Slot<At>;
  /** The whole of it, under its headline. */
  text?: Slot<At> | null;
  /** Its count: "Passed 17 to 1", and what share of the votes were for it. */
  vote?: { words: string; share: number | null } | null;
  /** The press that takes it out, around its cross. */
  remove?: Around;
  /** What is set on it while it is being written: its vote. */
  children?: ReactNode;
};

const MARK = {
  passed: { name: "check", tone: "good" },
  failed: { name: "cross", tone: "page" },
  decided: { name: "check", tone: "page" },
  tabled: { name: "dash", tone: "page" },
} as const satisfies Record<Outcome, GlyphProps>;

/** What decides how it is drawn, worked out once for both drawings. */
export const decisionRead = ({
  outcome,
}: Pick<DecisionProps<unknown>, "outcome">) => ({
  picks: { outcome: outcome === "passed" ? ("passed" as const) : undefined },
  mark: MARK[outcome],
});
