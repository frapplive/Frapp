/**
 * The chapter's own word for a point (#6531, #7551): a chapter names one
 * point and many on Settings › Chapter profile › Vocabulary ("merit" and
 * "merits"), and every new-tree screen that counts points reads that word.
 * `@repo/hooks`' `usePointWords` reads it from the chapter; the copy in this
 * package and in `@repo/hooks` takes it as an argument, because a constant
 * can't read the chapter. A blank word was already read as the default by
 * `vocab()` (`@repo/org-archetypes`), so these never see one.
 */

export type PointWords = { readonly point: string; readonly points: string };

/**
 * The words a chapter that set none reads, and what legacy screens keep:
 * `@repo/org-archetypes`' own `DEFAULT_POINT_WORDS`, which `point-words.spec.ts`
 * holds this to. Written out rather than imported, so a spec that mocks
 * `@repo/org-archetypes` can still load this package.
 */
export const DEFAULT_POINT_WORDS: PointWords = Object.freeze({
  point: "point",
  points: "points",
});

/** The word for `count` of them: "point" for 1 (or -1), "points" otherwise. */
export function pointWord(count: number, words: PointWords): string {
  return Math.abs(count) === 1 ? words.point : words.points;
}

/** "1 point", "12 merits", "1,200 points": a count in the chapter's own word. */
export function pointsCountOf(count: number, words: PointWords): string {
  return `${count.toLocaleString("en-US")} ${pointWord(count, words)}`;
}

/** A word with its first letter raised: "points" → "Points". */
export function raised(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** The chapter's word as a label or a heading: "Points", "Merits". */
export function pointsTitle(words: PointWords): string {
  return raised(words.points);
}
