import type { ReactNode } from "react";
import type { TicketColour } from "@repo/theme/paper";
import type { GlyphProps } from "../glyph/glyph.model";
import type { RatingProps } from "../rating/rating.model";

/** One thing the chapter knows about them, after its symbol. */
type BallotFact = { key: string; symbol: ReactNode; words: string };

/** Which way it went, or that too few answered to say. */
type Went = "passed" | "failed" | "short";

export type BallotProps = {
  name: string;
  /** Their stage's. */
  color: TicketColour;
  /** What the chapter rates them, for a role that may see it. */
  rating?: Omit<RatingProps, "on"> | null;
  /** Whose they are, and their class: "Your prospect · Class of 2029". */
  by?: string | null;
  /** What members say, a `Note` each, for a role that reads them. */
  notes?: ReactNode;
  facts?: readonly BallotFact[];
  /** How many have voted, against how many must. */
  turnout?: {
    /** How much of the bar is filled, and where its mark is: 0 to 1. */
    fill: number;
    mark: number;
    /** "9 of 24 have voted". */
    line: string;
    /** "12 needed". */
    needed: string;
    /** Voting closed under the mark. */
    short?: boolean;
  } | null;
  /** What came of it, once voting is over. */
  outcome?: { word: string; went?: Went | null } | null;
  /** How the answers split, for whoever may see it. */
  split?: {
    yes: number;
    no: number;
    abstain: number;
    line: string;
    /** "67% to pass". */
    toPass?: string | null;
  } | null;
  /** The way to who voted, or to the count, which opens under it. */
  foot?: ReactNode;
  /** Read by a whole room, from a wall. */
  large?: boolean;
};

const MARK = {
  passed: { name: "check", tone: "good" },
  failed: { name: "cross", tone: "page" },
  short: { name: "dash", tone: "page" },
} as const satisfies Record<Went, GlyphProps>;

export const markOf = (went: Went | null | undefined): GlyphProps | null =>
  went ? MARK[went] : null;

/** The parts of the split that somebody answered, in the order they're drawn. */
export const splitParts = ({
  yes,
  no,
  abstain,
}: {
  yes: number;
  no: number;
  abstain: number;
}) =>
  (
    [
      ["yes", yes],
      ["no", no],
      ["abstain", abstain],
    ] as const
  ).filter(([, count]) => count > 0);

export type BallotStepsProps = {
  /** The one shown, from 1, and how many there are. */
  at: number;
  of: number;
};

/** More than this and a part each is too thin to count. */
const MOST_STEPS = 12;

/** How far along each part of the bar is, 0 to 1: a part a person, or one. */
export const stepShares = ({ at, of }: BallotStepsProps): number[] =>
  of > MOST_STEPS
    ? [at / of]
    : Array.from({ length: of }, (_, step) => (step < at ? 1 : 0));
