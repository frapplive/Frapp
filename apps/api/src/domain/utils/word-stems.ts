/**
 * The words of a file's name to look it up by, lowercase, each cut to its
 * stem and named once: two or more letters or digits, a plural's last s
 * dropped ("rosters" finds "Fall Roster").
 */
export function wordStems(text: string): string[] {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).map(
    (word) =>
      word.length > 4 && word.endsWith('s') && !word.endsWith('ss')
        ? word.slice(0, -1)
        : word,
  );
  return [...new Set(words)];
}
