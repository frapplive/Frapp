import { type FallingLetter, type Letter, spell } from "./letters";
import {
  FRAPP_HOUSE,
  type HouseFrame,
  type HousePerson,
  type HouseRoom,
  type HouseYou,
} from "./view";

/** Long enough ago that whatever went up then has stopped moving. */
export const LONG_AGO = -9;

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
  /** 1 while the scene is changed behind a blank sheet. */
  veil = 0;
  /** The rattle of a door that stays shut, dying away. */
  knock = 0;
  /** The six lights over the door: how far up, and how many are lit. */
  bulbs = 0;
  digits = 0;
  bulbLitAt: number[] = [0, 0, 0, 0, 0, 0];
  letters: string | null = null;

  room: HouseRoom = "chapter";
  light = 0;
  accent = FRAPP_HOUSE.accent;
  /** The gust that goes along the bunting when something is decided. */
  gust = 0;
  /** 1 while the eye rests on what is being typed: its middle and its height on the wall. */
  look = 0;
  lookY = 66;
  lookHeight = 92;
  /** 1 while that is the card at your seat. */
  atSeat = 0;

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
  /** How much of the empty bunting shows: 1 with no name, 0 with one. */
  blank = 1;
  school = "";
  schoolAt = 0;
  plaque: { title: string; line: string } | null = null;
  plaqueAt = 0;
  people: (HousePerson & { hungAt: number })[] = [];
  you: (HouseYou & { hungAt: number }) | null = null;
  council: string | null = null;
  councilAt = 0;
  seat: { title: string; name: string } | null = null;
  seatAt = 0;

  /** A council's room: 1 when the screen is so short that only the banner fits over the form. */
  short = 0;
  /** 1 when its table and clock have made way for that. */
  cleared = 0;

  /** The free part of the screen, easing after the one the app gives. */
  frame: HouseFrame = { top: 56, right: 0, bottom: 200, left: 0 };

  spell(name: string, now: number): void {
    const { letters, fallen } = spell(this.name, name, now);
    this.name = letters;
    this.falling.push(...fallen);
  }
}
