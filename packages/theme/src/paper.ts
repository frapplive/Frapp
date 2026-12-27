import { mixHex } from "@repo/color";
import { INK, INK_LIGHT } from "./ink";
import { eventTypeColor } from "./tokens";

/**
 * Paper: what a thing people made or hold is cut from (a ticket, a task's card),
 * over the room's own darks.
 */
export const paper = {
  /** A white sheet under the lamp, from its lit side to its far one. */
  sheet: "#fdf8ee",
  sheetEnd: "#e9dfcf",
  /** The band a wall calendar's month hangs from, with light words on it. */
  coral: "#a85a43",
  coralEnd: "#8f4936",
  /** What a code to scan stands on, on its card and over a whole screen. */
  violet: "#5a4d76",
  violetEnd: "#463c59",
  /** The sheets under the top one: a wall calendar's months. */
  under: "#b8ae9f",
  underFar: "#8f8679",
  /** The ring drawn by hand round the day picked. */
  ring: "#c4553a",
  /** What a small label is filled with: on a sheet, on a colored ticket's dark end, on a task's. */
  label: "rgba(28, 27, 33, 0.08)",
  labelNight: "rgba(0, 0, 0, 0.28)",
  labelTask: "rgba(255, 245, 226, 0.11)",
  /** The line between two parts of a sheet, and of a task's card. */
  rule: "rgba(28, 27, 33, 0.16)",
  ruleNight: "rgba(255, 245, 226, 0.16)",
  /** Words on a sheet or on a bright color, and the quieter ones on a sheet. */
  ink: INK,
  inkMuted: "#454350",
  /** Words on dark paper, and the quieter ones on a task's card. */
  inkLight: INK_LIGHT,
  inkLightMuted: "#cfc7ba",
  /** Words that say it went well or badly: on a sheet, and on dark paper. */
  inkRust: "#8f2f1a",
  inkGreen: "#1f5f38",
  inkRustLight: "#ffe2d5",
  inkGreenLight: "#bdf3d0",
  /** A task's day once it has gone by. */
  inkLate: "#ffb9a3",
} as const;

/** What a sheet can be cut from: each is lit from one side (`<name>End`). */
export const PAPERS = ["sheet"] as const;
/** What is colored card, lit the same way, whose words are light. */
export const CARDS = ["coral", "violet"] as const;

/** What a colored ticket darkens toward: the room at night, a little warm. */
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

const cut = (hex: string): Ticket => ({
  stub: mixHex(hex, "#ffffff", 0.1),
  near: mixHex(NIGHT, hex, 0.42),
  far: mixHex(NIGHT, hex, 0.28),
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

/**
 * A dot on a sheet in a color made for the dark room (an event type's, a
 * role's): darker, so the pale ones still show on paper.
 */
export const dotOf = (hex: string) => mixHex(hex, INK, 0.3);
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
