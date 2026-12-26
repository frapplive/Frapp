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
      ...(["body", "picture", "art", "title", "place"] as const),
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
      ...(["body", "picture", "art", "title"] as const),
    ],
  },
  "an hour with no AM or PM": {
    props: { time: "19:00", title: "Dinner", color: "pink", picture: "mugs" },
    draws: [
      ...(["frame", "stub", "hour"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title"] as const),
    ],
  },
  "one in a sidebar": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      place: "Tomorrow · Library",
      color: "amber",
      picture: "gavel",
      small: true,
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "title", "place"] as const),
    ],
  },
  "one in a conversation, still being offered": {
    props: {
      time: "7:00 PM",
      title: "Formal planning",
      day: "Monday, December 28",
      place: "Until 8:00 PM · Library",
      color: "plain",
      details: [{ icon: "o", words: "Everyone is invited" }],
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "title", "place", "place"] as const),
    ],
  },
  "one that is required": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      place: "Library",
      color: "amber",
      picture: "gavel",
      label: { word: "Required", ink: "bad" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "place"] as const),
      "label",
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
      label: { word: "Required", ink: "bad" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "place", "until"] as const),
      "label",
    ],
  },
  "one they went to": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      color: "amber",
      picture: "gavel",
      over: true,
      label: { word: "Attended", ink: "good" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title"] as const),
      "label",
    ],
  },
  "the one coming up, with a long name": {
    props: {
      time: "7:00 PM",
      title: "Alumni and parents networking night",
      place: "Library",
      until: "Now, until 9:00 PM",
      color: "pink",
      picture: "mugs",
      next: true,
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "place", "until"] as const),
    ],
  },
  "one that is on, and they are here": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      until: "Now, until 9:00 PM",
      color: "amber",
      picture: "gavel",
      next: true,
      label: { word: "Attended", ink: "good" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "until"] as const),
      "label",
    ],
  },
  "one coming up they are excused from": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      until: "Until 9:00 PM",
      color: "amber",
      picture: "gavel",
      next: true,
      label: { word: "Excused", ink: "plain" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "until"] as const),
      "label",
    ],
  },
  "one they were excused from": {
    props: {
      time: "7:00 PM",
      title: "Chapter meeting",
      color: "amber",
      picture: "gavel",
      over: true,
      label: { word: "Excused", ink: "plain" },
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title"] as const),
      "label",
    ],
  },
  "one that is over": {
    props: {
      time: "7:00 PM",
      title: "Study hall",
      place: "Library",
      color: "teal",
      picture: "lamp",
      over: true,
    },
    draws: [
      ...(["frame", "stub", "hour", "under"] as const),
      ...TEAR,
      ...(["body", "picture", "art", "title", "place"] as const),
    ],
  },
};
