/** A title's marks at a line's start, as the renderers read one (#6415). */
const TITLE_MARKS = /^#{1,3} /;

/**
 * The composer's text with its last line made a title, or plain again: `# `
 * goes in at the line's start, or the `#`s already there come off. The + sheet's
 * Title row runs it (#6415). The phone's composer doesn't report where the
 * cursor is, so it takes the line being written, the last one: tap Title then
 * type, or type then tap Title. Web's `toggleTitleLine` takes the cursor's line.
 */
export function toggleTitleLine(text: string): string {
  const lineStart = text.lastIndexOf("\n") + 1;
  const line = text.slice(lineStart);
  const marks = TITLE_MARKS.exec(line)?.[0];
  const next = marks ? line.slice(marks.length) : `# ${line}`;
  return text.slice(0, lineStart) + next;
}
