/**
 * What the house shows behind each screen before the app, the same on web and
 * the phone. A screen says where it is in signing in or in starting a chapter,
 * and gets back the whole view (`packages/house-scene`); the drawing works out
 * how to get there.
 *
 * A subpath export (`@repo/hooks/start-house`), like `./founding`.
 */

import { contrastRatio, mixHex, parseHex } from "@repo/color";
import {
  FRAPP_HOUSE,
  type HouseThing,
  type HouseView,
  type HouseYou,
} from "@repo/house-scene/view";
import { chapterInitials } from "@repo/validation";
import type { SignInStage } from "./use-sign-in-flow";

/** How far up the room's lights are: they come up as the chapter comes together. */
const LIGHT = { bare: 0.25, coloured: 0.4, lived: 0.62, open: 1 } as const;

/** What a chapter already on Frapp has in its room. */
const LIVED_IN: readonly HouseThing[] = ["rug", "chairs", "mantel", "lamp"];

/**
 * What each thing a new chapter gets puts in its room, in the order they are
 * said: you, its channels, its invite link.
 */
const GETS: readonly (readonly HouseThing[])[] = [
  ["rug"],
  ["chairs"],
  ["mantel", "lamp", "letter"],
];

/**
 * Signing in at a house: across the street for the ways in, up at the door for
 * an email and a code. A digit lights a light over the door, and a wrong code
 * rattles it.
 */
export function houseAtSignIn(
  house: HouseView,
  at: { stage: SignInStage; code: string; wrongCodes: number },
): HouseView {
  return {
    ...house,
    place: at.stage === "ways" ? "street" : "porch",
    digits: at.stage === "code" ? at.code.length : null,
    knocks: at.wrongCodes,
  };
}

/** What is known of a chapter being started, or of one an invite is to. */
export type RoomSoFar = {
  /** Its colour, once one is picked. */
  accent?: string | null;
  name?: string;
  /** Its school, by the name short enough for a pennant. */
  school?: string | null;
  /** Its chapter's own name, "Epsilon Chi". */
  designation?: string | null;
  foundedYear?: number | null;
};

function onTheWall(room: RoomSoFar) {
  const title = room.designation?.trim() ?? "";
  const line = room.foundedYear ? `Est. ${room.foundedYear}` : "";
  return {
    accent: room.accent ?? FRAPP_HOUSE.accent,
    name: room.name?.trim() ?? "",
    school: room.school?.trim() ?? "",
    plaque: title || line ? { title, line } : null,
  };
}

/** The bare room: signed in, with no chapter yet. */
export const BARE_ROOM: HouseView = {
  ...FRAPP_HOUSE,
  place: "room",
  light: LIGHT.bare,
};

/** Your own frame over the fire, as your name is typed. */
export function yourFrame(
  you: { first: string; last: string; photo: string | null },
  waiting = false,
): HouseYou {
  return {
    initials: `${you.first.trim().charAt(0)}${you.last.trim().charAt(0)}`,
    photo: you.photo,
    waiting,
  };
}

/** A chapter being put together: what is known of it goes up on the wall. */
export function roomBeingStarted(
  room: RoomSoFar,
  {
    coloured = false,
    you = null,
    has = 0,
  }: {
    /** Past picking its colour, so the lights are up a little. */
    coloured?: boolean;
    you?: HouseYou | null;
    /** How many of the things it gets are made. */
    has?: number;
  } = {},
): HouseView {
  return {
    ...BARE_ROOM,
    ...onTheWall(room),
    light: coloured ? LIGHT.coloured : LIGHT.bare,
    you,
    things: GETS.slice(0, has).flat(),
  };
}

/** The chapter is on Frapp: every light, and a frame up for each one to come. */
export function roomThatIsReady(
  room: RoomSoFar,
  you: HouseYou | null,
): HouseView {
  return {
    ...roomBeingStarted(room, { you, has: GETS.length }),
    light: LIGHT.open,
    frames: true,
  };
}

/** A chapter's own house from the street, its letters over the door. */
export function chapterOnTheStreet(
  room: RoomSoFar,
  letters: string | null = null,
): HouseView {
  const { accent, name } = onTheWall(room);
  return {
    ...FRAPP_HOUSE,
    accent,
    letters: letters || (name ? chapterInitials(name) : null),
  };
}

/** How many people the drawing has frames for (`FRAME_COUNT`). */
export const WALL_FRAMES = 12;

/**
 * The room of a chapter that is already lived in: an invite's. Its people are
 * on the wall, those with a picture first, since it hasn't a frame for all.
 */
export function roomOfAChapter(
  room: RoomSoFar,
  {
    people = [],
    you = null,
    isIn = false,
  }: {
    people?: HouseView["people"];
    you?: HouseYou | null;
    /** You are one of them now, so every light is on. */
    isIn?: boolean;
  } = {},
): HouseView {
  return {
    ...BARE_ROOM,
    ...onTheWall(room),
    light: isIn ? LIGHT.open : LIGHT.lived,
    things: LIVED_IN,
    frames: true,
    people: [
      ...people.filter(({ photo }) => photo),
      ...people.filter(({ photo }) => !photo),
    ].slice(0, WALL_FRAMES),
    you,
  };
}

/** The dark the words stand on, as light as the room behind it ever makes it. */
const UNDER_WORDS = "#241c18";
/** Small words read on it at this contrast or more. */
const READS = 5.5;

/**
 * The reader's own "@you", drawn as a chat draws a ping of you: its words in
 * the chapter's colour, on a tint of it. A chapter's colour is only a hex
 * before anyone is in it, with no palette to read, so a dark one is lifted
 * until it can be read here.
 */
export function pingOf(accent: string): { ink: string; tint: string } {
  const under = parseHex(UNDER_WORDS)!;
  const own = parseHex(accent) ? accent : FRAPP_HOUSE.accent;
  let ink = own;
  for (let white = 0.1; white < 1; white += 0.1) {
    if (contrastRatio(parseHex(ink)!, under) >= READS) break;
    ink = mixHex(own, "#ffffff", white);
  }
  return { ink, tint: mixHex(UNDER_WORDS, ink, 0.18) };
}
