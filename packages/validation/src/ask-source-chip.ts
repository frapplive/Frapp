import { formatAiAnswerDate } from "./ai-copy";
import { askSourceMetaLine, type AskAnswer, type AskSource } from "./ask";
import { DEFAULT_POINT_WORDS, type PointWords } from "./point-words";

/**
 * What a source under an Ask answer reads (#4904, Paul 2026-11-13: a quoted
 * message should say whose it is and when). One rule for web and the phone.
 *
 * A chat source that names its author reads "Ana Ruiz in #general", the way
 * Slack's and Discord's search results lead a message with who said it. Every
 * other source, and a chat source from a server that sends no author, reads
 * as its title. Its kind is its sign's to show, and `meta`'s to say.
 */
export interface AskSourceChip {
  name: string;
  /** What part of it: "New business". */
  part: string | null;
  /** The day it is from, written out; null for what was read just now. */
  when: string | null;
  /** Kind, place and date, for the tooltip and a screen reader. */
  meta: string;
}

export function askSourceChip(
  source: AskSource,
  words: PointWords = DEFAULT_POINT_WORDS,
  now: Date = new Date(),
): AskSourceChip {
  const author = source.author?.trim();
  return {
    name: author ? `${author} in ${source.title}` : source.title,
    part: source.detail,
    when: source.date ? formatAiAnswerDate(source.date, now) : null,
    meta: askSourceMetaLine(source, words),
  };
}

/**
 * What a message said, for its row in an answer's list: the words the answer
 * found in it. Every other source names its part (`part`).
 */
export function askSourceSaid(
  { author }: Pick<AskSource, "author">,
  index: number,
  citations: AskAnswer["citations"],
): string | null {
  if (!author) return null;
  return (
    citations.find(({ source }) => source === index)?.quote?.trim() || null
  );
}
