/**
 * What something is, in a word printed small on its paper: "Required",
 * "10 points". Its ink never says it alone.
 */
export type PaperLabel = { word: string; ink: "good" | "bad" | "plain" };

const plain = (word: string): PaperLabel => ({ word, ink: "plain" });

/** The words there are to print, each in the plain ink. */
export const plainLabels = (
  words: readonly (string | 0 | null | undefined | false)[],
): PaperLabel[] =>
  words.filter((word) => !!word).map((word) => plain(word as string));
