import {
  findRecordMentionSpans,
  recordOfMentionHref,
  RECORD_MENTION_HIDDEN_LABELS,
  RECORD_MENTION_KINDS,
  type RecordMentionKind,
  type RecordMentionTarget,
} from "@repo/validation";

/**
 * A remark transform that lifts every record a message body mentions (a task,
 * #6485; an event or a document, #6843; `spec/behavior/chat/README.md`
 * § Mentioning a task, an event or a document) out of its text and into an
 * element of its own, so each client's renderer can draw the pill in its
 * place. Shared, as `remarkMentionChips` is, so the clients can't disagree
 * about which runs are mentions.
 *
 * The token is the record's address (`recordMentionToken`), which is also a
 * URL, so two shapes reach this walk:
 *
 * - a `text` run holding it, where it is split out by
 *   `findRecordMentionSpans`, the rule the API reminds by; run this
 *   **before** `remarkBareUrls`, so bare-URL linking never turns a mention
 *   into a plain link;
 * - a `link` whose address is exactly a token and whose label is that address
 *   (`<https://…>`, CommonMark's autolink), which reads as the same mention.
 *
 * A link with any other label (`[x](…)`) is an ordinary link, and code is
 * never touched: `inlineCode` and `code` are leaves with a `value`.
 *
 * **What the element carries.** `data` (HTML's element for a machine-readable
 * value) with the record's id as `value`, its kind as `data-record-mention`,
 * and the kind's hidden word ("a task", "an event", "a document") as its only
 * child. A task also keeps `data-task-mention` with its id, which the legacy
 * renderers read. Never the name, which isn't in the body, and not the
 * address, so a renderer that draws the element as plain text shows "an
 * event" rather than a long link. Each client's renderer replaces it with the
 * pill, which asks the API for the name as that reader may see it.
 *
 * `remarkRecordMentions` lifts every kind, for the new chat. The legacy
 * renderers draw only a task as a chip, so they run `remarkTaskMentions`,
 * which leaves an event's or a document's address as the link it is.
 */

interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  children?: MdastNode[];
  position?: {
    start?: { offset?: number };
    end?: { offset?: number };
  };
}

interface RecordMentionNode extends MdastNode {
  type: "recordMention";
  children: [{ type: "text"; value: string }];
  data: {
    hName: "data";
    hProperties: {
      value: string;
      "data-record-mention": RecordMentionKind;
      "data-task-mention"?: string;
    };
  };
}

function recordMention({ kind, id }: RecordMentionTarget): RecordMentionNode {
  return {
    type: "recordMention",
    children: [{ type: "text", value: RECORD_MENTION_HIDDEN_LABELS[kind] }],
    data: {
      hName: "data",
      hProperties: {
        value: id,
        "data-record-mention": kind,
        ...(kind === "task" ? { "data-task-mention": id } : {}),
      },
    },
  };
}

type Kinds = readonly RecordMentionKind[];
type Origins = readonly string[];

/**
 * A text node split around its tokens. One with none is handed back as it
 * is, `position` and all: the line layout (`markdown-flow.ts`) reads source
 * offsets off text nodes, and a copy without them would lose a body's typed
 * line breaks.
 */
function splitText(
  node: MdastNode & { value: string },
  kinds: Kinds,
  origins: Origins,
): MdastNode[] {
  const value = node.value;
  const spans = findRecordMentionSpans(value, origins).filter((span) =>
    kinds.includes(span.kind),
  );
  if (spans.length === 0) return [node];
  // The pieces keep their source offsets where the node had them, so what
  // reads positions after this (bare-URL linking, the line layout) still can
  // for the prose around a chip. `remarkBareUrls` checks a run against the
  // source before trusting it, so an offset off by a decoded entity costs
  // only that run's re-measure.
  const base = node.position?.start?.offset;
  const piece = (from: number, to: number): MdastNode => ({
    type: "text",
    value: value.slice(from, to),
    ...(typeof base === "number"
      ? {
          position: {
            start: { offset: base + from },
            end: { offset: base + to },
          },
        }
      : {}),
  });
  const parts: MdastNode[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) parts.push(piece(cursor, span.start));
    parts.push(recordMention(span));
    cursor = span.end;
  }
  if (cursor < value.length) parts.push(piece(cursor, value.length));
  return parts;
}

/** A link that is exactly a token, labelled with its own address. */
function linkedRecord(
  node: MdastNode,
  kinds: Kinds,
  origins: Origins,
): RecordMentionTarget | null {
  if (node.type !== "link" || typeof node.url !== "string") return null;
  const target = recordOfMentionHref(node.url, origins);
  if (!target || !kinds.includes(target.kind)) return null;
  const [label, ...rest] = node.children ?? [];
  if (rest.length > 0 || label?.type !== "text") return null;
  return label.value?.trim() === node.url.trim() ? target : null;
}

/** Link labels are the link's own; a token written there stays as written. */
const OPAQUE = new Set(["link", "linkReference", "definition"]);

/**
 * The walk. Iterative, with an explicit stack, for the reason
 * `markdown-mentions.ts` gives: mdast nesting is the author's to choose.
 */
function liftMentions(tree: MdastNode, kinds: Kinds, origins: Origins): void {
  const stack: MdastNode[] = [tree];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!Array.isArray(node.children)) continue;
    const next: MdastNode[] = [];
    for (const child of node.children) {
      if (child.type === "text" && typeof child.value === "string") {
        next.push(
          ...splitText(child as MdastNode & { value: string }, kinds, origins),
        );
        continue;
      }
      const linked = linkedRecord(child, kinds, origins);
      if (linked) {
        next.push(recordMention(linked));
        continue;
      }
      if (!OPAQUE.has(child.type)) stack.push(child);
      next.push(child);
    }
    node.children = next;
  }
}

/**
 * Where the reader's own dashboard is (#7609): a token on that origin counts
 * as well as production's (`recordMentionOrigins`), so an address copied on a
 * staging dashboard draws as its record on a staging build.
 */
export interface RecordMentionsOptions {
  origins?: Origins;
}

/** Every kind's mentions, for the new chat's renderers. */
export function remarkRecordMentions(options: RecordMentionsOptions = {}) {
  const origins = options.origins ?? [];
  return (tree: MdastNode): void =>
    liftMentions(tree, RECORD_MENTION_KINDS, origins);
}

const TASKS_ONLY: Kinds = ["task"];

/** Task mentions alone, for the legacy renderers, which chip nothing else. */
export function remarkTaskMentions(options: RecordMentionsOptions = {}) {
  const origins = options.origins ?? [];
  return (tree: MdastNode): void => liftMentions(tree, TASKS_ONLY, origins);
}
