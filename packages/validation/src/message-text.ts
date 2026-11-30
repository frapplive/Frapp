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

/** An ATX heading's opening `#`s, the space after them, and its text (CommonMark §4.2). */
const HEADING_LINE = /^ {0,3}#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;

/** A code fence's opening or closing line: three or more backticks or tildes. */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * `text` with each heading line's `#` markers taken off, so a title (#6415)
 * reads as its words wherever a message shows as one plain line: a push, a
 * reply quote, a search hit, a list row. `# Rush week` reads `Rush week`.
 *
 * It follows CommonMark's rule for what a heading is, the rule the renderers
 * parse by: up to three spaces, one to six `#`s, then a space or the line's
 * end. So `#general`, `#1` and `\# not a title` keep their `#`, and a line
 * inside a fenced code block is left as typed. A closing run of `#`s
 * (`# Title #`) goes too. Every level is stripped, not only the three that
 * draw as titles: a `####` line renders as its text without the marks.
 *
 * Where it runs: the chat push's preview, and `flattenMessageMarkdown` in
 * `@repo/chat-core/reply-preview`, which every client preview reads.
 */
export function withoutTitleMarkers(text: string): string {
  if (!text.includes("#")) return text;
  let fence: string | null = null;
  return text
    .split("\n")
    .map((line) => {
      const opened = FENCE_LINE.exec(line);
      if (fence !== null) {
        const run = opened?.[1] ?? "";
        if (run[0] === fence[0] && run.length >= fence.length) fence = null;
        return line;
      }
      if (opened) {
        fence = opened[1]!;
        return line;
      }
      const heading = HEADING_LINE.exec(line);
      return heading ? (heading[1] ?? "") : line;
    })
    .join("\n");
}
