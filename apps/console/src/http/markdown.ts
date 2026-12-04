/**
 * An issue's or a comment's Markdown as HTML, for the console's own pages.
 *
 * Whatever is written on a public tracker is text anyone could have typed,
 * so this builds its HTML from nothing but escaped text and a fixed set of
 * tags: no tag, attribute or script in the source is ever passed through.
 * It covers what issues here use (headings, lists and task lists, code,
 * quotes, tables, links, emphasis) and shows anything else as the plain
 * text it is.
 */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

// Two private-use characters mark where a finished piece of HTML goes back in. `markdown` removes them from the source first.
const OPEN = "\uE000";
const CLOSE = "\uE001";
const HELD = /\uE000(\d+)\uE001/g;

/**
 * Only a web address or a place on this page is made into a link, and never
 * one that took in the mark of a held piece: putting that piece back would
 * write its HTML inside this link's address.
 */
const safeHref = (href: string) => (/^(https?:\/\/|#)/i.test(href) && !/[\uE000\uE001]/.test(href) ? href : null);

const link = (href: string, text: string) => {
  const safe = safeHref(href);
  return safe ? `<a href="${escape(safe)}" rel="noreferrer">${text}</a>` : text;
};

// An address may hold one pair of brackets of its own, as an encyclopedia's often does.
const ADDRESS = String.raw`\(((?:[^()\s\uE000\uE001]|\([^()\s\uE000\uE001]*\))+)(?:\s+"[^"]*")?\)`;
const IMAGE = new RegExp(String.raw`!\[([^\]]*)\]` + ADDRESS, "g");
const LINK = new RegExp(String.raw`\[([^\]]+)\]` + ADDRESS, "g");

/** A line longer than this is shown as the plain text it is: emphasis on one that long is no one's writing. */
const MAX_INLINE = 4_000;

/**
 * One line's worth of inline Markdown. Code spans are lifted out first, so
 * nothing inside one is read as emphasis or a link, and put back escaped.
 * A link's label is read the same way, into the same list of held pieces,
 * except that nothing in a label becomes a link of its own: a link cannot
 * sit inside a link.
 */
function inline(source: string, held: string[] = [], label = false): string {
  if (source.length > MAX_INLINE) return escape(source);
  const hold = (html: string) => `${OPEN}${held.push(html) - 1}${CLOSE}`;
  const anchor = label ? (_href: string, words: string) => words : link;
  let text = source.replace(/(`+)([^`]|[^`].*?[^`])\1(?!`)/g, (_, __, code: string) => hold(`<code>${escape(code.trim())}</code>`));
  // An image is not loaded (the console loads nothing from elsewhere): it is a link to itself.
  text = text.replace(IMAGE, (_, alt: string, href: string) => hold(anchor(href, escape(alt || "Image"))));
  text = text.replace(LINK, (_, words: string, href: string) => {
    // An image in a label (a badge) was already made a link to itself: inside this link it is only its words.
    if (safeHref(href)) for (const [, index] of words.matchAll(HELD)) held[Number(index)] = (held[Number(index)] ?? "").replace(/^<a [^>]*>([\s\S]*)<\/a>$/, "$1");
    return hold(anchor(href, inline(words, held, true)));
  });
  text = text.replace(/<(https?:\/\/[^>\s\uE000\uE001]+)>/g, (_, href: string) => hold(anchor(href, escape(href))));
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<\uE000\uE001]*[^\s<\uE000\uE001.,;:!?)\]'"])/g, (_, before: string, href: string) => before + hold(anchor(href, escape(href))));
  // "#6608" opens that issue or pull request in the console.
  text = text.replace(/(^|[\s(])#(\d{1,7})\b/g, (_, before: string, number: string) => before + (label ? `#${number}` : hold(`<a class="mono" href="/work/issues/${number}">#${number}</a>`)));
  text = escape(text)
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])/g, "$1<em>$2</em>")
    .replace(/(^|[^\w_])_(?=\S)([^_]+?)(?<=\S)_(?![\w_])/g, "$1<em>$2</em>")
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<del>$1</del>");
  // A label's own pieces are put back by whoever reads the whole line.
  if (label) return text;
  // A held piece can hold another (a link whose label has code in it), so this goes round until none is left.
  for (let round = 0; round < 4 && text.includes(OPEN); round += 1) text = text.replace(HELD, (_, index: string) => held[Number(index)] ?? "");
  return text;
}

const FENCE = /^\s{0,3}(```+|~~~+)\s*([\w+-]*)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));

interface ListItem {
  indent: number;
  ordered: boolean;
  lines: string[];
}

/** A run of list lines as nested lists, by indentation. */
function list(items: readonly ListItem[]): string {
  const first = items[0];
  if (!first) return "";
  const tag = first.ordered ? "ol" : "ul";
  let html = `<${tag}>`;
  for (let index = 0; index < items.length; ) {
    const current = items[index] as ListItem;
    let end = index + 1;
    while (end < items.length && (items[end] as ListItem).indent > first.indent) end += 1;
    const text = current.lines.join(" ");
    const task = /^\[( |x|X)\]\s+(.*)$/s.exec(text);
    const body = task
      ? `<span class="cb${task[1] === " " ? "" : " on"}" role="img" aria-label="${task[1] === " " ? "Not done" : "Done"}"></span><span>${inline(task[2] ?? "")}</span>`
      : inline(text);
    html += `<li${task ? ' class="task"' : ""}>${body}${list(items.slice(index + 1, end))}</li>`;
    index = end;
  }
  return `${html}</${tag}>`;
}

/** How much of a body a page renders; an issue is rarely a tenth of this. */
const MAX_SOURCE = 60_000;
/** How deep a quote inside a quote is drawn; anything deeper is shown at this depth. */
const MAX_QUOTES = 6;

export function markdown(source: string, quotes = 0): string {
  // Comments in the source are notes to tools, not text; `<details>` and its kin are shown as the text inside them.
  const cut = source.length > MAX_SOURCE;
  const lines = (cut ? source.slice(0, MAX_SOURCE) : source)
    .replace(/\r\n?/g, "\n")
    .replace(/[\uE000\uE001]/g, "")
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/<\/?(details|summary|br|p|div|sub|sup|kbd)\s*\/?>/gi, "\n")
    .split("\n");
  const out: string[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map((line) => inline(line)).join("<br>")}</p>`);
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      const close = new RegExp(`^\\s{0,3}${(fence[1] as string)[0] === "`" ? "`" : "~"}{${(fence[1] as string).length},}\\s*$`);
      for (index += 1; index < lines.length && !close.test(lines[index] as string); index += 1) body.push(lines[index] as string);
      out.push(`<pre class="code">${escape(body.join("\n"))}</pre>`);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      // A body's headings sit under the page's own, so the largest is a third-level one.
      const level = Math.min((heading[1] as string).length + 2, 6);
      out.push(`<h${level}>${inline(heading[2] ?? "")}</h${level}>`);
      continue;
    }
    if (RULE.test(line)) {
      flush();
      out.push("<hr>");
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      flush();
      const quoted: string[] = [];
      // At the deepest level every mark left on the line is taken off at once, so a line of thousands cannot nest without end.
      const marks = quotes + 1 >= MAX_QUOTES ? /^(?:\s{0,3}>\s?)+/ : /^\s{0,3}>\s?/;
      for (; index < lines.length && /^\s{0,3}>/.test(lines[index] as string); index += 1) quoted.push((lines[index] as string).replace(marks, ""));
      index -= 1;
      out.push(`<blockquote>${markdown(quoted.join("\n"), quotes + 1)}</blockquote>`);
      continue;
    }
    if (line.includes("|") && TABLE_DIVIDER.test(lines[index + 1] ?? "")) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      for (index += 2; index < lines.length && (lines[index] as string).includes("|") && (lines[index] as string).trim(); index += 1) rows.push(cells(lines[index] as string));
      index -= 1;
      out.push(
        `<div class="tw"><table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead><tbody>` +
          rows.map((row) => `<tr>${head.map((_, column) => `<td>${inline(row[column] ?? "")}</td>`).join("")}</tr>`).join("") +
          `</tbody></table></div>`,
      );
      continue;
    }
    if (BULLET.test(line)) {
      flush();
      const items: ListItem[] = [];
      for (; index < lines.length; index += 1) {
        const current = lines[index] as string;
        const bullet = BULLET.exec(current);
        if (bullet) {
          const item = { indent: (bullet[1] as string).replace(/\t/g, "    ").length, ordered: /\d/.test(bullet[2] as string), lines: [bullet[3] as string] };
          // A numbered item after bullets at the same depth (or the other way round) starts a list of its own.
          const first = items[0];
          if (first && item.indent <= first.indent && item.ordered !== first.ordered) break;
          items.push(item);
        } else if (current.trim() && /^\s+/.test(current) && !FENCE.test(current)) {
          // An indented line carries on the item above it.
          (items[items.length - 1] as ListItem).lines.push(current.trim());
        } else if (!current.trim() && BULLET.test(lines[index + 1] ?? "")) {
          // A blank line between two items does not end the list.
        } else {
          break;
        }
      }
      index -= 1;
      out.push(list(items));
      continue;
    }
    paragraph.push(line.trim());
  }
  flush();
  if (cut) out.push(`<p class="fa">The rest is not shown here.</p>`);
  return out.join("");
}
