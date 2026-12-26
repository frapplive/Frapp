import type { ReactNode } from "react";
import type { TicketColour } from "@repo/theme/paper";

export type DayTicketProps = {
  /** The day it was, on its stub: "Dec" over "19". */
  day: { month: string; date: string };
  title: ReactNode;
  /** What else there is to say of it: when, or who can see it. */
  line?: string;
  /** What happened, in a few lines. */
  points?: readonly string[];
  /** Its event's type's color, or none. */
  color: TicketColour;
  /** The word on its button: "Finish". The caller's press lies over it. */
  take?: string;
  /** Its button can't be pressed right now. */
  held?: boolean;
  /** Room at its top corner for the ⋯ the caller lays over it. */
  corner?: "menu";
};

/** What decides how it is drawn, worked out once for both drawings. */
export const dayTicketPicks = ({ color, points, corner }: DayTicketProps) => ({
  color,
  // With lines to read, the date stands by the title and not halfway down.
  tall: points?.length ? ("points" as const) : undefined,
  corner,
});
