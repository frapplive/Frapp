import { notesWithTranscript } from "@repo/validation";

/**
 * A writer's own text and notes written somewhere else, in one text (#8475).
 * `box` holds words the server doesn't, so it stays whole and first; what was
 * added elsewhere goes under it. `from` are the texts the other writer may
 * have built on, newest first. When it built on none of them, both texts are
 * kept whole, because a repeated line can be deleted and a lost one can't be
 * brought back.
 */
export function mergeNotes(
  box: string,
  theirs: string,
  from: readonly string[],
): string {
  // Whole lines only: "Dues" didn't grow into "Dues vote" by an addition.
  const base = from.find((text) => text && theirs.startsWith(`${text}\n`));
  if (base === undefined) return notesWithTranscript(box, theirs);
  const added = theirs.slice(base.length);
  return box.trim() ? `${box.trimEnd()}${added}` : added.replace(/^\n+/, "");
}
