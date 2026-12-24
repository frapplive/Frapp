import { FOUNDED_YEAR_MIN } from '@repo/validation';
import { asString } from './json-guards';

/**
 * What hangs on the wall of the room an invited person sees before they join:
 * the chapter's plaque ("Epsilon Chi" over "Est. 1919") and its school's
 * pennant. Facts about the chapter, never about its people.
 */
export interface ChapterPlaque {
  /** `branding.designation`, or null when the chapter has set none. */
  designation: string | null;
  /** The year in `branding.founded_at` ({@link foundedYearOf}), or null. */
  founded_year: number | null;
  /** `branding.school_short`, or null when the chapter has set none. */
  school_short: string | null;
}

/**
 * The year a stored `founded_at` names. Every writer today stores a whole
 * year (`BrandingDto`), but the column is loose `jsonb`, so a date or a year
 * kept as text reads by its first four-digit number. Null for anything with
 * no year in it, or one before {@link FOUNDED_YEAR_MIN}.
 */
function foundedYearOf(foundedAt: unknown): number | null {
  if (typeof foundedAt !== 'number' && typeof foundedAt !== 'string') {
    return null;
  }
  const digits = /(?<!\d)\d{4}(?!\d)/.exec(String(foundedAt))?.[0];
  const year = digits ? Number(digits) : null;
  return year !== null && year >= FOUNDED_YEAR_MIN ? year : null;
}

/**
 * The most characters of either name the card sends. Settings puts no cap on
 * them, and anyone with a link reads the card without signing in. Longer than
 * any real chapter's or school's.
 */
export const PLAQUE_TEXT_MAX_LENGTH = 60;

/** Cut by code point, so a cut never leaves half a character. */
function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cut = Array.from(value.trim()).slice(0, PLAQUE_TEXT_MAX_LENGTH);
  return asString(cut.join('').trimEnd());
}

/** Read key by key, so one malformed value never blanks the others. */
export function chapterPlaque(
  branding: Record<string, unknown> | null | undefined,
): ChapterPlaque {
  return {
    designation: text(branding?.designation),
    founded_year: foundedYearOf(branding?.founded_at),
    school_short: text(branding?.school_short),
  };
}
