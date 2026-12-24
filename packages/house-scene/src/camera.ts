import { clamp, ease, lerp, settle, span, turn } from "./draw/maths";
import type { Stage } from "./draw/stage";
import {
  EYE,
  GLANCE,
  LETTERED,
  MIDDLE,
  ROOM,
  SEAT,
  SIDES,
  SWAY,
  YOU,
  looms,
  type Aside,
} from "./room/place";
import type { Parts } from "./scene-parts";
import { STREET } from "./street/garden";
import { moonOver } from "./street/sky";
import type { HouseFrame } from "./view";

/** The doorstep, just in front of the house, where the open door is all there is to see. */
const STEP = -22;
/** How much of the walk is spent getting to it. */
const TO_THE_STEP = 0.64;
/** When your eye starts up from the door to the wall: late, so you go in through the door and not over it. */
const LOOK_UP = 0.6;
/** How near a member signing back in comes to the doorway: its posts are past the edges of any screen. */
const IN_THE_DOOR = -9;
/** The heights your eye is level with: the door, and the middle of the room's wall. */
const DOOR = 193;
const WALL = 132;
/** How tall the house stands from its flag to its lawn, and where its lawn is, in its own units. */
const HOUSE = { tall: 229, lawn: 184 };
/** The front of the porch, from the point of its gable down to its step, how far it stands out, and the air over it in points. */
const PORCH = { tip: 54, tall: 179, step: 233, z: -18, air: 12 };
/** The top of a chapter's flagpole, how far back it stands, and the air over it in points. */
const FLAG = { top: 12.5, z: 12, air: 8 };
/** From the top of the seal on its gable, with a chapter's letters, down to its step. */
const SEALED = 159;
/** How big the porch is drawn, in the house's units: at least, with the seal or a flag to fit in over it, and at most. */
const UP_CLOSE = { least: 1.25, sealed: 1.1, flagged: 1.18, most: 1.8 };

/**
 * The part of a room's wall that has to fit over the words, and what stands in
 * front of it: down to the fire's hearth, or to the feet of the armchairs. A
 * council's table may run on under the words, but not the card on it.
 */
const TALL = {
  chapter: { bare: 200, chairs: 230 },
  council: { bare: 196, seated: 226, chairs: 250 },
} as const;
/** The biggest the whole wall is drawn, in the house's units. It is what a phone's width allows that decides (`SIDES`). */
const CLOSEST = 1.72;
const FURTHEST = 0.9;
/**
 * When there is too little height for the whole wall, you come up close to
 * what is written on it. This is how big the wall has to be not to: in full
 * view, with something being written on it, and with your card, which is big
 * as it is.
 */
const WORTH = { seen: 0.95, typed: 1.2, seat: 1.1 };
/** Above this line of a council's wall, and up, is its banner: out of the picture when you are at your seat. */
const UNDER_BANNER = 108;

/** Air at the edges of the screen, in points. */
const AIR = 6;
/** The same over what is written on the wall up close, and under it, where the dark over the words has begun. */
const ROUND = { over: 8, under: 10 };
/** How far the dark that the words are read on reaches up over them, in points, at the least. */
export const DUSK = 26;

/** How big something is drawn, the line on the screen your eye is level with, and the line it ends at. */
type Pose = { scale: number; level: number; foot: number };

/**
 * Where you stand and how big things are, so that what matters fills the part
 * of the screen the words leave free: the whole house, the porch while a code
 * is typed, the wall, or what is written on it.
 */
export function aim(parts: Parts): void {
  const { stage, state } = parts;
  const { eye, unit, height } = stage;
  const { walk, porch, dash, left } = state;
  const street = onTheStreet(stage, left.street ?? state.frame);
  const door = atTheDoor(parts, left.porch ?? state.frame);
  const room = inTheRoom(parts);

  // All of the moon or none of it, by the sky there will be where you are
  // going: it goes up as the house comes closer, and not once you are there.
  const pose = porch > 0 ? door : street;
  Object.assign(eye, { x: MIDDLE, y: DOOR, zoom: 1, level: pose.level });
  eye.z = -stage.distanceFor(pose.scale);
  const sky = moonOver(stage, porch > 0 ? 1 : 0, !!state.letters, state.frame);
  state.moon = turn(state.moon, sky.whole, stage.elapsed);

  // You always stand at the same place in the room, and a small screen takes a
  // wider lens. Backing out of the door again to fit the room in would be seen;
  // the lens changes on the way up, while the house is coming closer anyway.
  const lens = room.scale / (CLOSEST * unit);
  const from = -stage.distanceFor(lerp(street.scale, door.scale, porch));
  const steps = ease.inOut(walk);
  eye.zoom = lerp(1, lens, ease.soft(span(walk, 0, TO_THE_STEP)));
  eye.z = pace(walk, from, STEP * lens, EYE);
  eye.y = lerp(DOOR, WALL, ease.soft(span(walk, LOOK_UP, 1)));
  eye.x =
    MIDDLE +
    state.glance * lerp(16, reach(stage), steps) +
    Math.sin(stage.time * 0.35) * lerp(3.4, SWAY, steps) * (1 - porch * 0.6);
  const outside = between(street, door, porch);
  eye.level = lerp(outside.level, room.level, ease.soft(span(walk, 0.34, 1)));
  // Your steps.
  if (walk > 0 && walk < 1)
    eye.level += Math.sin(walk * Math.PI * 7) * 1.6 * Math.sin(walk * Math.PI);
  state.foot = { outside: outside.foot, room: room.foot };

  if (dash > 0) {
    eye.z = closeIn(dash, from, IN_THE_DOOR);
    eye.x = lerp(eye.x, MIDDLE, ease.soft(dash));
    eye.level = lerp(eye.level, height * 0.42, ease.soft(dash));
  }
}

/** How much of the screen is free, from top to bottom, and not yet in the dark over the words. */
const clearIn = (
  { height }: Stage,
  { top, bottom, left }: HouseFrame,
): number =>
  // On a computer the words are at the side.
  Math.max(80, height - bottom - top - (left > 0 ? 0 : DUSK));

/** The whole house, over the words. */
function onTheStreet(stage: Stage, frame: HouseFrame): Pose {
  const clear = clearIn(stage, frame);
  const scale = Math.min(
    1.13 * houseScale(stage.unit, clear),
    // A computer has the whole street in it, to the posts nearest you.
    stage.beside
      ? stage.distanceFor(
          stage.distanceFor((stage.half - AIR) / STREET.half) - STREET.z,
        )
      : Infinity,
  );
  const spare = Math.max(5, (clear - HOUSE.tall * scale) * 0.55);
  const top = frame.top + spare;
  return {
    scale,
    level: top + HOUSE.lawn * scale,
    foot: top + HOUSE.tall * scale,
  };
}

/**
 * Up at the porch. The point of its gable is under the clock and the camera of
 * a phone, never behind them, and so is a chapter's flag, or it is struck. On
 * a screen too short for all of the porch it is the door and the lights over
 * it that stay over the words, and the gable goes out at the top, with all of
 * a chapter's letters on it or none.
 */
function atTheDoor({ stage, state }: Parts, frame: HouseFrame): Pose {
  const { unit, elapsed } = stage;
  const clear = clearIn(stage, frame);
  const pose = (gable: number, tip: number): Pose => {
    const top = frame.top + (clear - (tip + (PORCH.step - DOOR) * gable)) / 2;
    const step = frame.top + clear;
    const level = Math.min(
      Math.max(frame.top, top) + tip,
      step - (PORCH.step - DOOR) * gable,
    );
    return {
      scale: stage.distanceFor(stage.distanceFor(gable) - PORCH.z),
      level,
      foot: level + (PORCH.step - DOOR) * gable,
    };
  };
  const { least, sealed, flagged, most } = UP_CLOSE;
  const seal = clear / SEALED;
  state.sealed = turn(state.sealed, seal >= sealed * unit, elapsed);
  const bare = clamp(
    (clear - PORCH.air) / PORCH.tall,
    least * unit,
    most * unit,
  );
  const gable = state.letters
    ? lerp(bare, Math.min(bare, seal), state.sealed.at)
    : bare;
  const plain = pose(gable, PORCH.air + (DOOR - PORCH.tip) * gable);

  /** From the top of the pole to your eye, with the porch drawn at `size`. */
  const pole = (size: number) =>
    (DOOR - FLAG.top) *
    stage.distanceFor(stage.distanceFor(size) + FLAG.z - PORCH.z);
  const fitting = Math.min(
    ((clear - FLAG.air) * gable) / (pole(gable) + (PORCH.step - DOOR) * gable),
    most * unit,
  );
  state.flies = turn(state.flies, fitting >= flagged * unit, elapsed);
  if (!state.letters) return plain;
  const small = Math.max(fitting, flagged * unit);
  return between(plain, pose(small, FLAG.air + pole(small)), state.flies.at);
}

/** Inside: the whole of the wall fills the space, or you come up close to what is written on it. */
function inTheRoom(parts: Parts): Pose {
  const { stage, state } = parts;
  const { unit, half, elapsed } = stage;
  const { top } = state.frame;
  const clear = clearIn(stage, state.frame);
  const council = state.room === "council";

  const set = ease.soft(state.chairs);
  const tall = council
    ? lerp(
        lerp(TALL.council.bare, TALL.council.seated, state.seated),
        TALL.council.chairs,
        set,
      )
    : lerp(TALL.chapter.bare, TALL.chapter.chairs, set);
  const fits = (clear - 6) / tall;
  const scale = clamp(fits, FURTHEST * unit, wholeWall(stage));
  const spare = Math.max(2, (clear - tall * scale) * 0.45);
  const whole: Pose = {
    scale,
    level: top + (WALL - ROOM.top) * scale + spare,
    foot: top + spare + tall * scale,
  };

  const worth =
    state.atSeat > 0.5 ? WORTH.seat : state.look ? WORTH.typed : WORTH.seen;
  state.close = turn(state.close, fits < worth * unit, elapsed);

  // Your card stands nearer than the wall, and by itself: the banner is over the top of the screen.
  const near = half / SIDES.gone;
  const card = looms(SEAT.z) * near;
  const own: Pose = {
    scale: near,
    level: Math.min(
      top + (clear + state.card * card) / 2 - (SEAT.y - WALL) * card,
      (WALL - UNDER_BANNER) * near,
    ),
    foot: top + clear,
  };
  return between(
    whole,
    between(upClose(parts), own, state.atSeat),
    state.close.at,
  );
}

/**
 * Up close in a short window. All that is written on the wall is in it, whole,
 * between the buttons in its corners: nothing with letters on it is cut by the
 * window's edge. While your name is typed that can come out too small to read,
 * and then your own frame is what there is to see, and the rest makes way.
 */
function upClose({ stage, state }: Parts): Pose {
  const { unit, half, height, elapsed } = stage;
  const { top, bottom, corners = 0 } = state.frame;
  const { over, under } = ROUND;
  const room = Math.max(40, height - bottom - top - over - under);

  /** From `from` to `to` on the wall, and `out` to each side: as big as there is room for, up to `most`. */
  const holding = (from: number, to: number, out: number, most: number) => {
    const scale = Math.min(
      room / (to - from),
      (half - corners - AIR) / out,
      most,
    );
    const high = top + over + (room - (to - from) * scale) * 0.45;
    const level = high + (WALL - from) * scale;
    return { scale, level, foot: level + (to - WALL) * scale };
  };

  state.read = settle(state.read, footOf(state), elapsed);
  const wall = LETTERED[state.room];
  const all = holding(wall.top, state.read.at, wall.half, wholeWall(stage));
  state.alone = turn(
    state.alone,
    state.look === "you" && all.scale < FURTHEST * unit,
    elapsed,
  );
  // As near as your card is, or as far back as the whole wall: in between, what is at the sides is cut in half.
  const near = half / SIDES.gone;
  const yours = holding(YOU.top, YOU.foot, YOU.half, near);
  return between(
    all,
    yours.scale < near
      ? holding(YOU.top, YOU.foot, YOU.half, wholeWall(stage))
      : yours,
    state.alone.at,
  );
}

/** How far down the wall there is something to read, or is about to be. */
function footOf({
  room,
  look,
  school,
  plaque,
  you,
  frames,
}: Parts["state"]): number {
  if (room === "council") return LETTERED.council.name;
  const { name, sides, you: yours, people } = LETTERED.chapter;
  if (frames > 0) return people;
  if (you || look === "you") return yours;
  return school || plaque || look === "wall" ? sides : name;
}

const between = (from: Pose, to: Pose, t: number): Pose => ({
  scale: lerp(from.scale, to.scale, t),
  level: lerp(from.level, to.level, t),
  foot: lerp(from.foot, to.foot, t),
});

/** How far your head follows a mouse in the room: not at all where the walls are the edges of the screen. */
const reach = ({ half, unit }: Stage): number =>
  GLANCE * span(half / unit, 200, 230);

/** The biggest the whole wall is drawn: what stands at its sides has to be all there. */
const wholeWall = (stage: Stage): number =>
  Math.min(
    CLOSEST * stage.unit,
    (stage.half - AIR) / (SIDES.whole + reach(stage) * 1.35),
  );

/**
 * Whether something at the side is all in the picture with the wall as big as
 * it gets. If it isn't, it is left out, but for the side where the words are
 * on a computer: there it goes on behind them, into the dark.
 */
export const inSight = (
  stage: Stage,
  { outer, near }: Aside,
  side: -1 | 1 = 1,
): boolean =>
  (side < 0 && stage.beside) ||
  (outer + SWAY + reach(stage)) * looms(near) * wholeWall(stage) <=
    stage.half - AIR + 0.01;

/** How big the whole house is drawn in the free part of the screen. */
const houseScale = (unit: number, clear: number): number =>
  clamp(clear / 262, 0.4 * unit, unit);

/** How much is seen of the leaves close to your eye: none where the house is drawn small, or up at its door. */
export const leafy = ({ stage, state }: Parts): number => {
  const clear = clearIn(stage, state.left.street ?? state.frame);
  const size = houseScale(stage.unit, clear) / stage.unit;
  return span(size, 0.84, 0.92) * (1 - state.porch);
};

/** The way up to something ahead: it grows at a steady rate, from a slow start. */
const closeIn = (t: number, from: number, to: number): number =>
  from * Math.pow(to / from, 1 - Math.cos((t * Math.PI) / 2));

/** The door grows at a steady rate until you are in it, then you slow down inside. */
function pace(walk: number, from: number, step: number, to: number): number {
  if (walk < TO_THE_STEP) return closeIn(walk / TO_THE_STEP, from, step);
  return lerp(step, to, ease.out((walk - TO_THE_STEP) / (1 - TO_THE_STEP)));
}

/** Whether the room is all round you, with nothing of the street left to see but the wall you are walking through. */
export const isInside = ({ state }: Parts): boolean =>
  state.walk >= TO_THE_STEP;
