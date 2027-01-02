import { AA_NORMAL, contrastRatio, mixHex, parseHex } from "@repo/color";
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
  /**
   * The bounty board (#9507): a tavern's wooden board, lit from the top, with
   * light words on it; the parchment a notice is written on, with dark ones;
   * the wax seal its points are pressed in; and the nail it hangs from.
   */
  wood: "#6b4325",
  woodEnd: "#4a2e18",
  parchment: "#efdfb6",
  seal: "#9a2a16",
  nail: "#8c8880",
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
export const CARDS = ["coral", "violet", "wood"] as const;

/** What a colored card darkens toward: the room at night, a little warm. */
const NIGHT = "#1a141c";

/** What has no color of its own is cut from this. */
export const UNCOLORED = "#cfc5b6";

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
  plain: cut(UNCOLORED),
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
  /** A council's recruitment season, whose color is no event type's. */
  season: cut("#548ad9"),
} as const satisfies Record<TicketColour | "task" | "season", Ticket>;

const reads = (words: string, on: string) =>
  contrastRatio(parseHex(words)!, parseHex(on)!);
/** The least the bright end of a plate stands out from the dark round it. */
const STANDS_OUT = 1.9;
/** What dark words read at on a bright end, to pass on the shade of a control there too. */
const AA_UNDER_CONTROL = 5.8;
/** How far a color is moved at a time until words read on it. */
const STEP = 0.04;

/**
 * Any color as a plate: a chapter's or a role's, which can be any at all. Its
 * bright end is as near the color as words on it can be read, dark ones where
 * they can be, and never so dark that it is lost on the page.
 */
export function plateOf(hex: string): Ticket & { ink: "dark" | "light" } {
  let { stub } = cut(hex);
  while (reads(stub, NIGHT) < STANDS_OUT) stub = mixHex(stub, "#ffffff", STEP);
  const ink = reads(INK_LIGHT, stub) >= AA_NORMAL ? "light" : "dark";
  if (ink === "dark")
    while (reads(INK, stub) < AA_UNDER_CONTROL)
      stub = mixHex(stub, "#ffffff", STEP);
  let share = 0.42;
  // The dimmest words there, which say what is wrong.
  while (reads(paper.inkRustLight, mixHex(NIGHT, stub, share)) < AA_NORMAL)
    share -= STEP;
  return { stub, ink, ...dimmed(stub, share, share - 0.14) };
}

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
  plain: dotOf(UNCOLORED),
  amber: dotOf(eventTypeColor.amber),
  coral: dotOf(eventTypeColor.coral),
  sky: dotOf(eventTypeColor.sky),
  pink: dotOf(eventTypeColor.pink),
  sand: dotOf(eventTypeColor.sand),
  lime: dotOf(eventTypeColor.lime),
  teal: dotOf(eventTypeColor.teal),
  green: dotOf(eventTypeColor.green),
} as const satisfies Record<TicketColour, string>;
