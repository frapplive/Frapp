import type { eventTicketLook } from "./event-ticket.look";
import type { EventTicketProps } from "./event-ticket.model";

type Part = keyof typeof eventTicketLook.parts;

const TOP = [
  ...(["frame", "top", "end", "nameBox", "name"] as const),
  ...(["tear", "bite", "tearEnd", "tearSheet"] as const),
  ...(["seam", "line", "tearEnd", "tearSheet", "holes"] as const),
  ...(["bite", "tearEnd", "tearSheet"] as const),
];
const PICTURE = ["picture", "art"] as const;
const WHEN = ["sheet", "at", "day", "time"] as const;

/**
 * Every state an opened ticket can be in, and the parts either drawing must
 * show in it, in order. Written out, not worked out from the model.
 */
export const eventTicketStates: Record<
  string,
  { props: EventTicketProps<unknown>; draws: Part[] }
> = {
  "an event coming up": {
    props: {
      color: "amber",
      picture: "gavel",
      name: "Chapter Meeting",
      day: "Saturday, December 26",
      time: "7:00 – 8:30 PM",
      place: "Chapter House",
      labels: [
        { word: "Chapter", ink: "plain" },
        { word: "Required", ink: "bad" },
      ],
      about: "Weekly chapter.",
      menu: "…",
    },
    draws: [...TOP, ...PICTURE, "menu", ...WHEN, "place", "about"],
  },
  "one that is on, being recorded": {
    props: {
      color: "amber",
      picture: "gavel",
      name: "Chapter Meeting",
      day: "Now, until 8:30 PM",
      place: "Chapter House",
      count: { words: "14 of 23 here", share: 14 / 23 },
      mark: "Recording",
    },
    draws: [
      ...TOP,
      ...PICTURE,
      ...(["sheet", "at", "day", "place"] as const),
      ...(["count", "countLine", "countWords"] as const),
      ...(["mark", "markDot", "markWord", "track", "fill"] as const),
    ],
  },
  "one that is on, before who is here is known": {
    props: {
      color: "sky",
      picture: "keys",
      name: "Exec Board Sync",
      day: "Now, until 9 PM",
      count: "coming",
    },
    draws: [
      ...TOP,
      ...PICTURE,
      ...(["sheet", "at", "day", "count", "countLine", "holdBar"] as const),
    ],
  },
  "one that is on, before how many are here is known": {
    props: {
      color: "sky",
      picture: "keys",
      name: "Exec Board Sync",
      day: "Now, until 9 PM",
      count: "comingShare",
    },
    draws: [
      ...TOP,
      ...PICTURE,
      ...(["sheet", "at", "day", "count", "countLine", "holdBar"] as const),
      ...(["track", "fill"] as const),
    ],
  },
  "one that is over, its minutes posted": {
    props: {
      color: "teal",
      picture: "lamp",
      name: "Chemistry Study Session",
      day: "Saturday, December 19",
      time: "6:00 – 8:00 PM",
      count: { words: "Here · 1 hour" },
      foot: "Minutes posted by Aaron Whitfield on Sunday, December 20",
      readers: "Everyone in the chapter",
    },
    draws: [
      ...TOP,
      ...PICTURE,
      ...WHEN,
      ...(["count", "countLine", "countWords", "foot", "footWords"] as const),
    ],
  },
  "one whose minutes are on their way": {
    props: {
      color: "plain",
      picture: "house",
      name: "House cleanup",
      day: "Saturday, December 19",
      foot: "coming",
      readers: "coming",
    },
    draws: [
      ...TOP,
      ...PICTURE,
      ...(["sheet", "at", "day", "foot", "hold", "holdBar"] as const),
      "holdPill",
    ],
  },
  "a new one, with no type yet": {
    props: {
      color: "plain",
      name: "Event name",
      writing: true,
      children: "What kind",
    },
    draws: [...TOP, "sheet"],
  },
};
