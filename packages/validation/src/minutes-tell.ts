/**
 * Reads an action item written as "Tell Ryan Ellis that the retreat moved"
 * (or "Inform …", "Notify …", "Let … know …") as a message to send instead
 * of a task (Paul, 2026-12-03). Returns who it is for, as the line names
 * them, and the news itself as a message ("The retreat moved."), or null for
 * any other line.
 *
 * Deliberately narrow, because a line that needs a person must stay a task:
 * "Tell Owen to book the bus" asks Owen to do something, so it is not read,
 * and neither is "Update the website", "Ask …" or "Remind …"
 * (`tellLineAsksToAct`).
 *
 * Where the line has no "that" between the name and the news, the name is
 * the longest of `names` the line starts with (the roster's full names),
 * else the capitalized words that open it, which can take a capitalized
 * first word of the news with them ("Tell Ryan IFC approved it"): pass the
 * names whenever they are known.
 */
export interface TellLineGuess {
  /** Who the line names, as written: "Ryan Ellis", "the brotherhood committee". */
  to: string;
  message: string;
}

const VERB = String.raw`^(?:[Tt]ell|[Ii]nform|[Nn]otify)\s+`;
const LET = String.raw`^[Ll]et\s+`;
// A name ("Ryan Ellis", "#brotherhood"), or a group the line spells out
// ("the brotherhood committee").
const NAME = String.raw`((?:the\s+)?[A-Z#@][\w'’.\-]*(?:\s+[A-Z][\w'’.\-]*){0,2}|the\s+[a-z]+(?:\s+[a-z]+)?\s+(?:committee|channel|chair|board|chapter|exec))`;
const TELL = new RegExp(`${VERB}${NAME}\\s+(?:that\\s+)?(.+)$`);
const LET_KNOW = new RegExp(`${LET}${NAME}\\s+know\\s+(?:that\\s+)?(.+)$`);
const TELL_THAT = new RegExp(
  String.raw`${VERB}((?:\S+\s+){0,3}?\S+)\s+that\s+(.+)$`,
);
const LET_THAT = new RegExp(
  String.raw`${LET}((?:\S+\s+){0,3}?\S+)\s+know\s+(?:that\s+)?(.+)$`,
);

/**
 * True for a line that asks someone to do something rather than only
 * telling them: "Ask …", "Remind …", "Tell Owen to …", "Tell Sam about …".
 * Such a line is never sent as a message, whoever proposed it.
 */
export function tellLineAsksToAct(text: string): boolean {
  const line = text.trim();
  if (/^(?:ask|remind|get|have|make sure|follow up)\b/i.test(line)) return true;
  // The name, then "to" or "about": never a "to" further on in the news
  // ("Tell Ryan the retreat moved to Saturday" only tells).
  return /^(?:[Tt]ell|[Ii]nform|[Nn]otify|[Ll]et)\s+(?:the\s+)?(?:[A-Z#@][\w'’.\-]*\s+){1,3}(?:to|about)\s/.test(
    line,
  );
}

export function tellLineGuess(
  text: string,
  names: readonly string[] = [],
): TellLineGuess | null {
  const line = text.trim().replace(/\s+/g, " ");
  if (tellLineAsksToAct(line)) return null;
  const split = byThat(line) ?? byName(line, names) ?? byPattern(line);
  if (!split) return null;
  const { to, news } = split;
  // "Tell the brotherhood committee to …" asks them to act.
  if (news.length < 3 || /^(?:to|about)\s/i.test(news)) return null;
  const sentence = news.charAt(0).toUpperCase() + news.slice(1);
  return {
    to,
    message: /[.!?]$/.test(sentence) ? sentence : `${sentence}.`,
  };
}

/** "Tell Ryan Ellis that …": the word "that" says where the name ends. */
function byThat(line: string): { to: string; news: string } | null {
  const match = TELL_THAT.exec(line) ?? LET_THAT.exec(line);
  const to = match?.[1]?.trim();
  const news = match?.[2]?.trim();
  if (!to || !news || !/^(?:the\s+)?[A-Z#@]/.test(to)) return null;
  return { to, news };
}

/** The longest known name the line opens with, after its verb. */
function byName(
  line: string,
  names: readonly string[],
): { to: string; news: string } | null {
  const verb = /^(?:[Tt]ell|[Ii]nform|[Nn]otify|[Ll]et)\s+/.exec(line);
  if (!verb) return null;
  const rest = line.slice(verb[0].length);
  const isLet = /^[Ll]et/.test(verb[0]);
  const known = [...names]
    .map((name) => name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .find((name) => rest.toLowerCase().startsWith(`${name.toLowerCase()} `));
  if (!known) return null;
  let news = rest.slice(known.length).trim();
  if (isLet) {
    if (!/^know\s/i.test(news)) return null;
    news = news.replace(/^know\s+/i, "");
  }
  return {
    to: rest.slice(0, known.length),
    news: news.replace(/^that\s+/i, ""),
  };
}

function byPattern(line: string): { to: string; news: string } | null {
  const match = TELL.exec(line) ?? LET_KNOW.exec(line);
  const to = match?.[1]?.trim();
  const news = match?.[2]?.trim();
  return to && news ? { to, news } : null;
}
