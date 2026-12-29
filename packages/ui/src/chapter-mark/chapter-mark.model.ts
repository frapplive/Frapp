import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import { plateOf, UNCOLORED } from "@repo/theme/paper";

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
   * cut, `small` for one of several in a row, `large` at the head of a list or
   * a card, `page` on a page of its own. `fill`: whatever holds it says its
   * size and its corners (a code to scan), and its letters grow with it.
   * `bare`: letters alone, on the bright end of its own card (`on`).
   */
  size?: "base" | "small" | "wide" | "large" | "page" | "fill" | "bare";
  /**
   * `neutral`: another space's, whose color isn't known here. The space's own
   * color marks only its own mark and what is selected.
   */
  tone?: "accent" | "neutral";
  /** Another chapter's own color, which its tile is cut from. */
  color?: string | null;
  /** It stands on a plate of this color, where its own tile would be lost. */
  on?: string;
};

/** A chapter as a council's lists have it: its name, letters and color. */
export type MarkedChapter = {
  name: string;
  mark_text: string | null;
  /** `null` once it has left, so its color isn't known here. */
  color: string | null;
};

/** What a chapter's mark says, to draw it on a tile of its own. */
export const markOf = ({ name, mark_text, color }: MarkedChapter) =>
  ({ name, text: mark_text, color, tone: "neutral" }) as const;

export function chapterMarkDrawn({
  name,
  logoUrl,
  branding,
  text,
  size = "base",
  tone = "accent",
  color,
  on,
}: ChapterMarkProps) {
  const mark = chapterMarkFor({ name, logo_url: logoUrl, branding });
  const bare = size === "bare";
  const plate = on ? plateOf(on) : null;
  const own = !plate && color ? plateOf(color) : null;
  // `wide` is as wide as its letters: a picture has none, so it stands square.
  const at = size === "wide" && mark.logoUrl ? "base" : size;
  return {
    picture: mark.logoUrl,
    letters: text ?? mark.text,
    /** The letters' own color, where the plate says it. */
    ink: bare ? undefined : plate?.stub,
    /** What its tile is cut from, where that is its own color. */
    cut: own?.stub,
    picks: {
      size: at,
      tone: own || bare ? undefined : plate ? plate.ink : tone,
      ink: own?.ink ?? (bare ? plate?.ink : undefined),
    },
  } as const;
}

/** A chapter's letters, and the two ends of what is cut from its color. */
export const chapterPlate = ({ name, mark_text, color }: MarkedChapter) => ({
  letters: chapterMarkDrawn({ name, text: mark_text }).letters,
  ...plateOf(color ?? UNCOLORED),
});

/** A square to set letters in, a hundred across. */
export const ACROSS = 100;
export const MARK_BOX = `0 0 ${ACROSS} ${ACROSS}`;
