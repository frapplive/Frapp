import { color } from "../theme";

/**
 * What the phone draws straight on the wash at the top of a screen, in one
 * plain module so the components that draw it and `contrast-pairs.ts`, which
 * measures it, read the same values (#6679).
 */

/**
 * How much of the ground is over the wash at its very top, before the fade
 * takes it the rest of the way down. A floor, so quiet text drawn straight
 * on the wash (a header's chevron, a section's title) clears 4.5:1 even
 * where the colour is strongest: without it `textMuted` measures 4.43:1 at
 * the top, and 2% is the smallest floor that holds 4.5 (4.51:1) over the
 * blobs the phone draws (#6679). `contrast-pairs.ts` measures the wash with
 * this.
 */
export const WASH_FADE_FLOOR = 0.02;

/**
 * How far down the wash holds before it starts to fade, as a fraction of its
 * height: the same 10% web's mask and the reference boards hold. Web has no
 * floor, because no web text sits straight on the wash (its sidebar is
 * glass); the phone's header and section titles do.
 */
export const WASH_FADE_HOLD = 0.1;

/**
 * The ground's fade over the wash, top to bottom: the stops `Wash` draws and
 * `contrast-pairs.ts` measures, so the two can't drift apart.
 */
export const WASH_FADE_STOPS = [
  { offset: 0, opacity: WASH_FADE_FLOOR },
  { offset: WASH_FADE_HOLD, opacity: WASH_FADE_FLOOR },
  { offset: 1, opacity: 1 },
] as const;

/**
 * A section header's words. It sits straight on the wash, so its count is
 * muted, not faint: `textFaint` measured under 4.5:1 there (#6679).
 * `contrast-pairs.ts` measures these.
 */
export const SECTION_HEADER_INK = {
  title: color.textMuted,
  count: color.textMuted,
} as const;

/**
 * What a search field on the wash stands on (`onWash`), under its light.
 * `contrast-pairs.ts` measures its placeholder on this.
 */
export const SEARCH_FLOOR_ON_WASH = color.pane;
