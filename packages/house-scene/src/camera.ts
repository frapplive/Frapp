import { clamp, closing, ease, lerp, span } from "./draw/maths";
import { ROOM, SEAT } from "./room/place";
import type { Parts } from "./scene-parts";

/** The doorstep, just in front of the house. */
const STEP = -22;
/** How much of the walk is spent getting to it, and when the doorway is behind you. */
const TO_THE_STEP = 0.64;
const THROUGH = 0.72;
/** The heights your eye is level with: the door, and the middle of the room's wall. */
const DOOR = 193;
const WALL = 132;
/** How tall the house stands from its flag to its lawn, and where its lawn is, in its own units. */
const HOUSE = { tall: 229, lawn: 184 };
/** The part of the wall that has to fit over the words: more of it with a table, more again with your seat at it. */
const TALL = { chapter: 172, council: 190, seated: 226 };

/**
 * Where you stand and how big things are, so that what matters fills the part
 * of the screen the words leave free: the whole house, the porch while a code
 * is typed, the wall, or the one thing on it being written.
 */
export function aim({ stage, state }: Parts): void {
  const { eye, unit, height } = stage;
  const { walk, porch, frame, room, dash, atSeat } = state;
  const { top } = frame;
  const free = Math.max(90, height - frame.bottom - top);
  const within = (scale: number, low: number, high: number) =>
    clamp(scale, low * unit, high * unit);
  state.short =
    room === "council" && walk > 0.99
      ? clamp((190 * unit - free) / (45 * unit))
      : 0;
  const snug = state.short * (1 - atSeat);
  // The table and the clock are there or they aren't: half of one is a smudge.
  state.cleared = lerp(
    state.cleared,
    snug > 0.3 ? 1 : 0,
    closing(stage.elapsed, 10),
  );

  // Outside: the whole house over the words, or up at the porch.
  const whole = 1.13 * houseScale(stage.unit, free);
  const close = within(free / 126, 1.05, 2.1);
  const streetZ = -stage.distanceFor(lerp(whole, close, porch));
  const streetLevel = lerp(
    top + HOUSE.lawn * whole + Math.max(10, (free - HOUSE.tall * whole) * 0.55),
    top + free / 2 + (DOOR - 160) * close,
    porch,
  );

  // Inside: the wall fills the space, or the eye rests on what is being typed.
  const tall =
    room === "chapter" ? TALL.chapter : state.seat ? TALL.seated : TALL.council;
  const wall = within((free - 6) / tall, 1, 1.72);
  const detail = Math.max(
    wall,
    lerp(
      within(free / state.lookHeight, 1, 1.5),
      within(free / 78, 0.9, 1.4),
      snug,
    ),
  );
  // Where the whole wall is as big as the one thing on it would be, the eye stays put.
  const closer = clamp((detail / wall - 1) / 0.12);
  const looking = Math.max(state.look * closer, snug);
  const inside = lerp(wall, detail, looking);
  let roomLevel = lerp(
    top + (WALL - ROOM.top) * wall + Math.max(2, (free - tall * wall) * 0.4),
    top + free / 2 + (WALL - lerp(state.lookY, 73, snug)) * inside,
    looking,
  );
  // Your card stands nearer than the wall, so it is what the words would cover first.
  const lens = stage.distanceFor(inside);
  const card = (inside * lens) / (lens - (ROOM.back - SEAT.z));
  const lowest = top + free - 10 - (SEAT.y - WALL) * card;
  if (lowest < roomLevel) roomLevel = lerp(roomLevel, lowest, atSeat);

  const steps = ease.inOut(walk);
  eye.z = pace(walk, streetZ, ROOM.back - stage.distanceFor(inside));
  eye.y = lerp(DOOR, WALL, ease.soft(span(walk, 0.42, 1)));
  eye.x =
    180 +
    state.glance * lerp(16, 11, steps) +
    Math.sin(stage.time * 0.35) * lerp(3.4, 1.6, steps) * (1 - porch * 0.6);
  eye.level = lerp(streetLevel, roomLevel, ease.soft(span(walk, 0.34, 1)));
  // Your steps.
  if (walk > 0 && walk < 1)
    eye.level += Math.sin(walk * Math.PI * 7) * 1.6 * Math.sin(walk * Math.PI);

  if (dash > 0) {
    eye.z *= lerp(1, 0.36, dash);
    eye.level = lerp(eye.level, height * 0.42, dash);
  }
}

/** How big the whole house is drawn in the free part of the screen. */
const houseScale = (unit: number, free: number): number =>
  clamp(free / 262, 0.74 * unit, unit);

/** Whether the house is drawn small, which leaves no room for leaves round it. */
export const isSmall = ({ stage, state: { frame } }: Parts): boolean =>
  houseScale(
    stage.unit,
    Math.max(90, stage.height - frame.bottom - frame.top),
  ) <
  0.88 * stage.unit;

/** The door grows at a steady rate until you are in it, then you slow down inside. */
function pace(walk: number, from: number, to: number): number {
  if (walk < TO_THE_STEP)
    return (
      from *
      Math.pow(STEP / from, 1 - Math.cos(((walk / TO_THE_STEP) * Math.PI) / 2))
    );
  return lerp(STEP, to, ease.out((walk - TO_THE_STEP) / (1 - TO_THE_STEP)));
}

/** Whether the room is all round you, with nothing of the street left to see. */
export const isInside = ({ state }: Parts): boolean =>
  state.walk >= TO_THE_STEP;

/** How much of the doorway is still in front of you: 1 on the step, 0 once you are through. */
export const doorway = ({ state }: Parts): number =>
  1 - ease.soft(span(state.walk, TO_THE_STEP, THROUGH));
