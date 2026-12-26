import type { dayTicketLook } from "./day-ticket.look";
import type { DayTicketProps, OpenedDayProps } from "./day-ticket.model";

type Part = keyof typeof dayTicketLook.parts;

/**
 * Every state a day's ticket, and an opened one, can be in, and the parts either drawing must show
 * in it, in order. Written out, not worked out from the model.
 */
export const dayTicketStates: Record<
  string,
  { props: DayTicketProps; draws: Part[] }
> = {
  "a meeting, and what happened at it": {
    props: {
      day: { month: "Dec", date: "19" },
      title: "Chapter meeting",
      points: [
        "Highway cleanup is Saturday at 9 AM",
        "Formal tickets go on sale January 4",
      ],
      color: "amber",
    },
    draws: [
      ...(["frame", "stub", "month", "date", "body", "words"] as const),
      ...(["title", "points"] as const),
      ...(["point", "mark", "dot", "said"] as const),
      ...(["point", "mark", "dot", "said"] as const),
    ],
  },
  "one with nothing written down yet, and a button": {
    props: {
      day: { month: "Dec", date: "25" },
      title: "Exec board",
      line: "Only you and other officers can see it",
      color: "plain",
      take: "Finish",
    },
    draws: [
      ...(["frame", "stub", "month", "date", "body", "words"] as const),
      ...(["title", "line"] as const),
    ],
  },
  "one a search found": {
    props: {
      day: { month: "Sept", date: "5" },
      title: "Chapter meeting",
      line: "Social budget of $2,400",
      color: "coral",
      corner: "menu",
    },
    draws: [
      ...(["frame", "stub", "month", "date", "body", "words"] as const),
      ...(["title", "line"] as const),
    ],
  },
  "one still to put on the calendar": {
    props: {
      day: { month: "Jan", date: "4" },
      title: "Formal tickets go on sale",
      line: "Monday",
      color: "plain",
      take: "Add",
      quiet: true,
    },
    draws: [
      ...(["frame", "stub", "month", "date", "body", "words"] as const),
      ...(["title", "line"] as const),
    ],
  },
  "the one picked": {
    props: {
      day: { month: "Dec", date: "25" },
      title: "Study hall",
      line: "Friday at 8:00 PM",
      color: "sky",
      picked: true,
    },
    draws: [
      ...(["frame", "stub", "month", "date", "body", "words"] as const),
      ...(["title", "line", "picked"] as const),
    ],
  },
};

export const openedDayStates: Record<
  string,
  { props: OpenedDayProps<unknown>; draws: Part[] }
> = {
  "a meeting that is over": {
    props: {
      color: "amber",
      day: { month: "Dec", date: "19" },
      name: "Chapter Meeting",
      when: "Saturday at 7:00 PM",
      place: "Chapter House, Great Room",
      faces: "AW",
      count: "18 of 23 came",
      menu: "…",
    },
    draws: [
      ...(["sheet", "side", "month", "date", "main", "head"] as const),
      ...(["name", "when", "place"] as const),
      ...(["count", "countWords", "menu"] as const),
    ],
  },
  "one before how many came is known": {
    props: {
      color: "sky",
      day: { month: "Dec", date: "19" },
      name: "Study Hall",
      when: "Saturday at 7:00 PM",
      count: "coming",
    },
    draws: [
      ...(["sheet", "side", "month", "date", "main", "head"] as const),
      ...(["name", "when", "count", "holdBar"] as const),
    ],
  },
  "one that ran over, still being recorded": {
    props: {
      color: "plain",
      day: { month: "Dec", date: "25" },
      name: "Exec Board Sync",
      when: "Friday, 5:00 to 6:00 PM",
      now: "Recording",
      labels: [{ word: "10 points", ink: "plain" }],
      about: "Spring budget.",
      children: "Everyone in the chapter",
    },
    draws: [
      ...(["sheet", "side", "month", "date", "main", "head"] as const),
      ...(["name", "when", "count", "about"] as const),
    ],
  },
  "minutes with no meeting": {
    props: {
      color: "plain",
      day: { mark: "#" },
      name: "Chapter Meeting",
      when: "Saturday, December 5",
      children: "Link a meeting",
    },
    draws: ["sheet", "side", "main", "head", "name", "when"],
  },
};
