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

/** How far a thing laid by hand is turned, in degrees. */
export const turn = { stamp: -4, picture: -3 } as const;
