import { color } from "@repo/theme/tokens";

/** How dark a photo is made, at a place from its top (0) to its foot (1). */
export type FadeStop = { at: number; dark: number };

/** `share` of a colour, 0 to 1, for a stop of a fade. */
export const shareOf = (of: string, share: number): string =>
  `color-mix(in srgb, ${of} ${share * 100}%, transparent)`;

/**
 * The dark laid over a photo so the words on it read, whatever it is of: the
 * twin of the phone's `ui/photo-fade.tsx`. It fills what it is in, and takes
 * no presses. `into` is the surface a photo that ends in one goes into.
 */
export function PhotoFade({
  stops,
  into = color.ground,
}: {
  stops: readonly FadeStop[];
  into?: string;
}) {
  const fade = `linear-gradient(to bottom, ${stops
    .map(({ at, dark }) => `${shareOf(into, dark)} ${at * 100}%`)
    .join(", ")})`;
  return (
    <span
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:inset-0"
      style={{ backgroundImage: fade }}
    />
  );
}
