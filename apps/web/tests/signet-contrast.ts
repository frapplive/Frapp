import { applyAlpha, contrastRatio, parseHex } from "@repo/color";
import {
  CHAPTER_SEED_CORPUS,
  deriveChapterPalette,
  legacyAccentSemanticVars,
  withLegacyPaletteKeys,
} from "@repo/chapter-theme";
import { signetDarkTokens } from "@repo/theme/signet";

/**
 * What `components/ui/focus-contrast.spec.ts` measures the legacy focus rings
 * with. It goes with them.
 */

/**
 * Every distinct color the chapter directory seed has carried, plus the house
 * default: the one list the engine's own suite and both looks' guards read.
 */
export const SEEDS = CHAPTER_SEED_CORPUS;

/** Read from the token source, so the guard measures the values that ship. */
export const SURFACE = signetDarkTokens.color.surface;

/** WCAG's floor for what isn't text. */
export const AA_NON_TEXT = 3;

export const ratio = (fg: string, bg: string) =>
  contrastRatio(parseHex(fg)!, parseHex(bg)!);

/** A hue at an alpha, composited over the surface it lands on. */
export const tint = (hue: string, over: string, alpha: number) =>
  applyAlpha(hue, alpha, over);

const rolesBySeed = new Map<string, Record<string, string>>();

/**
 * Memoized: a seed whose scale fails the engine's floors runs the generator
 * once per candidate, and the spec walks the whole corpus many times. Callers
 * must not mutate the result.
 */
export function accentRolesFor(seed: string) {
  let roles = rolesBySeed.get(seed);
  if (!roles) {
    roles = legacyAccentSemanticVars(
      withLegacyPaletteKeys(deriveChapterPalette(seed).palette),
    );
    rolesBySeed.set(seed, roles);
  }
  return roles;
}
