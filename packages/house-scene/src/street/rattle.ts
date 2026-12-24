import type { Parts } from "../scene-parts";

/** How far something loose has swung, -1 to 1, as the door is rattled: three times, each less than the last. */
export const rattled = ({ state }: Parts): number =>
  Math.sin((1 - state.knock) * Math.PI * 6) * state.knock;
