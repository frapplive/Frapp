import type { ReactNode } from "react";
import type { TicketColour } from "@repo/theme/paper";
import type { LabelWord } from "../label/label.model";
import type { Around, Slot } from "../look/slot";

/** The day it was, on its stub: "Dec" over "19". */
export type StubDay = { month: string; date: string };

export type DayTicketProps = {
  day: StubDay;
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
  /** Its button may be left alone: "Add", "Open". */
  quiet?: boolean;
  /** The one picked, out of a few: a gold disc at its end. */
  picked?: boolean;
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

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type OpenedDayProps<At> = {
  /** Its event's type's color, or none. */
  color: TicketColour;
  /** Its day, or a mark in its place while it has no meeting. */
  day: StubDay | { mark: ReactNode };
  name: Slot<At>;
  /** "Saturday at 7:00 PM". */
  when?: string | null;
  place?: Slot<At> | null;
  /** The faces of who came, before how many. */
  faces?: ReactNode;
  /** "18 of 23 came", or `"coming"` with the room of what lands. */
  count?: string | "coming" | null;
  /** What is happening to it right now: "Recording". */
  now?: string | null;
  /** What it was worth, in a word each. */
  labels?: readonly LabelWord[];
  /** What it was about. */
  about?: Slot<At> | null;
  /** What can be done with it, at its top corner. */
  menu?: ReactNode;
  /** What is set on it while its minutes are written: who can read them. */
  children?: ReactNode;
  /** What a press on a part does, which is the caller's. */
  around?: { when?: Around; count?: Around };
};

export const openedDayPicks = ({
  color,
  menu,
}: Pick<OpenedDayProps<unknown>, "color" | "menu">) => ({
  color,
  corner: menu ? ("menu" as const) : undefined,
});
