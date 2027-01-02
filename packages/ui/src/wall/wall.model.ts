import type { TicketColour } from "@repo/theme/paper";
import type { ReactNode } from "react";

export type WallProps = {
  /** "December", or "January 2027" outside this year. */
  month: string;
  /** The way to today, beside the month or, where that is narrow, under it. */
  today?: ReactNode;
  /** At the end of the month's band: what is showing, what turns it. */
  aside?: ReactNode;
  /** One letter a day, Sunday first. */
  letters: readonly string[];
  /** Under the days, on the sheet: the months either side, and the pull. */
  foot?: ReactNode;
  /** Hung beside its days, not over them. */
  size?: "small";
  /** The weeks, each a `WallWeek`. */
  children: ReactNode;
};

export type WallDayProps = {
  /** The day of the month: "14". */
  number: string;
  /** What is on it, a dot each. */
  dots: readonly TicketColour[];
  /** In the weeks either side of the month. */
  outside?: boolean;
  today?: boolean;
  /** The one everything under the calendar is for. */
  picked?: boolean;
};

/** What decides how a day is drawn, worked out once for both drawings. */
export const wallDayPicks = ({ outside, today }: WallDayProps) =>
  ({ tone: today ? "today" : outside ? "outside" : undefined }) as const;

/** The ring round the day picked, drawn by hand: its end runs past its start. */
export const RING = {
  view: "0 0 46 42",
  line: "M31 5C18 0 4 7 3 20c-1 12 10 19 22 18 11-1 18-8 18-18C43 9 33 3 20 4",
  width: 3,
} as const;
