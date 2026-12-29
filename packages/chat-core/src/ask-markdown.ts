import {
  askAnswerSegments,
  askEntityParts,
  askLinkName,
  askSourceTarget,
  bareUrls,
  type AskAnswer,
  type AskEntity,
  type AskLink,
  type AskSource,
} from "@repo/validation";
import { MESSAGE_RENDER_ELEMENTS, MESSAGE_TITLE_ELEMENTS } from "./markdown";
import { layOutAnswerBlocks, type HastNode } from "./markdown-flow";
import { flattenMessageMarkdown } from "./reply-preview";

/**
 * Frapp Intelligence's answer drawn as markdown, on the phone and on web (#5429; Paul,
 * 2026-11-17: "We should process the raw markdown? Packages exist for this.").
 *
 * An answer goes through chat's own pipeline (`parseMessageMarkdown` on the
 * phone, `MessageMarkdown` on web: react-markdown, `remark-breaks`, the depth
 * cap and the line layout), so bold, italic and code look as they do in a
 * message. Four things are Ask's own, and live here so both clients draw them
 * the same way:
 *
 * - **Citation markers.** The server places each one at a character offset
 *   in the answer's raw text (`askAnswerSegments`). The source is parsed as
 *   the server wrote it, and `remarkAskAnswer` puts each marker in the text
 *   node whose source position holds that offset, as a `sup` the client
 *   draws as its gold marker. A marker that falls among delimiters (just
 *   after a closing `**`) goes at the end of the text before it. The pass
 *   runs before `remark-breaks`, which leaves the nodes it splits without
 *   positions. Putting a token into the source instead was tried first: a
 *   token just after a closing `**` kept the bold from closing.
 * - **People and channels.** The names the server listed (`askEntityParts`)
 *   become a `span` the client draws as chat draws a mention, in the same
 *   pass, which never looks inside code or a link's label. A channel opens at
 *   a message the answer cites from it (`remarkAskChannelMessages`).
 * - **Lists.** Chat's set has no lists: a message that starts with `- ` stays
 *   a line of text. An answer that lists things should read as a list. The
 *   new app's answer is laid out in blocks (`remarkAskBlocks`,
 *   `rehypeAskBlocks`): each paragraph and list its own block and each item
 *   its own row, led by its bullet or number, which the clients space apart
 *   (Paul, 2026-12-15).
 * - **Markers at the end.** In the new app a paragraph's or a list item's
 *   markers all go at its end, one per source (`remarkAskMarkersAtEnd`;
 *   Paul picked it 2026-12-15, as ChatGPT and Perplexity cite): a number
 *   after every sentence read as clutter. The one marker kept stands for
 *   every citation of its source there, and its hover shows them all.
 * - **Links, but only the listed ones** (#8555). An answer is model output
 *   over chapter documents and messages any member can write, so a planted
 *   `[the dues page](url)` would be a link in Frapp's own voice whose address
 *   the reader can't see, and one that carries the asker's data out in its
 *   query string (`frapp-internal/security/ai-injection.mdx`). So no address the
 *   model wrote is a link. The server lists the ones that stand word for word
 *   in a source the answer cites (`AskAnswer.links`), and each of those
 *   becomes a `span` the client draws as a pill with the name the server
 *   gave it, never the model's words for it. Any other markdown link still
 *   reads as its words with its address dropped, and any other bare address
 *   as plain text.
 *
 *   Addresses are swapped for stand-ins of the same length before the parse
 *   (`askLinkSource`): one can hold `_` or `*`, which the parser would read
 *   as emphasis, and the markers' offsets have to keep pointing where they
 *   did.
 *
 * Headings stay out of the set, as in chat: the prompts ask for none, and one
 * that slips through reads as a line of text.
 */

/** A marker: where the server put it, and the citation it stands for. */
export interface AskMarker {
  /** Offset into the answer's raw text. */
  at: number;
  /** Index into the answer's sources: its number is this plus one. */
  source: number;
  /** Its place in `answer.citations`. */
  index: number;
}

/**
 * The answer's markers in reading order, cut as `askAnswerSegments` cuts them:
 * two of one source at one place are one marker.
 */
export function askMarkers(
  answer: Pick<AskAnswer, "text" | "citations">,
): AskMarker[] {
  const markers: AskMarker[] = [];
  let at = 0;
  for (const segment of askAnswerSegments(answer)) {
    if (segment.type === "text") {
      at += segment.text.length;
      continue;
    }
    markers.push({
      at,
      source: segment.citation.source,
      index: segment.index,
    });
  }
  return markers;
}

/** The slice of mdast the passes here touch, as `markdown-mentions.ts` writes it. */
interface MdastNode {
  type: string;
  value?: string;
  ordered?: boolean | null;
  start?: number | null;
  spread?: boolean | null;
  url?: string;
  title?: string | null;
  alt?: string | null;
  children?: MdastNode[];
  position?: {
    start?: { offset?: number };
    end?: { offset?: number };
  };
  data?: Record<string, unknown>;
}

/** What a pill is drawn from: one of `AskAnswer.links`. */
export type AskLinkWords = Pick<AskLink, "url" | "title">;

/**
 * A listed address's stand-in: private-use characters, which no parser reads
 * as anything but a letter. The second says which link it is, and the filler
 * makes it as long as what it stands for. One a model wrote itself can only
 * ever name a listed link.
 */
const LINK_OPEN = 0xe000;
const LINK_FIRST = 0xe010;
const LINK_FILL = "\ue001";
const LINK_CLOSE = "\ue002";
const LINK_STAND_IN = /\ue000([\ue010-\ue0ff])\ue001*\ue002/g;

function standIn(index: number, length: number): string {
  return (
    String.fromCharCode(LINK_OPEN, LINK_FIRST + index) +
    LINK_FILL.repeat(length - 3) +
    LINK_CLOSE
  );
}

/** Which link a stand-in's second character names. */
const linkIndexOf = (char: string) => char.charCodeAt(0) - LINK_FIRST;

/** Every stand-in in `value` as what `write` makes of its link. */
function withoutStandIns(
  value: string,
  links: readonly AskLinkWords[],
  write: (link: AskLinkWords) => string,
): string {
  return value.replace(LINK_STAND_IN, (whole, char: string) => {
    const link = links[linkIndexOf(char)];
    return link ? write(link) : whole;
  });
}

/**
 * The answer's text as both clients parse it: each listed address, with the
 * `<>` around it if it has them, swapped for a stand-in of the same length
 * (see the header). `remarkAskAnswer` takes them out again.
 */
export function askLinkSource(
  text: string,
  links: readonly AskLinkWords[],
): string {
  if (links.length === 0) return text;
  let out = "";
  let at = 0;
  for (const { start, end, href } of bareUrls(text)) {
    const index = links.findIndex((link) => link.url === href);
    if (index < 0) continue;
    const bracketed = text[start - 1] === "<" && text[end] === ">";
    const from = bracketed ? start - 1 : start;
    const to = bracketed ? end + 1 : end;
    out += text.slice(at, from) + standIn(index, to - from);
    at = to;
  }
  return out + text.slice(at);
}

/**
 * The elements an answer renders: chat's set without links (see the
 * header) or titles, plus Ask's marker (`sup`), and its names and links
 * (`span`). A title is something a
 * member chose to post (#6415); an answer's `##` reads as its text, as it
 * did before titles.
 */
export const ASK_RENDER_ELEMENTS: readonly string[] = [
  ...MESSAGE_RENDER_ELEMENTS.filter(
    (element) => element !== "a" && !MESSAGE_TITLE_ELEMENTS.includes(element),
  ),
  "sup",
  "span",
];

/** The elements the new app's answer renders: the set above, and lists. */
export const ASK_BLOCK_ELEMENTS: readonly string[] = [
  ...ASK_RENDER_ELEMENTS,
  "ul",
  "ol",
  "li",
];

/** A marker element: `data-ask-marker` is its index in `askMarkers`. */
function markerNode(marker: number): MdastNode {
  return {
    type: "askMarker",
    children: [{ type: "text", value: String(marker + 1) }],
    data: {
      hName: "sup",
      hProperties: { "data-ask-marker": String(marker) },
    },
  };
}

function entityNode(part: {
  type: "member" | "channel";
  id: string;
  text: string;
}): MdastNode {
  return {
    type: "askEntity",
    children: [{ type: "text", value: part.text }],
    data: {
      hName: "span",
      hProperties: { "data-ask-entity": part.type, "data-ask-id": part.id },
    },
  };
}

/** A listed link's pill: `data-ask-link` is its index in `answer.links`. */
function linkNode(index: number, link: AskLinkWords): MdastNode {
  return {
    type: "askLink",
    children: [{ type: "text", value: askLinkName(link) }],
    data: {
      hName: "span",
      hProperties: { "data-ask-link": String(index) },
    },
  };
}

/**
 * Settles the stand-ins no text node holds: a markdown link to a listed
 * address becomes the stand-in alone, words and all, so its pill takes the
 * server's name; code, raw HTML and an unlisted link's address read as the
 * answer wrote them.
 */
function settleStandIns(root: MdastNode, links: readonly AskLinkWords[]): void {
  const asWritten = (value: string) =>
    withoutStandIns(value, links, (link) => link.url);
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.type === "link" && node.url) {
      const whole = node.url.match(LINK_STAND_IN);
      if (whole?.length === 1 && whole[0] === node.url) {
        node.type = "text";
        node.value = node.url;
        delete node.url;
        delete node.children;
        continue;
      }
    }
    if (node.type !== "text") {
      for (const key of ["value", "url", "title", "alt"] as const) {
        const held = node[key];
        if (typeof held === "string") node[key] = asWritten(held);
      }
    }
    stack.push(...(node.children ?? []));
  }
}

/** A place in a text node, moved past the stand-in it would cut in two. */
function pastStandIn(value: string, index: number): number {
  for (const match of value.matchAll(LINK_STAND_IN)) {
    const end = match.index + match[0].length;
    if (match.index < index && index < end) return end;
  }
  return index;
}

/** A text node the walk found, with the parent it sits in. */
interface Found {
  node: MdastNode;
  parent: MdastNode;
  /** Inside a link's label: its words are the link's. */
  opaque: boolean;
}

/** Not prose: a link's label is the link's. Code has no text nodes at all. */
const OPAQUE = new Set(["link", "linkReference", "definition"]);

function startOf(node: MdastNode): number {
  return node.position?.start?.offset ?? 0;
}
function endOf(node: MdastNode): number {
  return node.position?.end?.offset ?? startOf(node);
}

/**
 * Every text node, in reading order. Iterative, as `remarkMentionChips`
 * walks, and run after `remarkDepthCap`.
 */
function textNodes(root: MdastNode): Found[] {
  const found: Found[] = [];
  const stack: Array<{ node: MdastNode; opaque: boolean }> = [
    { node: root, opaque: false },
  ];
  while (stack.length > 0) {
    const { node, opaque } = stack.pop()!;
    for (const child of node.children ?? []) {
      if (child.type === "text") {
        found.push({ node: child, parent: node, opaque });
      } else {
        stack.push({ node: child, opaque: opaque || OPAQUE.has(child.type) });
      }
    }
  }
  return found.sort((a, b) => startOf(a.node) - startOf(b.node));
}

/**
 * Where in a text node's value a marker at source offset `at` goes. The
 * value can be shorter than its source slice: an escape's backslash, an
 * entity, a space before a line break and a list item's indent are dropped.
 * So the slice is walked beside the value, and the marker goes after the
 * value characters its offset has passed.
 */
function indexIn(node: MdastNode, at: number, source: string): number {
  const value = node.value ?? "";
  const start = startOf(node);
  const slice = source.slice(start, Math.min(at, endOf(node)));
  if (value.length === endOf(node) - start) return slice.length;
  let consumed = 0;
  for (const char of slice) {
    if (consumed < value.length && value[consumed] === char) consumed += 1;
  }
  return consumed;
}

/**
 * Each marker's text node and place in it: the node it falls inside, or the
 * one that starts right where it does (just after a closing `**` or a link),
 * or else the last text before it. Never a link's label: a marker there
 * would sit inside the link. One before any text goes at the first.
 */
function placeMarkers(
  found: readonly Found[],
  markers: readonly AskMarker[],
  source: string,
): Map<MdastNode, Array<{ index: number; marker: number }>> {
  const placed = new Map<MdastNode, Array<{ index: number; marker: number }>>();
  const prose = found.filter(({ opaque }) => !opaque);
  markers.forEach((marker, number) => {
    const at = marker.at;
    const inside = prose.find(
      ({ node }) => startOf(node) < at && at <= endOf(node),
    );
    const starting = prose.find(({ node }) => startOf(node) === at);
    const before = [...prose].reverse().find(({ node }) => endOf(node) <= at);
    const target = inside ?? starting ?? before ?? prose[0];
    if (!target) return;
    const index =
      target === starting && !inside
        ? 0
        : pastStandIn(
            target.node.value ?? "",
            indexIn(target.node, at, source),
          );
    const list = placed.get(target.node) ?? [];
    list.push({ index, marker: number });
    placed.set(target.node, list);
  });
  return placed;
}

function splitWords(
  value: string,
  entities: readonly AskEntity[],
  links: readonly AskLinkWords[],
  opaque: boolean,
): MdastNode[] {
  const parts: MdastNode[] = [];
  const words = (piece: string): void => {
    if (!piece) return;
    if (opaque) {
      parts.push({ type: "text", value: piece });
      return;
    }
    for (const part of askEntityParts(piece, entities)) {
      parts.push(
        part.type === "text"
          ? { type: "text", value: part.text }
          : entityNode(part),
      );
    }
  };
  let at = 0;
  for (const match of value.matchAll(LINK_STAND_IN)) {
    const index = linkIndexOf(match[1]!);
    const link = links[index];
    if (!link) continue;
    words(value.slice(at, match.index));
    parts.push(linkNode(index, link));
    at = match.index + match[0].length;
  }
  words(value.slice(at));
  return parts;
}

/**
 * Ask's pass over the answer's mdast: its markers, and the names and links
 * the server listed (see the header). Run right after `remarkDepthCap`, while
 * every text node still has its position.
 */
export function remarkAskAnswer({
  entities,
  links,
  markers,
  source,
}: {
  entities: readonly AskEntity[];
  /** `answer.links`, which `source` was made with; a pill indexes it. */
  links: readonly AskLinkWords[];
  /** From `askMarkers`; a marker element's `data-ask-marker` indexes it. */
  markers: readonly AskMarker[];
  /** The text as parsed (`askLinkSource`), which the positions index into. */
  source: string;
}) {
  return (root: MdastNode): void => {
    settleStandIns(root, links);
    const found = textNodes(root);
    const placed = placeMarkers(found, markers, source);
    for (const { node, parent, opaque } of found) {
      const value = node.value ?? "";
      const cuts = (placed.get(node) ?? []).sort((a, b) => a.index - b.index);
      const parts: MdastNode[] = [];
      let cursor = 0;
      for (const cut of cuts) {
        parts.push(
          ...splitWords(
            value.slice(cursor, cut.index),
            entities,
            links,
            opaque,
          ),
        );
        parts.push(markerNode(cut.marker));
        cursor = cut.index;
      }
      parts.push(...splitWords(value.slice(cursor), entities, links, opaque));
      // The line layout reads where the first piece starts.
      if (parts[0]?.type === "text") parts[0].position = node.position;
      const siblings = parent.children ?? [];
      siblings.splice(siblings.indexOf(node), 1, ...parts);
    }
  };
}

/** The property naming the cited message a channel's word opens at. */
export const ASK_WORD_SOURCE = "data-ask-source";

/** The channel each source's message is in, null for any other source. */
export function askMessageChannels(
  sources: readonly AskSource[],
): Array<string | null> {
  return sources.map((source) => {
    const target = askSourceTarget(source);
    return target?.type === "message" ? target.channel_id : null;
  });
}

/** A channel's word or a cited message, where the answer's reader meets it. */
interface ChannelStop {
  /** The paragraph or heading it stands in, counted from the top. */
  block: number;
  channel: string;
  /** The word's properties. Null for a citation. */
  word: Record<string, string> | null;
  /** The cited source's index. Null for a word. */
  source: number | null;
}

/**
 * Points a channel's word at a message the answer cites from that channel, so
 * a press on "#officers" lands on what was said there and not at the
 * channel's newest message. Of several, the one nearest what the word is
 * about: the next one cited in its own paragraph, else the last one before it
 * there, else the next one further down (a list under "In #officers:"), else
 * the last one above. Its index in the answer's sources goes on
 * `ASK_WORD_SOURCE`. A word whose channel has none cited opens the channel.
 * Run right after `remarkAskAnswer`, while each marker is still in its
 * sentence.
 */
export function remarkAskChannelMessages({
  markers,
  channels,
}: {
  markers: readonly AskMarker[];
  /** From `askMessageChannels`. */
  channels: readonly (string | null)[];
}) {
  return (root: MdastNode): void => {
    const stops: ChannelStop[] = [];
    let block = 0;
    const read = (node: MdastNode): void => {
      if (node.type === "paragraph" || node.type === "heading") block += 1;
      const properties = node.data?.hProperties as
        Record<string, string> | undefined;
      if (node.type === "askEntity" && properties) {
        if (properties["data-ask-entity"] === "channel")
          stops.push({
            block,
            channel: properties["data-ask-id"]!,
            word: properties,
            source: null,
          });
        return;
      }
      if (node.type === "askMarker" && properties) {
        const source = markers[Number(properties["data-ask-marker"])]?.source;
        const channel = source === undefined ? null : channels[source];
        if (channel)
          stops.push({ block, channel, word: null, source: source! });
        return;
      }
      for (const child of node.children ?? []) read(child);
    };
    read(root);

    stops.forEach((stop, at) => {
      if (!stop.word) return;
      const cited = (other: ChannelStop) =>
        other.source !== null && other.channel === stop.channel;
      const beside = (other: ChannelStop) =>
        cited(other) && other.block === stop.block;
      const after = stops.slice(at + 1);
      const before = stops.slice(0, at).reverse();
      const found =
        after.find(beside) ??
        before.find(beside) ??
        after.find(cited) ??
        before.find(cited);
      if (found) stop.word[ASK_WORD_SOURCE] = String(found.source);
    });
  };
}

/**
 * A block inside a list item as inline content: a paragraph's own, a code
 * block's text as code, a quote's paragraphs as lines. Nothing is dropped.
 */
function inlineOf(block: MdastNode): MdastNode[] {
  if (block.type === "code") {
    return [{ type: "inlineCode", value: block.value ?? "" }];
  }
  if (block.type === "html")
    return [{ type: "text", value: block.value ?? "" }];
  if (block.type === "thematicBreak") return [];
  if (block.type === "blockquote") {
    const lines: MdastNode[] = [];
    for (const child of block.children ?? []) {
      if (lines.length > 0) lines.push({ type: "break" });
      lines.push(...inlineOf(child));
    }
    return lines;
  }
  if (block.type === "list") return listLines(block, 0);
  return (
    block.children ??
    (block.value ? [{ type: "text", value: block.value }] : [])
  );
}

/** How far a nested list's lines sit in: two no-break spaces a level. */
const INDENT = "  ";

/**
 * One list as the inline content of a single paragraph: each item a line led
 * by "• " or its number, a nested list's items indented under it, and an
 * item's second paragraph on a line of its own.
 */
function listLines(list: MdastNode, depth: number): MdastNode[] {
  const out: MdastNode[] = [];
  const first = list.start ?? 1;
  (list.children ?? []).forEach((item, position) => {
    if (out.length > 0) out.push({ type: "break" });
    const lead = list.ordered ? `${first + position}. ` : "• ";
    out.push({ type: "text", value: INDENT.repeat(depth) + lead });
    // An item that opens with a list starts it on a line of its own.
    if (item.children?.[0]?.type === "list") out.push({ type: "break" });
    out.push(...itemLines(item, depth));
  });
  return out;
}

/**
 * One list item's words as lines: its blocks one after another, a list
 * inside it as indented lines one level deeper (`listLines`).
 */
function itemLines(item: MdastNode, depth: number): MdastNode[] {
  const out: MdastNode[] = [];
  for (const block of item.children ?? []) {
    if (out.length > 0) out.push({ type: "break" });
    out.push(
      ...(block.type === "list"
        ? listLines(block, depth + 1)
        : inlineOf(block)),
    );
  }
  return out;
}

/** The property a list item's lead ("•" or its number) rides on. */
export const ASK_LIST_LEAD = "data-ask-lead";

/**
 * Keeps every list a list, for the new app's block layout (see the header):
 * each item one paragraph of inline content, its lead ("•" or its number)
 * on `ASK_LIST_LEAD`, and the list tight, so an item's paragraph draws as
 * the item's own words.
 */
export function remarkAskBlocks() {
  const visit = (node: MdastNode): void => {
    for (const child of node.children ?? []) {
      if (child.type !== "list") {
        visit(child);
        continue;
      }
      const first = child.start ?? 1;
      child.spread = false;
      child.children = (child.children ?? []).map((item, position) => ({
        ...item,
        spread: false,
        children: [{ type: "paragraph", children: itemLines(item, 0) }],
        data: {
          ...item.data,
          hProperties: {
            [ASK_LIST_LEAD]: child.ordered ? `${first + position}.` : "•",
          },
        },
      }));
    }
  };
  return visit;
}

/** Every marker in a paragraph, taken out of where it sat, in reading order. */
function takeMarkers(node: MdastNode): MdastNode[] {
  const taken: MdastNode[] = [];
  const kept: MdastNode[] = [];
  for (const child of node.children ?? []) {
    if (child.type === "askMarker") taken.push(child);
    else {
      if (child.type !== "text" && child.children)
        taken.push(...takeMarkers(child));
      kept.push(child);
    }
  }
  node.children = kept;
  return taken;
}

/** The trailing spaces a taken marker can leave at the end of the words. */
function trimEnd(node: MdastNode): void {
  const last = node.children?.[node.children.length - 1];
  if (!last) return;
  if (last.type === "text") last.value = (last.value ?? "").trimEnd();
  else trimEnd(last);
}

/**
 * A paragraph's lines: its children split at each line break, a hard one
 * (`break`) or a soft one (a newline in its text, which `remarkBreaks`
 * would draw as a break). The soft ones become `break`s here.
 */
function linesOf(node: MdastNode): MdastNode[][] {
  const lines: MdastNode[][] = [[]];
  for (const child of node.children ?? []) {
    if (child.type === "break") {
      lines.push([]);
      continue;
    }
    if (child.type !== "text" || !(child.value ?? "").includes("\n")) {
      lines[lines.length - 1]!.push(child);
      continue;
    }
    (child.value ?? "").split("\n").forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ type: "text", value: part });
    });
  }
  return lines;
}

/**
 * Moves every marker in a line of a paragraph or heading (a list item's
 * words are one paragraph, see `remarkAskBlocks`) to that line's end, one
 * per source in the order each was first cited (see the header). The marker
 * kept lists the others it stands for on `data-ask-also`, so its hover can
 * show every quote. Run after `remarkAskAnswer` and `remarkAskBlocks`.
 */
export function remarkAskMarkersAtEnd({
  markers,
}: {
  markers: readonly AskMarker[];
}) {
  const indexOf = (node: MdastNode) =>
    Number(
      (node.data?.hProperties as Record<string, string> | undefined)?.[
        "data-ask-marker"
      ],
    );
  const atEnd = (line: MdastNode): void => {
    const taken = takeMarkers(line);
    if (taken.length === 0) return;
    trimEnd(line);
    const bySource = new Map<number, number[]>();
    for (const marker of taken) {
      const index = indexOf(marker);
      const source = markers[index]?.source ?? -1 - index;
      bySource.set(source, [...(bySource.get(source) ?? []), index]);
    }
    for (const [first, ...also] of bySource.values()) {
      const kept = markerNode(first!);
      if (also.length > 0) {
        (kept.data!.hProperties as Record<string, string>)["data-ask-also"] =
          also.join(",");
      }
      line.children!.push(kept);
    }
  };
  const visit = (node: MdastNode): void => {
    if (node.type !== "paragraph" && node.type !== "heading") {
      for (const child of node.children ?? []) visit(child);
      return;
    }
    if (!hasMarker(node)) return;
    const lines = linesOf(node).map((children): MdastNode => ({
      type: "line",
      children,
    }));
    for (const line of lines) atEnd(line);
    node.children = lines.flatMap((line, index) => [
      ...(index > 0 ? [{ type: "break" }] : []),
      ...(line.children ?? []),
    ]);
  };
  return visit;
}

/** Whether a node holds a marker anywhere inside it. */
function hasMarker(node: MdastNode): boolean {
  return (node.children ?? []).some(
    (child) => child.type === "askMarker" || hasMarker(child),
  );
}

/**
 * The markers a marker element stands for: its own, then any it took in
 * (`data-ask-also`). Empty when its index names none.
 */
export function askMarkersOf(
  markers: readonly AskMarker[],
  properties: Record<string, unknown> | null | undefined,
): AskMarker[] {
  const own = properties?.["data-ask-marker"];
  const also = properties?.["data-ask-also"];
  const indexes = [
    own,
    ...(typeof also === "string" ? also.split(",") : []),
  ].map(Number);
  return indexes
    .map((index) => markers[index])
    .filter((marker): marker is AskMarker => marker !== undefined);
}

/**
 * The answer's hast as blocks (`layOutAnswerBlocks`): each client's last
 * rehype pass in the new app, in place of the message's line flow.
 */
export function rehypeAskBlocks({ allowed }: { allowed: ReadonlySet<string> }) {
  return (root: HastNode): void => {
    root.children = layOutAnswerBlocks(root.children ?? [], { allowed });
  };
}

/**
 * A streaming answer's preview as markdown that never shows a half-written
 * delimiter (#5429): a run of `*`, `_` or backticks the chunk ended on is
 * held back, an unclosed `**` or lone `*` outside code is left out until the
 * chunk that closes it, and an open code fence is closed for now.
 */
export function askPreviewMarkdown(preview: string): string {
  let text = preview.replace(/[*_`]+$/, "");
  const fences = (text.match(/^```/gm) ?? []).length;
  if (fences % 2 === 1) return `${text}\n\`\`\``;
  // Code spans keep their characters: count delimiters outside them only.
  const outside = (value: string) => value.replace(/`[^`\n]*`/g, "");
  if ((outside(text).match(/\*\*/g) ?? []).length % 2 === 1) {
    const at = text.lastIndexOf("**");
    text = text.slice(0, at) + text.slice(at + 2);
  }
  // A lone `*` (not half of a `**`, not a `* ` list bullet) left unpaired.
  const lone = /(?<!\*)\*(?!\*)/g;
  const bullets = /^\s*\*\s/gm;
  const singles =
    (outside(text).match(lone) ?? []).length -
    (outside(text).match(bullets) ?? []).length;
  if (singles % 2 === 1) {
    const at = text.search(/(?<!\*)\*(?!\*)[^*]*$/);
    if (at >= 0) text = text.slice(0, at) + text.slice(at + 1);
  }
  return text;
}

/** A markdown link to a listed address, words and all. */
const LINK_TO_STAND_IN =
  /\[[^\]]{0,300}\]\(\s*(\ue000[\ue010-\ue0ff]\ue001*\ue002)(?:\s+"[^"]{0,200}")?\s*\)/g;

/**
 * The answer's words to copy, as the reader sees them: chat's own flattening
 * (`flattenMessageMarkdown`, which keeps a link's words and drops its
 * address), and each list item a line led by its bullet. A listed link is
 * its address in full, since a name alone is no use where it is pasted.
 */
export function askPlainWords({
  text,
  links,
}: Pick<AskAnswer, "text" | "links">): string {
  const listed = links ?? [];
  return withoutStandIns(
    flattenMessageMarkdown(
      askLinkSource(text, listed).replace(LINK_TO_STAND_IN, "$1"),
    ).replace(/^(\s*)[-*+]\s+/gm, "$1• "),
    listed,
    (link) => link.url,
  );
}
