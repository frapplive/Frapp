import type { ticketLook } from "./ticket.look";
import type { TicketProps } from "./ticket.model";

type Part = keyof typeof ticketLook.parts;

const TEAR: Part[] = [
  "tear",
  "bite",
  "tearStub",
  "tearBody",
  "seam",
  "line",
  "tearStub",
  "tearBody",
  "holes",
  "bite",
  "tearStub",
  "tearBody",
];

/**
 * Every state a ticket can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const ticketStates: Record<
  string,
  { props: TicketProps; draws: Part[] }
> = {
  "an event later on": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      place: "Library · 5 points",
      color: "amber",
      picture: "gavel",
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "title", "place"] as const),
    ],
  },
  "one that lasts all day, with no type and no place": {
    props: {
      time: "All day",
      title: "Founders’ Day",
      color: "plain",
      picture: "star",
    },
    draws: [
      ...(["frame", "stub", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "title"] as const),
    ],
  },
  "an hour with no AM or PM": {
    props: { time: "19:00", title: "Dinner", color: "pink", picture: "mugs" },
    draws: [
      ...(["frame", "stub", "hour"] as const),
      ...TEAR,
      ...(["body", "picture", "title"] as const),
    ],
  },
  "one that is required": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      place: "Library",
      color: "amber",
      picture: "gavel",
      stamp: { word: "Required", ink: "bad" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "title", "place"] as const),
      ...(["stamp", "stampWord"] as const),
    ],
  },
  "the one coming up": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      place: "Library",
      until: "Until 9:00 PM",
      color: "amber",
      picture: "gavel",
      next: true,
      stamp: { word: "Required", ink: "bad" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "title", "place", "until"] as const),
      ...(["stamp", "stampWord"] as const),
    ],
  },
  "one they went to": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      color: "amber",
      picture: "gavel",
      over: true,
      stamp: { word: "Present", ink: "good" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "title"] as const),
      ...(["stamp", "stampWord"] as const),
    ],
  },
};
