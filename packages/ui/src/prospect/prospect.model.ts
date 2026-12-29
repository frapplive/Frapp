import type { ReactNode } from "react";
import type { TicketColour } from "@repo/theme/paper";
import type { Around } from "../look/slot";
import { plateCut } from "../plate/plate.model";
import type { RatingProps } from "../rating/rating.model";

/** Somebody the chapter is getting to know, in the color of their stage. */
type Who = {
  /** Theirs: a prospect has no photo. */
  initials: string;
  color: TicketColour;
};

export type ProspectFaceProps = Who & {
  /** One on a page's own table, beside smaller words. */
  small?: boolean;
};

export type ProspectCardProps = Who & {
  name: ReactNode;
  /** What to do, or how it is going: "Ask about Saturday". */
  line?: string | null;
  /** It has been too long, or its day has gone by. */
  late?: boolean;
  /** At its far end, beside its words. */
  end?: ReactNode;
  /** One on a board. */
  small?: boolean;
};

export const prospectCardPicks = ({ color, late, small }: ProspectCardProps) =>
  ({
    color,
    size: small ? "small" : undefined,
    line: late ? "late" : undefined,
  }) as const;

export type OpenedProspectProps = Pick<Who, "initials"> & {
  /** Their stage's. */
  color?: TicketColour;
  /** Where they have no stage: their own, the one of the letters in their face. */
  tint?: string;
  name: string;
  /** Whose they are, and their class: "Your prospect · Class of 2029". */
  by?: string | null;
  /** What the chapter rates them, for a role that may see it. */
  rating?: Omit<RatingProps, "on"> | null;
  /** How far they have come, `at` of `of` stages, and what they are called. */
  track?: {
    at: number;
    of: number;
    stage: string;
    next?: string | null;
    /** After the stage, where a press opens the others. */
    mark?: ReactNode;
    around?: Around;
  } | null;
  /** In the track's place, once they are off it: "Closed, not interested". */
  stands?: string | null;
  /** What can be done with them, at the card's top corner. */
  menu?: ReactNode;
  /** On a phone that has little room. */
  narrow?: boolean;
};

export const openedProspectPicks = ({
  color,
  tint,
  menu,
  narrow,
}: Pick<OpenedProspectProps, "color" | "tint" | "menu" | "narrow">) =>
  ({
    color: tint ? undefined : color,
    /** What it is cut from in a color no token names. */
    cut: tint ? plateCut(tint) : null,
    size: narrow ? "small" : undefined,
    corner: menu ? "menu" : undefined,
  }) as const;

/** A step of the track each: whether they have come that far. */
export const stepsOf = ({ at, of }: { at: number; of: number }): boolean[] =>
  Array.from({ length: of }, (_, step) => step < at);

/** A stage's own dot, before its name. */
export type StageDotProps = { color: TicketColour };
