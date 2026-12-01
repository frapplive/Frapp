import {
  findTaskMentionSpans,
  taskIdOfMentionHref,
  TASK_MENTION_HIDDEN_LABEL,
} from "@repo/validation";

/**
 * A remark transform that lifts every task mention in a message body (#6485,
 * `spec/behavior/chat/README.md` § Mentioning a task) out of its text and
 * into an element of its own, so each client's `MessageMarkdown` can draw the
 * task chip in its place. Shared, as `remarkMentionChips` is, so the two
 * clients can't disagree about which runs are task mentions.
 *
 * The token is the task's address (`taskMentionToken`), which is also a URL,
 * so two shapes reach this walk:
 *
 * - a `text` run holding it, where it is split out by `findTaskMentionSpans`,
 *   the rule the API reminds by; run this **before** `remarkBareUrls`, so the
 *   phone's bare-URL linking never turns a mention into a plain link;
 * - a `link` whose address is exactly a token and whose label is that address
 *   (`<https://…>`, CommonMark's autolink), which reads as the same mention.
 *
 * A link with any other label (`[x](…)`) is an ordinary link, and code is
 * never touched: `inlineCode` and `code` are leaves with a `value`.
 *
 * **What the element carries.** `data` (HTML's element for a machine-readable
 * value) with the task's id as `value` and `data-task-mention`, and the text
 * "a task" as its only child. Never the title, which isn't in the body, and
 * not the address, so a renderer that draws the element as plain text shows
 * "a task" rather than a long link. Each client's renderer replaces it with
 * the chip, which asks the API for the title as that reader may see it.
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

interface TaskMentionNode extends MdastNode {
  type: "taskMention";
  children: [{ type: "text"; value: string }];
  data: {
    hName: "data";
    hProperties: { value: string; "data-task-mention": string };
  };
}

/** The element name a renderer maps to its chip. */
export const TASK_MENTION_ELEMENT = "data";

function taskMention(taskId: string): TaskMentionNode {
  return {
    type: "taskMention",
    children: [{ type: "text", value: TASK_MENTION_HIDDEN_LABEL }],
    data: {
      hName: "data",
      hProperties: { value: taskId, "data-task-mention": taskId },
    },
  };
}

/**
 * A text node split around its tokens. One with none is handed back as it
 * is, `position` and all: the line layout (`markdown-flow.ts`) reads source
 * offsets off text nodes, and a copy without them would lose a body's typed
 * line breaks.
 */
function splitText(node: MdastNode & { value: string }): MdastNode[] {
  const value = node.value;
  const spans = findTaskMentionSpans(value);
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
    parts.push(taskMention(span.taskId));
    cursor = span.end;
  }
  if (cursor < value.length) parts.push(piece(cursor, value.length));
  return parts;
}

/** A link that is exactly a token, labelled with its own address. */
function linkedTaskId(node: MdastNode): string | null {
  if (node.type !== "link" || typeof node.url !== "string") return null;
  const taskId = taskIdOfMentionHref(node.url);
  if (!taskId) return null;
  const [label, ...rest] = node.children ?? [];
  if (rest.length > 0 || label?.type !== "text") return null;
  return label.value?.trim() === node.url.trim() ? taskId : null;
}

/** Link labels are the link's own; a token written there stays as written. */
const OPAQUE = new Set(["link", "linkReference", "definition"]);

/**
 * The transform. Iterative, with an explicit stack, for the reason
 * `markdown-mentions.ts` gives: mdast nesting is the author's to choose.
 */
export function remarkTaskMentions() {
  return (tree: MdastNode): void => {
    const stack: MdastNode[] = [tree];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (!Array.isArray(node.children)) continue;
      const next: MdastNode[] = [];
      for (const child of node.children) {
        if (child.type === "text" && typeof child.value === "string") {
          next.push(...splitText(child as MdastNode & { value: string }));
          continue;
        }
        const linked = linkedTaskId(child);
        if (linked) {
          next.push(taskMention(linked));
          continue;
        }
        if (!OPAQUE.has(child.type)) stack.push(child);
        next.push(child);
      }
      node.children = next;
    }
  };
}
