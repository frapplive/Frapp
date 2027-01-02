import { escapeRegExp } from "@repo/validation";
import {
  EMAIL,
  ID_NUMBER,
  firstAndLast,
  type RosterName,
} from "./suggest-boxes";

/** What stands between the words of a name in a file name. */
const GAP = "[\\s_.,-]+";

/**
 * Words on their way to the upload AI, without the chapter's own names, emails
 * and student numbers: a file named "Doe_Jane_exam2.pdf", or the first lines
 * of a Word file, which has no boxes to hold them back.
 */
export function leaveOutNames(
  text: string,
  names: readonly RosterName[],
): string {
  let left = text.replace(EMAIL, " ").replace(ID_NUMBER, " ");
  const low = left.toLowerCase();
  for (const name of names) {
    const parts = firstAndLast(name);
    if (!parts || !low.includes(parts.last.toLowerCase())) continue;
    const first = escapeRegExp(parts.first);
    const last = escapeRegExp(parts.last);
    left = left.replace(
      new RegExp(
        `(?<!\\p{L})(?:${first}(?:${GAP}\\p{L}+)?${GAP}${last}|${last}${GAP}${first})(?!\\p{L})`,
        "giu",
      ),
      " ",
    );
  }
  return left.replace(/[^\S\n]{2,}/g, " ").trim();
}
