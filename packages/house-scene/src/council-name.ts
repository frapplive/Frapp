/** What each council is called by the people in it. */
const KNOWN = ["IFC", "PHC", "NPHC", "MGC"] as const;
/** The full names, the longer before the one it contains: "National Pan-Hellenic" isn't Panhellenic. */
const NAMES = [
  [/national pan(-\s?|\s)hellenic|national panhellenic council/i, "NPHC"],
  [/multicultural greek/i, "MGC"],
  [/inter-?\s?fraternity/i, "IFC"],
  [/pan-?hellenic/i, "PHC"],
] as const;
const SMALL = new Set(["of", "the", "and", "at", "for", "in", "a", "an", "&"]);
/** A name this long still fits on a small flag as it is. */
const SHORT = 12;

/**
 * A council's name as it goes on a flag. The council everyone knows goes by
 * its usual letters; one that has its own in its name ("Cyprus-Rhodes UGC")
 * by those; a short name is written out; any other is its initials.
 */
export function councilShortName(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-\u2010-\u2015/,.()]+/)
    .filter(Boolean);
  const own = words.filter((word) => /^\p{Lu}{2,5}$/u.test(word));
  const known =
    KNOWN.find((short) => own.includes(short)) ??
    NAMES.find(([full]) => full.test(name))?.[1];
  if (known) return known;
  const last = own[own.length - 1];
  // In a name that is all capitals they say nothing, unless they come last.
  const says = name.length > SHORT && name !== name.toUpperCase();
  if (last && (says || last === words[words.length - 1])) return last;
  if (name.length <= SHORT) return name;
  return words
    .filter((word) => !SMALL.has(word.toLowerCase()))
    .map((word) => [...word][0])
    .join("")
    .toUpperCase()
    .slice(0, 5);
}
