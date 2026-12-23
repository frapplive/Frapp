import { clamp, closing, ease, lerp, span } from "./draw/maths";
import type { Stage } from "./draw/stage";
import { ROOM, SEAT } from "./room/place";
import type { Parts } from "./scene-parts";
import type { HouseFrame } from "./view";

/** The doorstep, just in front of the house, where the open door is all there is to see. */
const STEP = -22;
/** How much of the walk is spent getting to it. */
const TO_THE_STEP = 0.64;
/** When your eye starts up from the door to the wall: late, so you go in through the door and not over it. */
const LOOK_UP = 0.6;
/** The heights your eye is level with: the door, and the middle of the room's wall. */
const DOOR = 193;
const WALL = 132;
/** How tall the house stands from its flag to its lawn, and where its lawn is, in its own units. */
const HOUSE = { tall: 229, lawn: 184 };
/** The front of the porch, from the point of its gable down to its step, how far it stands out, and the air over it in points. */
const PORCH = { tip: 54, tall: 179, z: -18, air: 12 };
/** The part of the wall that has to fit over the words: more of it with a table, more again with your seat at it. */
const TALL = { chapter: 172, council: 190, seated: 226 };
/** The biggest the room's wall is drawn, in the house's units, and the least it is drawn while your card is filled in, which has to be read. */
const CLOSEST = 1.72;
const CARD = 1.45;

/** How big something is drawn, and the line on the screen your eye is level with. */
type Pose = { scale: number; level: number };

/**
 * Where you stand and how big things are, so that what matters fills the part
 * of the screen the words leave free: the whole house, the porch while a code
 * is typed, the wall, or the one thing on it being written.
 */
export function aim(parts: Parts): void {
  const { stage, state } = parts;
  const { eye, unit, height } = stage;
  const { walk, porch, dash, left } = state;
  const street = onTheStreet(stage, left.street ?? state.frame);
  const door = atTheDoor(stage, left.porch ?? state.frame);
  const room = inTheRoom(parts);

  // You always stand at the same place in the room, and a small screen takes a
  // wider lens. Backing out of the door again to fit the room in would be seen;
  // the lens changes on the way up, while the house is coming closer anyway.
  const lens = room.scale / (CLOSEST * unit);
  const from = -stage.distanceFor(lerp(street.scale, door.scale, porch));
  const to = ROOM.back - stage.distanceFor(CLOSEST * unit);
  const steps = ease.inOut(walk);
  eye.zoom = lerp(1, lens, ease.soft(span(walk, 0, TO_THE_STEP)));
  eye.z = pace(walk, from, STEP * lens, to);
  eye.y = lerp(DOOR, WALL, ease.soft(span(walk, LOOK_UP, 1)));
  eye.x =
    180 +
    state.glance * lerp(16, 11, steps) +
    Math.sin(stage.time * 0.35) * lerp(3.4, 1.6, steps) * (1 - porch * 0.6);
  eye.level = lerp(
    lerp(street.level, door.level, porch),
    room.level,
    ease.soft(span(walk, 0.34, 1)),
  );
  // Your steps.
  if (walk > 0 && walk < 1)
    eye.level += Math.sin(walk * Math.PI * 7) * 1.6 * Math.sin(walk * Math.PI);

  if (dash > 0) {
    eye.z *= lerp(1, 0.36, dash);
    eye.level = lerp(eye.level, height * 0.42, dash);
  }
}

/** How much of the screen is free, from top to bottom. */
const freeIn = ({ height }: Stage, { top, bottom }: HouseFrame): number =>
  Math.max(90, height - bottom - top);

/** The whole house, over the words. */
function onTheStreet(stage: Stage, frame: HouseFrame): Pose {
  const free = freeIn(stage, frame);
  const scale = 1.13 * houseScale(stage.unit, free);
  const spare = Math.max(10, (free - HOUSE.tall * scale) * 0.55);
  return { scale, level: frame.top + HOUSE.lawn * scale + spare };
}

/**
 * Up at the porch: the point of its gable is under the clock and the camera of
 * a phone, never behind them. Where the words leave too little for all of the
 * porch it is still closer than from the street, and they cover its step.
 */
function atTheDoor(stage: Stage, frame: HouseFrame): Pose {
  const { unit } = stage;
  const free = freeIn(stage, frame) - PORCH.air;
  const gable = clamp(free / PORCH.tall, 1.25 * unit, 1.8 * unit);
  const spare = Math.max(0, free - PORCH.tall * gable) / 2;
  return {
    scale: stage.distanceFor(stage.distanceFor(gable) - PORCH.z),
    level: frame.top + PORCH.air + spare + (DOOR - PORCH.tip) * gable,
  };
}

/** Inside: the wall fills the space, or the eye rests on what is being typed. */
function inTheRoom({ stage, state }: Parts): Pose {
  const { unit } = stage;
  const { top } = state.frame;
  const free = freeIn(stage, state.frame);
  const council = state.room === "council";
  const within = (scale: number, low: number, high: number) =>
    clamp(scale, low * unit, high * unit);
  state.short = council ? clamp((TALL.council * unit - free) / (45 * unit)) : 0;
  // The table and the clock are there or they aren't: half of one is a smudge.
  state.cleared = lerp(
    state.cleared,
    state.short * (1 - state.atSeat) > 0.3 ? 1 : 0,
    closing(stage.elapsed, 10),
  );

  /** As much of the wall as is `tall`, from its top down. */
  const whole = (tall: number): Pose => {
    const scale = within((free - 6) / tall, 1, CLOSEST);
    const spare = Math.max(2, (free - tall * scale) * 0.4);
    return { scale, level: top + (WALL - ROOM.top) * scale + spare };
  };
  /** With what is at `y` on the wall in the middle. */
  const on = (y: number, scale: number): Pose => ({
    scale,
    level: top + free / 2 + (WALL - y) * scale,
  });
  /** Where the whole wall is as big as the one thing on it would be, the eye stays put. */
  const closer = (from: Pose, to: Pose): Pose =>
    between(from, to, ease.soft(span(to.scale / from.scale, 1, 1.3)));

  // Your card stands nearer than the wall, so it is what the words would cover first.
  const card = on(122, CARD * unit);
  const back = stage.distanceFor(CLOSEST * unit);
  const near = back / (back - (ROOM.back - SEAT.z));
  card.level = Math.min(
    card.level,
    top + free - 10 - (SEAT.y - WALL) * card.scale * near,
  );

  const wall = whole(
    council ? lerp(TALL.council, TALL.seated, state.seated) : TALL.chapter,
  );
  const typed = on(state.lookY, within(free / state.lookHeight, 1, 1.5));
  const looking = between(wall, closer(wall, typed), state.look);
  const banner = on(73, within(free / 78, 0.9, 1.4));
  return between(
    between(looking, banner, state.short),
    closer(whole(TALL.seated), card),
    state.atSeat,
  );
}

const between = (from: Pose, to: Pose, t: number): Pose => ({
  scale: lerp(from.scale, to.scale, t),
  level: lerp(from.level, to.level, t),
});

/** How big the whole house is drawn in the free part of the screen. */
const houseScale = (unit: number, free: number): number =>
  clamp(free / 262, 0.74 * unit, unit);

/** How much is seen of the leaves close to your eye: none where the house is drawn small, or up at its door. */
export const leafy = ({ stage, state }: Parts): number => {
  const free = freeIn(stage, state.left.street ?? state.frame);
  const size = houseScale(stage.unit, free) / stage.unit;
  return span(size, 0.84, 0.92) * (1 - state.porch);
};

/** The door grows at a steady rate until you are in it, then you slow down inside. */
function pace(walk: number, from: number, step: number, to: number): number {
  if (walk < TO_THE_STEP)
    return (
      from *
      Math.pow(step / from, 1 - Math.cos(((walk / TO_THE_STEP) * Math.PI) / 2))
    );
  return lerp(step, to, ease.out((walk - TO_THE_STEP) / (1 - TO_THE_STEP)));
}

/** Whether the room is all round you, with nothing of the street left to see but the wall you are walking through. */
export const isInside = ({ state }: Parts): boolean =>
  state.walk >= TO_THE_STEP;
