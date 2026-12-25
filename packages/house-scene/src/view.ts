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

/** What the app tells the drawing. */
export type HouseCommand =
  | { type: "view"; view: HouseView }
  | { type: "frame"; frame: HouseFrame }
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
