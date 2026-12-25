import { mixHex, parseHex, relativeLuminance } from "@repo/color";
import { INK, INK_LIGHT } from "@repo/theme/ink";

/** Frapp's gold and the evening round the house, as paper. */
export const PAPER = {
  ground: "#0b0a0d",
  gold: "#ddb844",
  goldInk: "#292109",
  goldDark: "#8a6a22",
  warm: "#ffdf9b",
  warmLow: "#e2a04a",
  cream: "#efe0c4",
  card: "#f3e7cf",
  ink: INK,
  inkLight: INK_LIGHT,
  night: "#120818",
  shadow: "#07040d",
  trim: "#c3b4d0",
  trimDark: "#9c8cb0",
  trimLight: "#d6c9dc",
  roof: "#241b3a",
  wall: "#372b59",
  wallLow: "#2f2450",
  iron: "#1c1430",
  wire: "#120c1e",
  pole: "#d9b45a",
  frameDark: "#231b38",
} as const;

/** `hex` at `alpha`, as a canvas paint. */
export function fade(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex) ?? { r: 0, g: 0, b: 0 };
  return `rgba(${r},${g},${b},${alpha})`;
}

const luminance = (hex: string): number =>
  relativeLuminance(parseHex(hex) ?? { r: 0, g: 0, b: 0 });

/** Ink that reads on `hex`. */
export const inkOn = (hex: string): string =>
  luminance(hex) > 0.26 ? PAPER.ink : PAPER.inkLight;

/** The chapter's colour as paper, `shade` toward cream (over 0) or night (under). */
export type Tone = (shade: number) => string;

/**
 * Paper needs a little light in it: the darkest colours are lifted, so a navy
 * or a black chapter still reads on a dim wall.
 */
export function toneOf(accent: string): Tone {
  const light = luminance(accent);
  const base =
    light < 0.12 ? mixHex(accent, "#ffffff", (0.12 - light) * 1.5) : accent;
  const made = new Map<number, string>();
  return (shade) => {
    let hex = made.get(shade);
    if (hex === undefined) {
      hex =
        shade > 0
          ? mixHex(base, "#fff4e0", shade)
          : shade < 0
            ? mixHex(base, PAPER.night, -shade)
            : base;
      made.set(shade, hex);
    }
    return hex;
  };
}
