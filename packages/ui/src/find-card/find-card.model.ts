import type { ReactNode } from "react";

export type FindCardProps = {
  children: ReactNode;
  /** Stays while what is over it scrolls. */
  foot?: ReactNode;
};

/** A line of a card that opens something. */
export type FindRowProps = {
  /** The name its presses are recorded under. */
  track: string;
  /** All of it, for a screen reader. */
  label: string;
  /** Under another: a hairline over it. */
  ruled?: boolean;
  children: ReactNode;
};

/** Adding what was typed, under what was found. */
export type FindAddProps = Omit<FindRowProps, "children">;

/** A line that is no press itself, with a button at its end. */
export type FindLineProps = Pick<FindRowProps, "ruled" | "children">;

/** What a row is called, and what tells it from the next. */
export type FindWordsProps = {
  title: string;
  detail?: string | null;
  status?: string;
};

export const ruledLine = (ruled?: boolean) => (ruled ? "ruled" : undefined);
