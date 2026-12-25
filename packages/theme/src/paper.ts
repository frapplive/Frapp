import { mixHex } from "@repo/color";
import { INK, INK_LIGHT } from "./ink";
import { eventTypeColor } from "./tokens";

/**
 * Paper: what a thing people made or hold is cut from (a ticket, a note), over
 * the room's own darks.
 */
export const paper = {
  /** A white sheet under the lamp, from its lit side to its far one. */
  sheet: "#fdf8ee",
  sheetEnd: "#e9dfcf",
  /** A note to yourself, and one that is late. */
  yellow: "#fae6ad",
  yellowEnd: "#f3d684",
  peach: "#fbd8c5",
  peachEnd: "#f9cdb6",
  /** The band a wall calendar's month hangs from, with light words on it. */
  coral: "#a85a43",
  coralEnd: "#8f4936",
  /** The sheets under the top one: a wall calendar's months, a pad's pages. */
  under: "#b8ae9f",
  underFar: "#8f8679",
  yellowUnder: "#cfae62",
  yellowUnderFar: "#a78a4a",
  /** What a pad is printed with: its lines, and the margin down its side. */
  ruled: "#c5cbb4",
  margin: "#dba176",
  /** The ring drawn by hand round the day picked. */
  ring: "#c4553a",
  /** The back of each, where a corner is folded over. */
  sheetFold: "#cdc3b1",
  yellowFold: "#d3b562",
  peachFold: "#d49b7f",
  /** A paper clip's wire. */
  wire: "#87868f",
  /** Words on a sheet or on a bright color, and the quieter ones on a sheet. */
  ink: INK,
  inkMuted: "#4a4853",
  /** Words on dark paper. */
  inkLight: INK_LIGHT,
  /** What a stamp is inked in: on a sheet, and on dark paper. */
  stampRust: "#8f2f1a",
  stampGreen: "#24693d",
  stampRustLight: "#ffe2d5",
  stampGreenLight: "#bdf3d0",
} as const;

/** What a sheet can be cut from: each is lit from one side (`<name>End`). */
export const PAPERS = ["sheet", "yellow", "peach"] as const;
/** What is colored card, lit the same way, whose words are light. */
export const CARDS = ["coral"] as const;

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
} as const satisfies Record<TicketColour, Ticket>;

/**
 * A dot on a sheet for each event type: its color, darker, so the pale ones
 * still show on paper.
 */
const dotOf = (hex: string) => mixHex(hex, INK, 0.3);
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

/** How far a thing laid by hand is turned, in degrees. */
export const turn = {
  stamp: -4,
  picture: -3,
  /** Two notes side by side, and the clip on one. */
  left: -1.2,
  right: 1,
  clip: 6,
  /** The word on a tab to tear off, read down it. */
  tab: 90,
} as const;
