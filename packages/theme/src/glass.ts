import { parseHex } from "@repo/color";

/**
 * `#RRGGBB` (or `#RGB`) at `alpha`, as an `rgba()`.
 *
 * The phone's `tint()` delegates here, and some of its callers pass a chapter
 * accent read out of a `jsonb` palette. A value `parseHex` does not accept
 * (blank, not a colour, or an 8-digit `#RRGGBBAA` whose own alpha this would
 * otherwise drop) paints nothing rather than `rgba(NaN,NaN,NaN,…)`, which is
 * not a colour and fails with no error (#1640).
 */
export function glassFill(surfaceHex: string, alpha: number): string {
  const rgb = parseHex(surfaceHex);
  if (!rgb) return "transparent";
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
}
