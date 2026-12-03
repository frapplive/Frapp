/**
 * Reads an action item written as "Tell Ryan Ellis that the retreat moved"
 * (or "Inform …", "Notify …", "Let … know …") as a message to send instead
 * of a task (Paul, 2026-12-03). Returns who it is for, as the line names
 * them, and the news itself as a message ("The retreat moved."), or null for
 * any other line.
 *
 * Deliberately narrow, because a line that needs a person must stay a task:
 * "Tell Owen to book the bus" asks Owen to do something, so it is not read,
 * and neither is "Update the website", "Ask …" or "Remind …".
 */
export interface TellLineGuess {
  /** Who the line names, as written: "Ryan Ellis", "the brotherhood committee". */
  to: string;
  message: string;
}

// A name ("Ryan Ellis", "#brotherhood"), or a group the line spells out
// ("the brotherhood committee").
const NAME = String.raw`((?:the\s+)?[A-Z#@][\w'’.\-]*(?:\s+[A-Z][\w'’.\-]*){0,2}|the\s+[a-z]+(?:\s+[a-z]+)?\s+(?:committee|channel|chair|board|chapter|exec))`;
const TELL = new RegExp(
  String.raw`^(?:[Tt]ell|[Ii]nform|[Nn]otify)\s+${NAME}\s+(?:that\s+)?(.+)$`,
);
const LET_KNOW = new RegExp(
  String.raw`^[Ll]et\s+${NAME}\s+know\s+(?:that\s+)?(.+)$`,
);

export function tellLineGuess(text: string): TellLineGuess | null {
  const line = text.trim().replace(/\s+/g, " ");
  const match = TELL.exec(line) ?? LET_KNOW.exec(line);
  const to = match?.[1]?.trim();
  const news = match?.[2]?.trim();
  if (!to || !news) return null;
  // "Tell Owen to book the bus" asks Owen to act: that is a task for Owen.
  // "Tell Sam about the dues" doesn't say what to tell them.
  if (/^(?:to|about)\s/i.test(news) || news.length < 3) return null;
  const sentence = news.charAt(0).toUpperCase() + news.slice(1);
  return {
    to,
    message: /[.!?]$/.test(sentence) ? sentence : `${sentence}.`,
  };
}
