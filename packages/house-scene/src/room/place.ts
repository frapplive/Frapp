/** The room behind the door: its walls, and how deep it goes. */
export const ROOM = {
  left: 84,
  right: 276,
  top: 26,
  floor: 222,
  back: 300,
  near: 0,
} as const;

/** The card at your place in a council's room: the top of the table it stands on, and how far in. */
export const SEAT = { y: 184, z: 146 } as const;

/** The middle of the wall, and how far to each side of it the room goes. */
export const MIDDLE = 180;
const HALF = ROOM.right - MIDDLE;

/**
 * What there is to read on the wall you face, with its strings and its rods:
 * from its top down to the foot of each row of it, and how far out it goes. A
 * chapter's is its name, its school and its own name beside each other under
 * that, your frame, and everybody's.
 */
export const LETTERED = {
  chapter: { top: 33, name: 93, sides: 118, you: 150, people: 166, half: 93 },
  council: { top: 41, name: 107, half: 82 },
} as const;
/** Your frame on it, by itself. */
export const YOU = { top: 103.5, foot: 150, half: 19 } as const;

/** How far in you stand. It is always here: what changes is the lens. */
export const EYE = 9.3;

/** How much bigger something is `z` in than it would be on the wall you face. */
export const looms = (z: number): number => (ROOM.back - EYE) / (z - EYE);

/** How far your head moves to each side as you stand there, and how much further after a mouse. */
export const SWAY = 1.6;
export const GLANCE = 11;

/**
 * What stands at the sides. A phone's screen ends not far from the wall you
 * face, so half a chair or a sliver of a window is easily all that is left of
 * one. The rule for all of it: whole with a little air, or not in the picture.
 *
 * `SIDES.whole` is how far out from the middle a thing may come and still be
 * all there with the whole wall in view, and `SIDES.gone` how far out one has
 * to start to be past the edge when you are close up (`camera.ts`). Both are
 * measured on the wall you face. `sides.spec.ts` holds everything below to it.
 */
export const SIDES = { whole: 126, gone: 102 } as const;

/** Anything at the sides: how far out it starts and ends, how near and how far it stands. */
export type Aside = {
  inner: number;
  outer: number;
  near: number;
  far: number;
};

/** The round a window has. */
export const TRIM = 5;
/** Where on the side walls the windows are, going away from you: the furthest first. A phone has room for one. */
export const WINDOWS = [
  [240, 271],
  [190, 221],
  [140, 171],
] as const;
/** The pictures on the wall across from them, the same way. */
export const GALLERY = [
  [244, 275],
  [204, 235],
  [164, 195],
  [124, 155],
] as const;

/** Something hanging on a side wall, from `near` to `far`. */
export const onSideWall = (near: number, far: number): Aside => ({
  inner: HALF,
  outer: HALF,
  near,
  far,
});

/** The armchairs by the fire: where they stand, and their size. */
export const ARMCHAIR = { out: 68, z: 226, size: 0.88 } as const;
/** Rolled out in front of it. */
export const RUG = { half: 66, near: 166, far: 260 } as const;
/** A council's table: its top, half as wide as it is, its near end and its far one. */
export const TABLE = { y: SEAT.y, half: 39, near: 128, far: 270 } as const;
/** Its chairs: the middle of each down one side, the furthest first, and how far out they reach. */
export const CHAIRS = {
  places: [256, 229.5, 203],
  deep: 9,
  inner: 46,
  outer: 70,
} as const;

/** What a room can hold at its sides, apart from what hangs on them. */
export const STANDING: Record<"chapter" | "council", readonly Aside[]> = {
  chapter: [
    {
      inner: ARMCHAIR.out - 18 * ARMCHAIR.size,
      outer: ARMCHAIR.out + 24 * ARMCHAIR.size,
      near: ARMCHAIR.z,
      far: ARMCHAIR.z,
    },
    { inner: 0, outer: RUG.half, near: RUG.near, far: RUG.far },
  ],
  council: [
    { inner: 0, outer: TABLE.half, near: TABLE.near, far: TABLE.far },
    ...CHAIRS.places.map((middle) => ({
      inner: CHAIRS.inner,
      outer: CHAIRS.outer,
      near: middle - CHAIRS.deep,
      far: middle + CHAIRS.deep,
    })),
  ],
};
