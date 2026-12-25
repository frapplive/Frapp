/*
 * The people in the building's drawings. They are made up, like every name on
 * the site, and carry the round initials the app gives someone with no photo.
 */

type Tint = { back: string; front: string; shirt: string };

const TINTS: readonly Tint[] = [
  { back: "#163a44", front: "#5cc6dc", shirt: "#2f7f92" },
  { back: "#2b2548", front: "#a99cf5", shirt: "#6a56c0" },
  { back: "#3a2f12", front: "#f4cb63", shirt: "#c99a2e" },
  { back: "#4a1f33", front: "#f28ab6", shirt: "#b0487a" },
  { back: "#1e3526", front: "#7fdc97", shirt: "#4c9a68" },
  { back: "#48261a", front: "#f2a07a", shirt: "#b8593c" },
];

/** The people who come back from page to page keep one tint; everybody else's comes from their initials. */
const REGULARS: Record<string, number> = {
  AB: 0,
  CH: 0,
  JE: 0,
  JR: 0,
  RS: 0,
  TV: 0,
  DO: 1,
  HG: 1,
  KT: 1,
  LA: 1,
  MH: 1,
  MK: 1,
  NL: 1,
  FN: 2,
  OB: 2,
  PC: 2,
  SW: 2,
  WC: 2,
  GM: 3,
  XC: 3,
  ZR: 3,
  AC: 4,
  EM: 4,
  LS: 4,
  YD: 4,
  BP: 5,
  JP: 5,
  ON: 5,
  PL: 5,
  PR: 5,
  QT: 5,
};

/** What a drawing writes on you, in place of initials. */
export const YOU = "@you";
/** You, as a ping looks in the app. */
const YOUR_TINT: Tint = { back: "#3b2900", front: "#fdc554", shirt: "#c99a2e" };

export function tintFor(who: string): Tint {
  if (who === YOU) return YOUR_TINT;
  const index =
    REGULARS[who] ?? (who.charCodeAt(0) * 3 + who.charCodeAt(1)) % TINTS.length;
  return TINTS[index]!;
}
