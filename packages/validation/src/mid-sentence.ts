/**
 * Words that stand on their own ("Most points", "Every Monday"), as they read
 * in the middle of a sentence: "Sorted by most points", "Repeats every
 * Monday". Only the first letter changes, so a name further in keeps its
 * capital. Words that may open with a name or an acronym aren't for this.
 */
export function midSentence(words: string): string {
  return `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}
