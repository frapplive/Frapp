import type { dayTicketLook } from "./day-ticket.look";
import type { DayTicketProps } from "./day-ticket.model";

type Part = keyof typeof dayTicketLook.parts;

/**
 * Every state a day's ticket can be in, and the parts either drawing must show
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
};
