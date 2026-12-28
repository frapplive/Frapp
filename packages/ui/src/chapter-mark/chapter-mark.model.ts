import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import { plateOf } from "@repo/theme/paper";

export type ChapterMarkProps = {
  name: string | null | undefined;
  logoUrl?: string | null;
  branding?: Record<string, unknown> | null;
  /**
   * The letters, where the caller already has the ones the chapter shows (a
   * council's list, a sign-up form) rather than its branding.
   */
  text?: string | null;
  /**
   * `base` in a row, `wide` for another chapter's in a list, its letters never
   * cut, `large` at the head of a list or a card, `page` on a page of its own.
   * `fill`: whatever holds it says its size and its corners (a code to scan),
   * and its letters grow with it.
   */
  size?: "base" | "wide" | "large" | "page" | "fill";
  /**
   * `neutral`: another chapter's, listed in this space. The space's own color
   * marks only its own mark and what is selected.
   */
  tone?: "accent" | "neutral";
  /** It stands on a plate of this color, where its own tile would be lost. */
  on?: string;
};

export function chapterMarkDrawn({
  name,
  logoUrl,
  branding,
  text,
  size = "base",
  tone = "accent",
  on,
}: ChapterMarkProps) {
  const mark = chapterMarkFor({ name, logo_url: logoUrl, branding });
  const plate = on ? plateOf(on) : null;
  // `wide` is as wide as its letters: a picture has none, so it stands square.
  const at = size === "wide" && mark.logoUrl ? "base" : size;
  return {
    picture: mark.logoUrl,
    letters: text ?? mark.text,
    /** The letters' own color, where the plate says it. */
    ink: plate?.stub,
    picks: { size: at, tone: plate ? plate.ink : tone },
  } as const;
}

/** A square to set letters in, a hundred across. */
export const ACROSS = 100;
export const MARK_BOX = `0 0 ${ACROSS} ${ACROSS}`;
