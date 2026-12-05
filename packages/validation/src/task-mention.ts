/**
 * Mentioning a task in chat (#6485, asked by Winston 2026-12-01;
 * `spec/behavior/chat/README.md` § Mentioning a task).
 *
 * **The token is the task's own address**, `https://app.frapp.live/activity?task=<id>`,
 * written into the message body. Three things follow from that choice:
 *
 * - An older phone build, which knows nothing of task mentions, shows a link
 *   that opens the task (the phone maps the address to its Activity screen,
 *   `web-addresses.ts`). Readable, and it still works.
 * - The body carries no title, so the stored message, a search over it and
 *   any reader who can't see the task never learn what the task is called.
 *   Each reader's client asks the API for the chip (`GET /v1/tasks/mentions`),
 *   which answers the title only to someone who may read the task.
 * - Frapp links never get a link preview card (`chat_message_link_preview_url`
 *   skips `frapp.live`), so the token draws no unfurl.
 *
 * The origin is always the production one, whatever environment minted it, so
 * the token is one fixed string to find. A pasted task link of that exact
 * shape is a mention too, as pasting an issue link is in Linear and GitHub.
 *
 * Where a token counts: at the start of a run of prose or after whitespace,
 * emphasis (`**…**`) or an autolink's `<`, and ending at whitespace, the end,
 * sentence punctuation, emphasis or `>`. Code (inline, fenced or indented) and
 * a Markdown link (`[x](…)`, its label and its address) are stripped before the
 * API reads the body ({@link mentionableProse}), which is what the renderers'
 * walk skips too, so a task link quoted there reminds nobody and draws no chip.
 */

import { PRODUCTION_APP_ORIGIN } from "./invite-token";
import { WEB_ADDRESS_PARAMS } from "./web-addresses";

/** The path a task's address is served on (tasks folded into Activity, #5948). */
export const TASK_MENTION_PATH = "/activity";

/**
 * At most this many task mentions in one message remind anyone; a chip still
 * draws for every token.
 */
export const TASK_MENTIONS_MAX = 10;

/** The most tasks one `GET /v1/tasks/mentions` names. */
export const TASK_MENTION_RESOLVE_MAX = 40;

/**
 * One counted reminder per task per sender per this many seconds: a further
 * mention inside it still draws the chip, but pings and counts nothing.
 */
export const TASK_REMINDER_WINDOW_SECONDS = 60 * 60;

/** What the `+` list says when no task matches, on both apps. */
export const TASK_MENTION_NO_MATCH = "No matching tasks";

/** What a reader who can't see the task reads in its place, and what previews say. */
export const TASK_MENTION_HIDDEN_LABEL = "a task";

const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const TOKEN_BODY = `${escapeRegExp(PRODUCTION_APP_ORIGIN)}${escapeRegExp(
  TASK_MENTION_PATH,
)}\\?${WEB_ADDRESS_PARAMS.activity.task}=(${UUID})`;

/**
 * A token: after the start or whitespace, before whitespace, the end, or
 * sentence punctuation (which stays outside it, as a bare link's does).
 */
const TASK_MENTION_TOKEN = new RegExp(
  `(?<=^|[\\s*_~<])${TOKEN_BODY}(?=$|[\\s*_~>]|[.,;:!?)\\]]+(?:[\\s*_~]|$))`,
  "g",
);

const TOKEN_PREFIX = `${PRODUCTION_APP_ORIGIN}${TASK_MENTION_PATH}?${WEB_ADDRESS_PARAMS.activity.task}=`;

/** The whole of a string being exactly one token, for a link's own address. */
const WHOLE_TOKEN = new RegExp(`^${TOKEN_BODY}$`);

/** The token that mentions a task. */
export function taskMentionToken(taskId: string): string {
  return `${PRODUCTION_APP_ORIGIN}${TASK_MENTION_PATH}?${WEB_ADDRESS_PARAMS.activity.task}=${taskId.toLowerCase()}`;
}

/** The task an address names, when the address is exactly a task mention. */
export function taskIdOfMentionHref(href: string): string | null {
  const match = WHOLE_TOKEN.exec(href.trim());
  return match?.[1] ? match[1].toLowerCase() : null;
}

/** Where one task token sits in a string. */
export interface TaskMentionSpan {
  start: number;
  end: number;
  /** The task's id, lower case. */
  taskId: string;
}

/** Every task token in `text`, in order. */
export function findTaskMentionSpans(text: string): TaskMentionSpan[] {
  const spans: TaskMentionSpan[] = [];
  for (const match of text.matchAll(TASK_MENTION_TOKEN)) {
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      taskId: match[1]!.toLowerCase(),
    });
  }
  return spans;
}

/** A run blanked to spaces of its own length, its line breaks kept. */
const blank = (run: string): string => run.replace(/[^\n]/g, " ");

/**
 * A raw body with what the renderers never chip blanked out: fenced code
 * (backticks or tildes, closed or running to the end), indented code lines,
 * inline code spans, and Markdown links whole (label and address). Each run
 * becomes spaces of its own length, so the prose around it keeps its
 * boundaries and every offset still points into `content`
 * ({@link taskTokensAsLabels} reads them).
 */
export function mentionableProse(content: string): string {
  return content
    .replace(
      /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|(?![\s\S]))/gm,
      blank,
    )
    .replace(/^(?: {4}|\t)[^\n]*$/gm, blank)
    .replace(/(`+)[^`]*?\1/g, blank)
    .replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank);
}

/**
 * The tasks a message body mentions, once each, in order, at most
 * {@link TASK_MENTIONS_MAX}: the tokens in its {@link mentionableProse}.
 */
export function extractTaskMentionIds(content: string): string[] {
  const prose = mentionableProse(content);
  const ids: string[] = [];
  for (const span of findTaskMentionSpans(prose)) {
    if (!ids.includes(span.taskId)) ids.push(span.taskId);
    if (ids.length === TASK_MENTIONS_MAX) break;
  }
  return ids;
}

/**
 * Whether a body may hold a task mention in any shape a renderer chips (a bare
 * token, `<token>`, a token in emphasis): a cheap check before the walk.
 */
export function hasTaskMention(content: string): boolean {
  return content.includes(TOKEN_PREFIX);
}

/**
 * A body with each task token read as "a task", for every place that shows a
 * message as one plain line to readers the server can't tell apart: the
 * channel preview, a chat push, a notification row and a search snippet.
 * Never the title, so none of them can tell a reader what a task they can't
 * open is called.
 */
export function plainTaskMentions(content: string): string {
  const spans = findTaskMentionSpans(content);
  if (spans.length === 0) return content;
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    out += content.slice(cursor, span.start) + TASK_MENTION_HIDDEN_LABEL;
    cursor = span.end;
  }
  return out + content.slice(cursor);
}

// ---------------------------------------------------------------------------
// The composer: `+` opens the task search
// ---------------------------------------------------------------------------

/** The `+`-query a caret sits in: where its `+` is, and what follows it. */
export interface ActiveTaskMentionQuery {
  /** Index of the `+`. */
  start: number;
  /** The text between the `+` and the caret. Empty right after typing `+`. */
  query: string;
  /** Index of the caret: a pick replaces `start` to `end`. */
  end: number;
}

/** Longest search a `+` keeps open; a longer run is prose, not a search. */
export const TASK_MENTION_QUERY_MAX = 40;

/**
 * A `+` at the start of the text or after whitespace, then nothing yet or a
 * run that opens on a letter, to the caret. Spaces may follow the first
 * letter, since titles have them ("+book the"). So `+1`, `+ 2`, `a+b`,
 * `C++` and `+$5` never open it, and a bare `+` does, as a bare `@` does.
 */
const ACTIVE_TASK_MENTION = /(?<=^|\s)\+((?:\p{L}[^\n+@]*)?)$/u;

/**
 * The `+` mention being typed at `caret`, or `null` when there is none.
 * `picked` holds the labels a plain-text draft already picked
 * ({@link TaskMentionPick}): a `+` that starts one is that pick, not a new
 * search, so typing on after a pick never reopens the list.
 */
export function activeTaskMentionQuery(
  text: string,
  caret: number,
  picked: readonly string[] = [],
): ActiveTaskMentionQuery | null {
  if (caret < 1 || caret > text.length) return null;
  const match = ACTIVE_TASK_MENTION.exec(text.slice(0, caret));
  if (!match) return null;
  if (picked.some((label) => text.startsWith(label, match.index))) return null;
  const query = match[1] ?? "";
  if (query.length > TASK_MENTION_QUERY_MAX) return null;
  return { start: match.index, query, end: caret };
}

/** A task the composer can offer. */
export interface TaskMentionCandidate {
  id: string;
  title: string;
  /** Done (completed or confirmed) tasks sort after open ones. */
  done: boolean;
  /** For ties among open tasks: soonest due first, undated last. */
  due_date: string | null;
}

/** How many tasks the `+` list shows. */
export const TASK_MENTION_SUGGESTIONS_MAX = 8;

/**
 * The tasks to offer for a query: titles holding every word typed (any case),
 * open ones first, then by due date, at most
 * {@link TASK_MENTION_SUGGESTIONS_MAX}. A title starting with the query ranks
 * above one that only contains it.
 */
export function taskMentionSuggestions<T extends TaskMentionCandidate>(
  tasks: readonly T[],
  query: string,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const q = query.trim().toLowerCase();
  const matching = tasks.filter((task) => {
    const title = task.title.toLowerCase();
    return words.every((word) => title.includes(word));
  });
  const rank = (task: T): number =>
    (task.done ? 2 : 0) +
    (q && !task.title.toLowerCase().startsWith(q) ? 1 : 0);
  return [...matching]
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      if (a.due_date !== b.due_date) {
        if (a.due_date === null) return 1;
        if (b.due_date === null) return -1;
        return a.due_date < b.due_date ? -1 : 1;
      }
      return a.title.localeCompare(b.title);
    })
    .slice(0, TASK_MENTION_SUGGESTIONS_MAX);
}

/**
 * A pick from the `+` list, kept beside a plain-text draft (the phone's
 * composer) until send: the draft shows `label`, and the send writes the
 * token in its place ({@link withTaskPicksApplied}).
 */
export interface TaskMentionPick {
  task_id: string;
  /** What the draft shows: `+` and the title. */
  label: string;
}

/** The longest title a draft label carries before it is cut. */
const TASK_PICK_LABEL_MAX = 60;

/** The label a pick writes into a plain-text draft. */
export function taskPickLabel(title: string): string {
  const flat = title.replace(/\s+/g, " ").trim();
  const cut =
    flat.length > TASK_PICK_LABEL_MAX
      ? `${flat.slice(0, TASK_PICK_LABEL_MAX - 1).trimEnd()}…`
      : flat;
  return `+${cut || "task"}`;
}

/** A draft with the query at `active` replaced by the pick's label and a space. */
export function draftWithTaskPick(
  text: string,
  active: ActiveTaskMentionQuery,
  pick: TaskMentionPick,
): { text: string; caret: number } {
  const before = text.slice(0, active.start);
  const after = text.slice(active.end);
  const inserted = `${pick.label} `;
  const joined = `${before}${inserted}${after.replace(/^ /, "")}`;
  return { text: joined, caret: before.length + inserted.length };
}

/**
 * The body a draft sends: each pick's label, where the draft still holds it
 * whole, replaced by its task's token. A label the member edited since is
 * left as the text they wrote, which mentions nothing.
 *
 * Picks are kept one per pick, in the order made, so two copies of a group
 * task with one title ("+Clean kitchen" twice) each send their own token, in
 * the order they were picked. The longest labels go first, so "+Book venue"
 * never takes the front of "+Book venue deposit".
 */
export function withTaskPicksApplied(
  text: string,
  picks: readonly TaskMentionPick[],
): string {
  let out = text;
  const ordered = picks
    .map((pick, order) => ({ pick, order }))
    .sort(
      (a, b) => b.pick.label.length - a.pick.label.length || a.order - b.order,
    );
  for (const { pick } of ordered) {
    const index = labelIndex(out, pick.label);
    if (index < 0) continue;
    out =
      out.slice(0, index) +
      taskMentionToken(pick.task_id) +
      out.slice(index + pick.label.length);
  }
  return out;
}

/**
 * How many times `label` stands whole in `text`, by the bounds
 * `withTaskPicksApplied` swaps a label at: after the start or whitespace,
 * before the end, whitespace or punctuation.
 */
export function wholeLabelCount(text: string, label: string): number {
  let count = 0;
  for (let from = text.indexOf(label); from >= 0;) {
    const before = from === 0 ? "" : text.charAt(from - 1);
    const after = text.charAt(from + label.length);
    if (
      (!before || /\s/u.test(before)) &&
      (!after || /[\s.,;:!?)\]]/u.test(after))
    ) {
      count += 1;
    }
    from = text.indexOf(label, from + 1);
  }
  return count;
}

/**
 * `picks` with `pick` added. A label the text held whole before this pick (both apps' composers)
 * keeps its picks; ones past that count are left over from labels deleted
 * since (picked, erased, picked again as another task), and the newest of
 * them stand.
 */
export function withNewTaskPick(
  picks: readonly TaskMentionPick[],
  text: string,
  pick: TaskMentionPick,
): TaskMentionPick[] {
  let keep = wholeLabelCount(text, pick.label);
  const kept: TaskMentionPick[] = [];
  for (let i = picks.length - 1; i >= 0; i--) {
    const earlier = picks[i]!;
    if (earlier.label === pick.label) {
      if (keep === 0) continue;
      keep -= 1;
    }
    kept.unshift(earlier);
  }
  return [...kept, pick];
}

/**
 * A sent body as the phone's plain-text composer shows it for an edit (#6509):
 * each task token a chip draws becomes the label a `+` pick would have written
 * (`labelFor`, normally `taskPickLabel` of the title the chip shows), with the
 * pick that writes the token back on save. So the member edits "+Book the
 * venue", as they edit an `@` name, and an unchanged mention saves as the
 * same token.
 *
 * A token stays as written where its label couldn't come back as that token
 * ({@link withTaskPicksApplied} would put it elsewhere or nowhere): in code or
 * a Markdown link, which no chip draws, wrapped in `<…>` or emphasis, with
 * the same label already standing earlier in the text, or after an earlier
 * mention whose label is the same (two copies of a group task).
 */
export function taskTokensAsLabels(
  content: string,
  labelFor: (taskId: string) => string,
): { text: string; picks: TaskMentionPick[] } {
  const spans = findTaskMentionSpans(mentionableProse(content));
  let kept: { span: TaskMentionSpan; label: string }[] = [];
  let result = { text: content, picks: [] as TaskMentionPick[] };
  for (const span of spans) {
    const label = labelFor(span.taskId);
    // Two copies of a group task share a title: a plain-text box can't say
    // which "+Clean kitchen" the member deleted, so a save would hand the
    // first copy's token to the one left. The later copy stays as written.
    if (kept.some((done) => done.label === label)) continue;
    const trial = [...kept, { span, label }];
    let text = "";
    let cursor = 0;
    for (const { span: at, label } of trial) {
      text += content.slice(cursor, at.start) + label;
      cursor = at.end;
    }
    text += content.slice(cursor);
    const picks = trial.map(({ span: at, label }) => ({
      task_id: at.taskId,
      label,
    }));
    if (withTaskPicksApplied(text, picks) !== content) continue;
    kept = trial;
    result = { text, picks };
  }
  return result;
}

/**
 * Where a label first stands whole in `text`: after the start or whitespace,
 * before the end, whitespace or punctuation, so "+Book the venue" never
 * matches inside "+Book the venues". -1 when it doesn't.
 */
function labelIndex(text: string, label: string): number {
  for (let from = 0; ;) {
    const index = text.indexOf(label, from);
    if (index < 0) return -1;
    const after = text.charAt(index + label.length);
    const before = index === 0 ? "" : text.charAt(index - 1);
    if (
      (!after || /[\s.,;:!?)\]]/u.test(after)) &&
      (!before || /\s/u.test(before))
    ) {
      return index;
    }
    from = index + 1;
  }
}

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

/** "Reminded 3 times", or null at 0, where nothing shows. */
export function remindedTimesLabel(
  count: number | null | undefined,
): string | null {
  if (!count || count < 1) return null;
  return count === 1 ? "Reminded 1 time" : `Reminded ${count} times`;
}

/** The reminder push's title: "{Sender} reminded you". */
export function taskReminderTitle(senderName: string | null): string {
  return `${senderName?.trim() || "Someone"} reminded you`;
}
