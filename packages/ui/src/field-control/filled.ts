/**
 * What someone types into, wherever it is: the controls' one fill with no
 * outline at rest, its edge in the chapter's color while it is typed in, and
 * in the bad one while something is wrong with it. The edge is always there
 * and clear at rest, so drawing one moves no word. Over the drawn house it
 * stands on a floor that holds its words over a picture that moves.
 *
 * The pointer changes nothing but the cursor: the faint words of an empty
 * field clear 4.5:1 only on the resting fill.
 *
 * Paul, 2026-12-22: "Round and filled on both", for the phone and the web.
 */
export const FILLED = {
  borderWidth: "line",
  borderColor: "clear",
  backgroundColor: "fillControl",
} as const;

/** What changes it. Spread last, so what is wrong shows while it is typed in. */
export const FILLED_VARIANTS = {
  on: ["house"],
  focus: ["typing"],
  wrong: ["page", "house"],
} as const;

export const FILLED_WHEN = {
  on: {
    house: { borderColor: "controlEdge", backgroundColor: "onHouseField" },
  },
  focus: { typing: { borderColor: "accent.text" } },
  wrong: {
    page: { borderColor: "badEdge" },
    // Over a picture a faint edge reads as a field that is switched off.
    house: { borderColor: "bad" },
  },
} as const;

/** The two of them a drawing works out: where it stands, and if it is wrong. */
export const filledPicks = (onHouse: boolean, invalid: boolean) =>
  ({
    on: onHouse ? "house" : undefined,
    wrong: invalid ? (onHouse ? "house" : "page") : undefined,
  }) as const;
