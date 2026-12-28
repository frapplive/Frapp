/**
 * The Holiday season's flair (#6149, Winston 2026-11-27): a Santa hat on the
 * chapter crest and on each message author's photo, and a holly sprig after
 * each author's name. Drawn glyphs, never emoji (the app draws none), as data
 * `packages/ui/src/flair` draws on both apps.
 *
 * Here and not in `@repo/theme` since #6851: all of that package but its
 * token modules is fenced from the new tree (`spec/ui/cutover.md` § The
 * fence), and these are a season's shapes with their own fixed paints,
 * which both looks draw.
 *
 * It shows from Dec 1 to 26, and during Hanukkah, while the chapter's season
 * switch is on (`holidayFlairOn` in `@repo/validation`), whatever background a
 * channel shows. During Hanukkah (#6521, Winston 2026-12-01) a menorah lit to
 * that night (`hanukkahFlairCandles`) takes the holly's place; the hat stays.
 * It sits beside the text, never behind it, so it changes no contrast.
 */

const HAT_RED = "#C8283A";
const SNOW_WHITE = "#F2F2F2";
const HOLLY_GREEN = "#2E8B57";
const BERRY_RED = "#D3263E";
const MENORAH_SILVER = "#C9D1DC";
const CANDLE_BLUE = "#7FA7F5";
const FLAME_GOLD = "#F5C54A";

/** The season as a conversation wears it, read once for all its rows. */
export type HolidayFlair = {
  /** The season is on for this chapter today. */
  on: boolean;
  /** Lit candles during Hanukkah, else null: holly. */
  candles: number | null;
};

export interface FlairGlyph {
  viewBox: { width: number; height: number };
  paths: readonly { d: string; fill: string }[];
  circles: readonly { cx: number; cy: number; r: number; fill: string }[];
}

/** A Santa hat leaning right, its pompom hanging off the tip. */
export const SANTA_HAT: FlairGlyph = {
  viewBox: { width: 24, height: 20 },
  paths: [
    {
      d: "M3 15 C4.5 8 10 2.5 18.5 4 C16.5 6.5 16 10 17 14.5 Z",
      fill: HAT_RED,
    },
    {
      d: "M2.5 13 H17.5 A2.5 2.5 0 0 1 17.5 18 H2.5 A2.5 2.5 0 0 1 2.5 13 Z",
      fill: SNOW_WHITE,
    },
  ],
  circles: [{ cx: 20.5, cy: 5, r: 2.7, fill: SNOW_WHITE }],
};

/** Two holly leaves and two berries where they meet. */
export const HOLLY_SPRIG: FlairGlyph = {
  viewBox: { width: 20, height: 14 },
  paths: [
    { d: "M1 8 C3.5 3 8 3 10 6.5 C8 10 3.5 11 1 8 Z", fill: HOLLY_GREEN },
    { d: "M19 8 C16.5 3 12 3 10 6.5 C12 10 16.5 11 19 8 Z", fill: HOLLY_GREEN },
  ],
  circles: [
    { cx: 9, cy: 9.2, r: 2.1, fill: BERRY_RED },
    { cx: 11.8, cy: 10.3, r: 1.8, fill: BERRY_RED },
  ],
};

/** The menorah's candle centres, right to left: candles are set from the right, a new one each night. */
const CANDLE_X = [28, 24.5, 21, 17.5, 12.5, 9, 5.5, 2] as const;
const SHAMASH_X = 15;
const CANDLE_W = 1.8;
const ARM_Y = 9;

function rect(x: number, y: number, w: number, h: number): string {
  return `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
}

/** A small teardrop flame whose base sits at (cx, baseY). */
function flame(cx: number, baseY: number): string {
  const top = baseY - 3.2;
  return `M${cx} ${top} C${cx + 1.4} ${top + 1.5} ${cx + 1.2} ${baseY} ${cx} ${baseY} C${cx - 1.2} ${baseY} ${cx - 1.4} ${top + 1.5} ${cx} ${top} Z`;
}

/**
 * A menorah (#6521) holding `candles` lit candles (1 to 8), plus the shamash,
 * the raised helper candle in the middle, always lit. Eight candles sit on a
 * straight bar; the ones not yet lit stand without a flame. A new candle is
 * added from the right each night, so the lit ones are the rightmost.
 */
export function menorahGlyph(candles: number): FlairGlyph {
  const lit = Math.max(0, Math.min(8, Math.round(candles)));
  // Every row in a thread draws the same night's menorah: build each once.
  return (MENORAHS[lit] ??= buildMenorah(lit));
}

const MENORAHS: FlairGlyph[] = [];

function buildMenorah(lit: number): FlairGlyph {
  const paths: { d: string; fill: string }[] = [
    // Foot, stem and the bar the candles stand on.
    { d: rect(11, 16.6, 8, 1.4), fill: MENORAH_SILVER },
    { d: rect(14.3, ARM_Y, 1.4, 7.8), fill: MENORAH_SILVER },
    { d: rect(1, ARM_Y, 28, 1.3), fill: MENORAH_SILVER },
    // The shamash, raised above the rest, and its flame.
    {
      d: rect(SHAMASH_X - CANDLE_W / 2, 3.6, CANDLE_W, ARM_Y - 3.6),
      fill: CANDLE_BLUE,
    },
    { d: flame(SHAMASH_X, 3.3), fill: FLAME_GOLD },
  ];
  CANDLE_X.forEach((x, i) => {
    paths.push({
      d: rect(x - CANDLE_W / 2, 5.4, CANDLE_W, ARM_Y - 5.4),
      fill: CANDLE_BLUE,
    });
    if (i < lit) paths.push({ d: flame(x, 5.1), fill: FLAME_GOLD });
  });
  return { viewBox: { width: 30, height: 18 }, paths, circles: [] };
}
