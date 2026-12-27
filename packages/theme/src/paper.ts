import { mixHex } from "@repo/color";
import { INK, INK_LIGHT } from "./ink";
import { eventTypeColor, faceTint } from "./tokens";

/**
 * Paper: what a thing people made or hold is cut from (a ticket, a task's card),
 * over the room's own darks. None of it is white: a big white sheet on a dark
 * page is the loudest thing there, whatever is on it.
 */
export const paper = {
  /** The white edge of a photo's print. */
  print: "#fdf8ee",
  /** The band a wall calendar's month hangs from, with light words on it. */
  coral: "#a85a43",
  coralEnd: "#8f4936",
  /** What a code to scan stands on, on its card and over a whole screen. */
  violet: "#5a4d76",
  violetEnd: "#463c59",
  /** The sheets under the top one: a wall calendar's months, in its coral. */
  under: "#483030",
  underFar: "#36262a",
  /** The ring drawn by hand round the day picked. */
  ring: "#ff9d85",
  /** What a small label is filled with: on a bright stub, on a colored card's dark, on a task's. */
  label: "rgba(28, 27, 33, 0.08)",
  labelNight: "rgba(0, 0, 0, 0.28)",
  labelTask: "rgba(255, 245, 226, 0.11)",
  /** The line between two parts of a task's card. */
  ruleNight: "rgba(255, 245, 226, 0.16)",
  /** Words on a bright color, and the quieter ones there. */
  ink: INK,
  inkMuted: "#454350",
  /** Words on dark paper, and the quieter ones on a task's card and the calendar. */
  inkLight: INK_LIGHT,
  inkLightMuted: "#cfc7ba",
  /** What is wrong, on a bright color. */
  inkRust: "#8f2f1a",
  /** Words that say it went well or badly, on dark paper. */
  inkRustLight: "#ffe2d5",
  inkGreenLight: "#bdf3d0",
  /** A task's day once it has gone by, and today on the wall. */
  inkLate: "#ffb9a3",
} as const;

/** Colored card, lit from the top (`<name>End` is its far side), its words light. */
export const CARDS = ["coral", "violet"] as const;

/** What a colored card darkens toward: the room at night, a little warm. */
const NIGHT = "#1a141c";

/** What a ticket is cut from: an event type's color, or none. */
export type TicketColour = keyof typeof eventTypeColor | "plain";

type Ticket = {
  /** The stub: the color itself, near enough. */
  stub: string;
  /** The rest of it: the same color in the dark, from the stub to its far end. */
  near: string;
  far: string;
};

/** A color with the lights down: so much of it left in the night. */
const dimmed = (hex: string, near: number, far: number) => ({
  near: mixHex(NIGHT, hex, near),
  far: mixHex(NIGHT, hex, far),
});
const cut = (hex: string): Ticket => ({
  stub: mixHex(hex, "#ffffff", 0.1),
  ...dimmed(hex, 0.42, 0.28),
});

export const ticket = {
  plain: cut("#cfc5b6"),
  amber: cut(eventTypeColor.amber),
  coral: cut(eventTypeColor.coral),
  sky: cut(eventTypeColor.sky),
  pink: cut(eventTypeColor.pink),
  sand: cut(eventTypeColor.sand),
  lime: cut(eventTypeColor.lime),
  teal: cut(eventTypeColor.teal),
  green: cut(eventTypeColor.green),
  /** A task's card, the ticket's sibling: cream, then charcoal. */
  task: { stub: "#e9e1d3", near: "#38343b", far: "#28252c" },
} as const satisfies Record<TicketColour | "task", Ticket>;

/** The colors a person comes in: `faceTint`'s, in its order. */
export const PERSON_COLOURS = [
  "orange",
  "pink",
  "green",
  "blue",
  "purple",
  "yellow",
] as const;
export type PersonColour = (typeof PERSON_COLOURS)[number];

const personCut = ({ text }: { text: string }) => dimmed(text, 0.36, 0.22);

/** What someone's name card is cut from: their own color, darker than a ticket. */
export const person = {
  orange: personCut(faceTint[0]),
  pink: personCut(faceTint[1]),
  green: personCut(faceTint[2]),
  blue: personCut(faceTint[3]),
  purple: personCut(faceTint[4]),
  yellow: personCut(faceTint[5]),
} as const satisfies Record<PersonColour, Omit<Ticket, "stub">>;

/**
 * A dot on dark card in some color (an event type's, a role's): lighter, so
 * a deep one still shows there.
 */
export const dotOf = (hex: string) => mixHex(hex, "#ffffff", 0.34);
export const dot = {
  plain: dotOf("#cfc5b6"),
  amber: dotOf(eventTypeColor.amber),
  coral: dotOf(eventTypeColor.coral),
  sky: dotOf(eventTypeColor.sky),
  pink: dotOf(eventTypeColor.pink),
  sand: dotOf(eventTypeColor.sand),
  lime: dotOf(eventTypeColor.lime),
  teal: dotOf(eventTypeColor.teal),
  green: dotOf(eventTypeColor.green),
} as const satisfies Record<TicketColour, string>;
