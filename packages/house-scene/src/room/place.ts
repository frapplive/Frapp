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
