/**
 * How much of the ground is over the wash at its very top, before the fade
 * takes it the rest of the way down. A floor, so quiet text drawn straight
 * on the wash (a header's chevron, a section's title) clears 4.5:1 even
 * where the color is strongest: without it `textMuted` measures 4.43:1 at
 * the top, and 2% is the smallest floor that holds 4.5 (4.51:1) over the
 * blobs the phone draws (#6679). `contrast-pairs.ts` measures the wash with
 * this.
 */
const WASH_FADE_FLOOR = 0.02;

/**
 * How far down the wash holds before it starts to fade, as a fraction of its
 * height: the same 10% web's mask and the reference boards hold. Web has no
 * floor, because no web text sits straight on the wash (its sidebar is
 * glass); the phone's header and section titles do.
 */
const WASH_FADE_HOLD = 0.1;

/**
 * The ground's fade over the wash, top to bottom: the stops `Wash` draws and
 * `contrast-pairs.ts` measures, so the two can't drift apart.
 */
export const WASH_FADE_STOPS = [
  { offset: 0, opacity: WASH_FADE_FLOOR },
  { offset: WASH_FADE_HOLD, opacity: WASH_FADE_FLOOR },
  { offset: 1, opacity: 1 },
] as const;
