"use client";

import { color, startShade, timing } from "@repo/theme/tokens";

const { over, into, line, words } = startShade;

/** `share` of the ground's colour, 0 to 1, for a stop of the fade. */
const ground = (share: number): string =>
  `color-mix(in srgb, ${color.ground} ${share * 100}%, transparent)`;

/** From nothing at its top to all of it, a little way under where the words start. */
const FADE = `linear-gradient(to bottom, ${[
  ground(0),
  `${ground(line * 0.42)} ${over / 2}px`,
  `${ground(line)} ${over}px`,
  `${ground(words)} ${over + into}px`,
].join(", ")})`;

/**
 * The dark under the words as they come to another place, the twin of the
 * phone's `frapp/start/shade.tsx`. A phone's browser moves them all at once,
 * and the house, with the dark that is drawn under them, comes after. Mounted
 * again (`key`) for each move, it is there with them and goes once the house
 * has come. `tall` is how much of the page's foot they take.
 */
export function Shade({ tall }: { tall: number }) {
  return (
    <div
      aria-hidden="true"
      data-testid="start-shade"
      className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:bottom-0 fr:opacity-hidden fr:transition-opacity fr:duration-standard fr:starting:opacity-shown fr:motion-reduce:transition-none"
      style={{
        height: tall + over,
        transitionDelay: `${timing.startShadeHolds}ms`,
        backgroundImage: FADE,
      }}
    />
  );
}
