import { notesWithTranscript } from "@repo/validation";

/**
 * A writer's own text and notes written somewhere else, in one text (#8475).
 * `box` holds words the server doesn't, so it stays whole and first; what was
 * added elsewhere goes under it. `from` are the texts the other writer may
 * have built on, newest first. When it only added lines to one of them, they
 * go under `box`; when `box` is the one that only added, its lines go under
 * theirs. Otherwise both texts are kept whole, because a repeated line can be
 * deleted and a lost one can't be brought back.
 */
export function mergeNotes(
  box: string,
  theirs: string,
  from: readonly string[],
): string {
  // Whole lines only: "Dues" didn't grow into "Dues vote" by an addition.
  const addedTo = (grown: string) => {
    const base = from.find((text) => text && grown.startsWith(`${text}\n`));
    return base === undefined ? null : grown.slice(base.length);
  };
  const added = addedTo(theirs);
  if (added !== null) {
    return box.trim() ? `${box.trimEnd()}${added}` : added.replace(/^\n+/, "");
  }
  const mine = addedTo(box);
  return mine === null
    ? notesWithTranscript(box, theirs)
    : `${theirs.trimEnd()}${mine}`;
}
