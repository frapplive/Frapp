/**
 * What the house should be showing. An app says this and nothing else: the
 * scene works out how to get there from what it shows now (`director.ts`), so
 * a screen never scripts an animation, and a phone whose WebView was killed is
 * put right by sending the last view again.
 *
 * Types and plain values only, so React Native can import them without the
 * drawing.
 */

/** Where you stand. */
export type HousePlace =
  /** Across the street: the whole house, and the ways to sign in. */
  | "street"
  /** Up at the door, while an email or a code is typed. */
  | "porch"
  /** Inside, in the room your chapter or council is put together in. */
  | "room"
  /** Through the door and gone: a member signing back in goes to the app. */
  | "through";

export type HouseRoom = "chapter" | "council";

/** What the eye rests on while someone types, so it stays above the keyboard. */
export type HouseLook = "name" | "banner" | "wall" | "you" | "seat";

/** Someone whose picture is on the wall. */
export type HousePerson = {
  id: string;
  initials: string;
  photo: string | null;
};

/** How many people the wall has frames for (`room/wall.spec.ts` counts them). */
export const WALL_FRAMES = 12;
/** The longest name that is hung letter by letter. A longer one is cut short on the wall, never in the app. */
export const WALL_LETTERS = 64;

/** Your own frame, over the fire. */
export type HouseYou = {
  initials: string;
  photo: string | null;
  /** Kept empty for you: "Waiting on @you". */
  waiting: boolean;
};

/** What the room holds. Each one stands for something the chapter now has. */
export type HouseThing = "rug" | "chairs" | "mantel" | "lamp" | "letter";

export type HouseView = {
  place: HousePlace;
  room: HouseRoom;
  /** The chapter's colour, as a hex. Frapp's gold until one is picked. */
  accent: string;
  /** The letters on a chapter's own house, or null for Frapp's. */
  letters: string | null;
  /** Whether anyone is home yet. Until then no window is lit, and nor are the lights over the path. */
  lit: boolean;
  /** The six lights over the door: how many digits are in, or null for none up. */
  digits: number | null;
  /** How many codes were wrong. Each one more rattles the door. */
  knocks: number;
  /** How far up the room's lights are, 0 to 1. */
  light: number;
  /** The name on the wall, letter by letter as it is typed. */
  name: string;
  school: string;
  plaque: { title: string; line: string } | null;
  people: readonly HousePerson[];
  /** Frames up on the wall, whether or not anyone is in them. */
  frames: boolean;
  you: HouseYou | null;
  things: readonly HouseThing[];
  /** A council this chapter is in: its short name, on a flag. */
  council: string | null;
  /** A council's room: the card at the head of the table. */
  seat: { title: string; name: string } | null;
  /** A council's room: a flag for each chapter to come. */
  flags: boolean;
  /** What is being typed, or null when nothing is. */
  look: HouseLook | null;
};

/**
 * The part of the screen the words and buttons leave free, as distances in
 * from each edge, in points.
 */
export type HouseFrame = {
  top: number;
  right: number;
  bottom: number;
  left: number;
  /**
   * How far in from its sides, and down from its top, the buttons in its two
   * top corners come. Nothing to be read is under them in a short window.
   */
  corners?: number;
  /** There is a round button in the right one. The moon keeps its distance. */
  menu?: boolean;
};

/**
 * What is round the house and how far off you see it from, for a page that
 * isn't a screen of the app. Whatever isn't said is as it is there: one house
 * alone on its street, and a room you stand in.
 */
export type HouseSetting = {
  /**
   * Which of two houses next to each other this is. They hang their lights
   * from the one pole between them (`HouseScene.pole`), so there is a tree on
   * the outer side only, and nothing that shows where the pictures meet.
   */
  pair?: "left" | "right";
  /** Which windows are dark and which have people in them, by their places in `WINDOWS` (`street/front.ts`). */
  windows?: { dark?: readonly number[]; company?: readonly number[] };
  /** How much lower the moon hangs, in points, but never behind the house; null for a night without one. */
  moon?: number | null;
  /** How much of the dark there is behind words at the side, 0 to 1. */
  shade?: number;
  /** The room from far back: always all of its wall, however small, over a pool of dark on its floor. */
  far?: boolean;
  /** How big the page shows the canvas, 1 for as big as it is. It is drawn no sharper than it is seen. */
  shown?: number;
};

/** What the app tells the drawing. */
export type HouseCommand =
  | { type: "view"; view: HouseView }
  | { type: "frame"; frame: HouseFrame }
  | { type: "setting"; setting: HouseSetting }
  /** A tap during the walk: be there now. */
  | { type: "finish" }
  /** Nobody can see it: stop drawing. */
  | { type: "pause"; paused: boolean }
  | { type: "motion"; reduced: boolean };

/** What the drawing tells the app. */
export type HouseEvent =
  /** On the phone: the page is up and can be told things. */
  | { type: "ready" }
  /** The first picture is up, so the still under it can go. */
  | { type: "drawn" }
  /** You are standing where the view says, however you got there, and it is the house with these letters. */
  | {
      type: "settled";
      place: HousePlace;
      room: HouseRoom;
      letters: string | null;
    }
  /** How it ran on this device, once a place has been left. */
  | {
      type: "pace";
      place: HousePlace;
      frames: number;
      slow: number;
      worst: number;
      density: number;
    }
  | { type: "failed"; message: string };

/** Frapp's own house, across the street. */
export const FRAPP_HOUSE: HouseView = {
  place: "street",
  room: "chapter",
  accent: "#C9A227",
  letters: null,
  lit: true,
  digits: null,
  knocks: 0,
  light: 0,
  name: "",
  school: "",
  plaque: null,
  people: [],
  frames: false,
  you: null,
  things: [],
  council: null,
  seat: null,
  flags: false,
  look: null,
};
