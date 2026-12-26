import { lerp } from "../draw/maths";
import type { Parts } from "../scene-parts";

/**
 * A house wakes from left to right, as if the light came along the string from
 * the house next to it: the bulbs on that side of the path, its windows, the
 * glow of its porch, and the bulbs on the other side. This is when the first
 * and the last of each come on, as `SceneState.awake` goes from 0 to 1.
 */
const WAKES = {
  left: [0.01, 0.36],
  windows: [0.35, 0.65],
  porch: [0.5, 0.5],
  right: [0.7, 1],
} as const;

/** Whether a light is on yet, `along` its part of the house from the left, 0 to 1. */
export const isOn = (
  { state }: Parts,
  where: keyof typeof WAKES,
  along = 0,
): boolean => {
  const [first, last] = WAKES[where];
  return state.awake >= lerp(first, last, along);
};
