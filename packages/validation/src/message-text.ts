/**
 * U+FFFC OBJECT REPLACEMENT CHARACTER: the placeholder a rich text view puts
 * where an inline object sits (an image, a sticker, a Genmoji). In plain text
 * there is no object behind it, so every surface draws it as a broken box,
 * which Chrome labels "OBJ" (#4346, a tester's notification list).
 *
 * Nothing in Frapp writes it. It arrives inside text a member typed, most
 * likely from a phone keyboard whose object the text box couldn't hold.
 *
 * Each one becomes a space rather than nothing, so the words either side stay
 * apart: `hi￼@Alice` would otherwise read `hi@Alice`, which the mention
 * tokenizer takes for an email address, and Alice would silently not be
 * mentioned.
 *
 * Where it runs: `ChatService` before a message is saved or edited (every
 * sender, the server's own cards included), the chat push's preview, and the
 * clients wherever they show text stored before that.
 */
const OBJECT_REPLACEMENT = /￼/g;

/** `text` with each object replacement character turned into a space. */
export function withoutObjectReplacement(text: string): string {
  return text.includes("￼") ? text.replace(OBJECT_REPLACEMENT, " ") : text;
}

/** A code fence's opening or closing line: three or more backticks or tildes. */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;

const isBlank = (char: string | undefined) => char === " " || char === "\t";

/** A line read as a heading, CommonMark's ATX rule (§4.2). */
export interface HeadingLine {
  /** How many `#`s open it, 1 to 6. Chat draws 1 to 3 as titles (#6415). */
  level: number;
  /** The characters before its text: the indent, the `#`s and the blanks after them. */
  opening: number;
  /** Its text, without a closing run of `#`s or the blanks around it. */
  text: string;
}

/**
 * `line` as a heading, or `null` when it isn't one: up to three spaces, one
 * to six `#`s, then a space, a tab or the line's end. So `#general`, `#1`
 * and `\# x` aren't headings, and neither is a line indented four spaces
 * (code). The renderers parse by the same rule.
 *
 * Read by hand, in one pass, rather than with a regex: a pattern with a lazy
 * text group between two runs of blanks backtracks cubically on a `#` and a
 * long run of spaces, and this runs on the server for every chat push.
 */
export function readHeadingLine(line: string): HeadingLine | null {
  let at = 0;
  while (at < 3 && line[at] === " ") at += 1;
  const hashes = at;
  while (line[at] === "#") at += 1;
  const level = at - hashes;
  if (level < 1 || level > 6) return null;
  if (at < line.length && !isBlank(line[at])) return null;
  while (isBlank(line[at])) at += 1;
  const opening = at;
  let end = line.length;
  while (end > opening && isBlank(line[end - 1])) end -= 1;
  // A closing run of `#`s counts only after a blank, or as the whole text.
  let close = end;
  while (close > opening && line[close - 1] === "#") close -= 1;
  if (close < end && (close === opening || isBlank(line[close - 1]))) {
    end = close;
    while (end > opening && isBlank(line[end - 1])) end -= 1;
  }
  return { level, opening, text: line.slice(opening, end) };
}

/**
 * What the Title control does to a line (#6415), as the characters to take
 * off its start and the ones to put there. `level` is the size asked for, 1
 * (`#`, the default) to 3: a line already that title goes plain, and any other
 * line, another title size or a deeper heading (`####`, drawn as plain text)
 * included, becomes that title. Web's editor and the phone's composer both
 * apply it, so the two agree on every line.
 */
export function titleToggleEdit(
  line: string,
  level: 1 | 2 | 3 = 1,
): { remove: number; insert: string } {
  const heading = readHeadingLine(line);
  if (heading?.level === level) return { remove: heading.opening, insert: "" };
  return { remove: heading?.opening ?? 0, insert: `${"#".repeat(level)} ` };
}

/**
 * `text` with each heading line's `#` markers taken off, so a title (#6415)
 * reads as its words wherever a message shows as one plain line: a push, a
 * reply quote, a search hit, a list row. `# Rush week` reads `Rush week`.
 *
 * A heading is `readHeadingLine`'s, and a line inside a fenced code block is
 * left as typed. A closing run of `#`s (`# Title #`) goes too. Every level is
 * stripped, not only the three that draw as titles: a `####` line renders as
 * its text without the marks.
 *
 * Where it runs: the chat push's preview, and `flattenMessageMarkdown` in
 * `@repo/chat-core/reply-preview`, which every client preview reads.
 */
export function withoutTitleMarkers(text: string): string {
  if (!text.includes("#")) return text;
  let fence: string | null = null;
  // Split keeping each line ending as typed, `\r` and `\r\n` included.
  const parts = text.split(/(\r\n|\r|\n)/);
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i]!;
    const opened = FENCE_LINE.exec(line);
    if (fence !== null) {
      const run = opened?.[1] ?? "";
      if (run[0] === fence[0] && run.length >= fence.length) fence = null;
      continue;
    }
    if (opened) {
      fence = opened[1]!;
      continue;
    }
    const heading = readHeadingLine(line);
    if (heading) parts[i] = heading.text;
  }
  return parts.join("");
}
