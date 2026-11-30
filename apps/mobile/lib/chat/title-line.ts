import { titleToggleEdit } from "@repo/validation";

/**
 * The composer's text with its last line made a title, or plain again, by
 * the rule web's editor applies too (`titleToggleEdit` in `@repo/validation`):
 * `# ` goes in at the line's start, or a title's `#`s come off. The + sheet's
 * Title row runs it (#6415). The phone's composer doesn't report where the
 * cursor is, so it takes the line being written, the last one: tap Title then
 * type, or type then tap Title. Web's `toggleTitleLine` takes the cursor's line.
 */
export function toggleTitleLine(text: string): string {
  const lineStart = text.lastIndexOf("\n") + 1;
  const line = text.slice(lineStart);
  const { remove, insert } = titleToggleEdit(line);
  return text.slice(0, lineStart) + insert + line.slice(remove);
}
