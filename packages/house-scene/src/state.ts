import type { Follower } from "./draw/maths";
import { type FallingLetter, type Letter, spell } from "./letters";
import {
  FRAPP_HOUSE,
  type HouseFrame,
  type HouseLook,
  type HousePerson,
  type HouseRoom,
  type HouseSetting,
  type HouseYou,
} from "./view";

/** Long enough ago that whatever went up then has stopped moving. */
export const LONG_AGO = -9;
/** How long what is taken down takes to be gone, in seconds. */
export const LETS_GO = 0.2;

/** Something that is up on the wall: when it went up, and the picture last shown in it. */
type Hung = { hungAt: number; print?: HTMLCanvasElement | null };
export type HungPerson = HousePerson & Hung;
export type HungYou = HouseYou & Hung;

/** What can be taken down from the wall again. */
export type OnTheWall = {
  school: string;
  plaque: { title: string; line: string };
  people: readonly HungPerson[];
  you: HungYou;
  council: string;
  seat: { title: string; name: string };
};
/** What was up until just now, by what it was, so it lets go of the wall rather than being gone at once. */
export type Taken = {
  [Key in keyof OnTheWall]?: { what: OnTheWall[Key]; at: number };
};

/** One line of the name's string: its middle, how far it reaches and hangs, and how much of it shows. */
export type HungString = {
  y: number;
  long: number;
  sag: number;
  shown: number;
};

/** The places outside, and the words in front of them. */
export type Outside = "street" | "porch" | "words";

/**
 * Everything the drawing is drawn from, part way through whatever it is doing.
 * `director.ts` moves it toward a view; the parts under `street/` and `room/`
 * only read it.
 */
export class SceneState {
  /** 0 across the street, 1 inside. */
  walk = 0;
  /** 0 shut, 1 open. */
  door = 0;
  /** 0 the whole house, 1 up at the door. */
  porch = 0;
  /** A member signing back in: 0 to 1 toward the door, then into its light. */
  dash = 0;
  flood = 0;
  /** How much there still is of the last picture (`Stage.before`), over this one. */
  before = 0;
  /** The rattle of a door that stays shut, dying away. */
  knock = 0;
  /** The six lights over the door: how far up, and how many are lit. */
  bulbs = 0;
  digits = 0;
  bulbLitAt: number[] = [0, 0, 0, 0, 0, 0];
  letters: string | null = null;
  /** 0 with nobody home yet, 1 with all its lights on, which come on from left to right (`street/waking.ts`). */
  awake = 1;

  room: HouseRoom = "chapter";
  light = 0;
  accent = FRAPP_HOUSE.accent;
  /** The gust that goes along the bunting when something is decided. */
  gust = 0;
  /** What is being typed, and is up on the wall as it is. */
  look: HouseLook | null = null;
  /** 1 while that is the card at your seat. */
  atSeat = 0;
  /** 1 while there is a card there, whatever the eye is on. */
  seated = 0;
  /** How tall that card is: a long name takes a second line. */
  card = 14;

  /** -1 to 1: which way a mouse is, so the layers slide past each other. */
  glance = 0;

  rug = 0;
  chairs = 0;
  lamp = 0;
  mantel = 0;
  letter = 0;
  frames = 0;
  framesAt = 0;
  flags = 0;

  name: Letter[] = [];
  falling: FallingLetter[] = [];
  /** What the name hangs from, a line at a time. */
  strings: HungString[] = [];
  /** How much of the empty bunting shows: 1 with no name, 0 with one. */
  blank = 1;
  school = "";
  schoolAt = 0;
  plaque: { title: string; line: string } | null = null;
  plaqueAt = 0;
  people: HungPerson[] = [];
  you: HungYou | null = null;
  council: string | null = null;
  councilAt = 0;
  seat: { title: string; name: string } | null = null;
  seatAt = 0;
  taken: Taken = {};

  /** 1 where the screen is so short that you are up close to what is written on the wall, and what stands by it has made way (`camera.ts`). */
  close: Follower | null = null;
  /** The foot of what is written there, all of which is in the picture then. */
  read: Follower | null = null;
  /** 1 where even that would be too small to read, and your own frame is all there is on the wall while your name is typed. */
  alone: Follower | null = null;
  /** 1 while there is room for the letters on its gable. */
  sealed: Follower | null = null;
  /** 1 while there is room over the porch for a chapter's flag. */
  flies: Follower | null = null;
  /** 1 while there is sky enough over the roof for the moon. */
  moon: Follower | null = null;
  /** The line on the screen the picture ends at, over the words: the house's step, and the foot of what is in the room. */
  foot = { outside: 0, room: 0 };

  /** What the page round it asked for, which no change of view undoes. */
  setting: HouseSetting = {};

  /** The free part of the screen, easing after the one the app gives. */
  frame: HouseFrame = { top: 56, right: 0, bottom: 200, left: 0 };
  /** The one the app gives, where that is going. */
  heading: HouseFrame | null = null;
  /**
   * The same, as it was when you left each place outside. A place you walk
   * away from keeps it, so it doesn't slide about under you on the way.
   */
  left: Partial<Record<Outside, HouseFrame>> = {};

  spell(name: string, now: number): void {
    const { letters, fallen } = spell(this.name, name, now);
    this.name = letters;
    this.falling.push(...fallen);
  }
}
