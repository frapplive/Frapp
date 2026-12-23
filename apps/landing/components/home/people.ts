/*
 * The people in Home's drawings. They are made up, like every name on the
 * site, and carry the round initials the app gives someone with no photo.
 */

type Tint = { back: string; front: string };

const TINTS: readonly Tint[] = [
  { back: "#163a44", front: "#5cc6dc" },
  { back: "#2b2548", front: "#a99cf5" },
  { back: "#3a2f12", front: "#f4cb63" },
  { back: "#4a1f33", front: "#f28ab6" },
  { back: "#1e3526", front: "#7fdc97" },
  { back: "#48261a", front: "#f2a07a" },
];

/** The people who speak keep one tint; everybody else's comes from their initials. */
const SPEAKERS: Record<string, number> = {
  CH: 0,
  TV: 0,
  MK: 1,
  DO: 1,
  NL: 1,
  LA: 1,
  SW: 2,
  GM: 3,
  AC: 4,
  JP: 5,
  PR: 5,
};

export function tintFor(initials: string): Tint {
  const index =
    SPEAKERS[initials] ??
    (initials.charCodeAt(0) * 3 + initials.charCodeAt(1)) % TINTS.length;
  return TINTS[index]!;
}

/** You, as a ping looks in the app. */
export const YOU: Tint = { back: "#3b2900", front: "#fdc554" };
