import { color } from "@repo/theme/tokens";
import type { PhotoFadeProps } from "./photo-fade.model";

/** `share` of a color, 0 to 1, for a stop of a fade. */
export const shareOf = (of: string, share: number): string =>
  `color-mix(in srgb, ${of} ${share * 100}%, transparent)`;

/**
 * The dark laid over a photo so the words on it read, whatever it is of. It
 * fills what it is in, and takes no presses.
 */
export function PhotoFade({ stops, into = "ground" }: PhotoFadeProps) {
  const fade = `linear-gradient(to bottom, ${stops
    .map(({ at, dark }) => `${shareOf(color[into], dark)} ${at * 100}%`)
    .join(", ")})`;
  return (
    <span
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:inset-0"
      style={{ backgroundImage: fade }}
    />
  );
}
