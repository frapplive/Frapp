/**
 * Mentioning a record in chat: a task (#6485, asked by Winston 2026-12-01),
 * an event or a document (#6843, Paul's R6Composer ruling of 2026-11-22: "+
 * links an event, task or document"). `spec/behavior/chat/README.md`
 * § Mentioning a task, an event or a document.
 *
 * **The token is the record's own address** on the production app, written
 * into the message body:
 *
 * - a task: `https://app.frapp.live/activity?task=<id>`
 * - an event: `https://app.frapp.live/events?event=<id>`
 * - a document: `https://app.frapp.live/documents?document=<id>`
 *
 * Three things follow from that choice:
 *
 * - A client that knows nothing of the mention (an older phone build, the
 *   legacy chat for events and documents) shows a link that opens the record.
 *   The phone opens a task's and an event's address on its own screen
 *   (`web-addresses.ts`); a document's address has no phone screen to carry
 *   the id to, so it opens the dashboard's page in the in-app browser.
 *   Readable, and it still works.
 * - The body carries no name, so the stored message, a search over it and
 *   any reader who can't open the record never learn what it is called. Each
 *   reader's client asks the API for the pill's words, which answers a name
 *   only to someone who may read the record.
 * - Frapp links never get a link preview card (`chat_message_link_preview_url`
 *   skips `frapp.live`), so the token draws no unfurl.
 *
 * The origin a token is minted on is always the production one, whatever
 * environment minted it, so a stored token is one fixed string to find. A
 * pasted link of that exact shape is a mention too, as pasting an issue link
 * is in Linear and GitHub, and so is one on the reader's own dashboard origin
 * (#7609): every reader takes `origins`, the caller's own, and reads tokens on
 * production's and those. A staging address on a production build stays a
 * plain link, since production has no such record.
 *
 * Where a token counts: at the start of a run of prose or after whitespace,
 * emphasis (`**…**`) or an autolink's `<`, and ending at whitespace, the end,
 * sentence punctuation, emphasis or `>`. Code (inline, fenced or indented) and
 * a Markdown link (`[x](…)`, its label and its address) are stripped before the
 * API reads the body ({@link mentionableProse}), which is what the renderers'
 * walk skips too, so a link quoted there reminds nobody and draws no pill. An
 * address with more parameters after the id is an ordinary link.
 */

import {
  DOCUMENT_LINK_PARAM,
  DOCUMENT_LINK_PATH,
  EVENT_LINK_PARAM,
  EVENT_LINK_PATH,
} from "./frapp-link";
import { PRODUCTION_APP_ORIGIN } from "./invite-token";
import { WEB_ADDRESS_PARAMS } from "./web-addresses";
import { escapeRegExp } from "./regexp";

/** The path a task's address is served on (tasks folded into Activity, #5948). */
export const TASK_MENTION_PATH = "/activity";

/** What a message can mention with `+`, in the order the board lists them. */
export const RECORD_MENTION_KINDS = ["event", "task", "document"] as const;
export type RecordMentionKind = (typeof RECORD_MENTION_KINDS)[number];

/** One mentioned record. `id` is lower case. */
export interface RecordMentionTarget {
  kind: RecordMentionKind;
  id: string;
}

/** Each kind's address: its path and the parameter that carries the id. */
const ADDRESS: Record<RecordMentionKind, { path: string; param: string }> = {
  task: { path: TASK_MENTION_PATH, param: WEB_ADDRESS_PARAMS.activity.task },
  event: { path: EVENT_LINK_PATH, param: EVENT_LINK_PARAM },
  document: { path: DOCUMENT_LINK_PATH, param: DOCUMENT_LINK_PARAM },
};

const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/**
 * The origins a reader accepts: production's, where every token is minted,
 * then the caller's own (#7609): the dashboard a staging build serves copies
 * `https://app.staging.frapp.live/documents?document=…`, and on that build
 * the address names a record as surely as production's token does. An origin
 * that doesn't parse is dropped.
 */
export function recordMentionOrigins(
  origins: readonly string[] = [],
): string[] {
  const out = [PRODUCTION_APP_ORIGIN];
  for (const raw of origins) {
    let origin: string;
    try {
      origin = new URL(raw.trim()).origin;
    } catch {
      continue;
    }
    if (origin !== "null" && !out.includes(origin)) out.push(origin);
  }
  return out;
}

const tokenPrefix = (
  kind: RecordMentionKind,
  origin: string = PRODUCTION_APP_ORIGIN,
): string => `${origin}${ADDRESS[kind].path}?${ADDRESS[kind].param}=`;

/** One set of origins' readers, compiled once (`readerFor`). */
interface MentionReader {
  /** Every kind's prefix on every origin, longest first. */
  prefixes: readonly (readonly [RecordMentionKind, string])[];
  /** A token where prose holds one (see `RECORD_MENTION_TOKEN` below). */
  token: RegExp;
  /** The whole of a string being exactly one token, for a link's address. */
  whole: RegExp;
}

const READERS = new Map<string, MentionReader>();

/**
 * The readers for production plus `origins`.
 *
 * A token's body holds no capture groups: on the phone (Hermes) a match came
 * back with no kind's named group set (Sentry FRAPP-MOBILE-1T, which threw
 * and took the chat list down), so {@link targetOf} reads the kind and id off
 * the matched text, which every engine agrees on.
 *
 * A token counts after the start or whitespace, before whitespace, the end,
 * or sentence punctuation (which stays outside it, as a bare link's does).
 */
function readerFor(origins: readonly string[] = []): MentionReader {
  const all = recordMentionOrigins(origins);
  const key = all.join(" ");
  const cached = READERS.get(key);
  if (cached) return cached;
  const prefixes = all
    .flatMap((origin) =>
      RECORD_MENTION_KINDS.map(
        (kind) => [kind, tokenPrefix(kind, origin)] as const,
      ),
    )
    .sort((a, b) => b[1].length - a[1].length);
  const body = `(?:${prefixes
    .map(([, prefix]) => `${escapeRegExp(prefix)}${UUID}`)
    .join("|")})`;
  const reader: MentionReader = {
    prefixes,
    token: new RegExp(
      `(?<=^|[\\s*_~<])${body}(?=$|[\\s*_~>]|[.,;:!?)\\]]+(?:[\\s*_~]|$))`,
      "g",
    ),
    whole: new RegExp(`^${body}$`),
  };
  READERS.set(key, reader);
  return reader;
}

/**
 * The record a matched token names. A token is one kind's prefix on one
 * origin (matched case-sensitively) followed by the id, so the prefix it
 * starts with is its kind. `null` only if that ever stops holding, so a
 * reader's chat list draws the text as it is rather than failing the screen.
 */
function targetOf(
  token: string,
  reader: MentionReader,
): RecordMentionTarget | null {
  for (const [kind, prefix] of reader.prefixes) {
    if (token.startsWith(prefix)) {
      return { kind, id: token.slice(prefix.length).toLowerCase() };
    }
  }
  return null;
}

/**
 * The token that mentions a record. Always on production's origin, whatever
 * build mints it, so every stored message reads the same everywhere.
 */
export function recordMentionToken(
  kind: RecordMentionKind,
  id: string,
): string {
  return recordMentionAddress(kind, id);
}

/**
 * A record's own address on `origin`: the token's shape on another
 * dashboard, such as the build's own, where a link to the record opens.
 */
export function recordMentionAddress(
  kind: RecordMentionKind,
  id: string,
  origin: string = PRODUCTION_APP_ORIGIN,
): string {
  return `${tokenPrefix(kind, origin.replace(/\/+$/, ""))}${id.toLowerCase()}`;
}

/**
 * The record an address names, when the address is exactly a mention on
 * production or on one of `origins` (the caller's own dashboard).
 */
export function recordOfMentionHref(
  href: string,
  origins: readonly string[] = [],
): RecordMentionTarget | null {
  const reader = readerFor(origins);
  const trimmed = href.trim();
  return reader.whole.test(trimmed) ? targetOf(trimmed, reader) : null;
}

/** Where one token sits in a string. */
export interface RecordMentionSpan extends RecordMentionTarget {
  start: number;
  end: number;
}

/**
 * Every record token in `text`, in order: production's, and those on
 * `origins` (the caller's own dashboard).
 */
export function findRecordMentionSpans(
  text: string,
  origins: readonly string[] = [],
): RecordMentionSpan[] {
  const reader = readerFor(origins);
  const spans: RecordMentionSpan[] = [];
  for (const match of text.matchAll(reader.token)) {
    const target = targetOf(match[0], reader);
    if (!target) continue;
    spans.push({
      start: match.index,
      end: match.index + match[0].length,
      ...target,
    });
  }
  return spans;
}

/**
 * Whether a body may hold a mention of one of `kinds` in any shape a renderer
 * draws (a bare token, `<token>`, a token in emphasis): a cheap check before
 * the walk.
 */
export function hasRecordMention(
  content: string,
  kinds: readonly RecordMentionKind[] = RECORD_MENTION_KINDS,
  origins: readonly string[] = [],
): boolean {
  return readerFor(origins).prefixes.some(
    ([kind, prefix]) => kinds.includes(kind) && content.includes(prefix),
  );
}

/** A run blanked to spaces of its own length, its line breaks kept. */
const blank = (run: string): string => run.replace(/[^\n]/g, " ");

/**
 * A raw body with what the renderers never draw as a pill blanked out: fenced
 * code (backticks or tildes, closed or running to the end), indented code
 * lines, inline code spans, and Markdown links whole (label and address).
 * Each run becomes spaces of its own length, so the prose around it keeps its
 * boundaries and every offset still points into `content`
 * ({@link recordTokensAsLabels} reads them).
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

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

/**
 * What a reader who can't open the record reads in its place, and what a
 * preview that can't tell its readers apart says: never a name.
 */
export const RECORD_MENTION_HIDDEN_LABELS: Record<RecordMentionKind, string> = {
  task: "a task",
  event: "an event",
  document: "a document",
};

/** A pill whose record is gone. */
export const RECORD_MENTION_REMOVED_LABELS: Record<RecordMentionKind, string> =
  {
    task: "Removed task",
    event: "Removed event",
    document: "Removed document",
  };

/** A pill whose name is still being read, and a row's or label's last resort. */
export const RECORD_MENTION_KIND_NAMES: Record<RecordMentionKind, string> = {
  task: "Task",
  event: "Event",
  document: "Document",
};

/**
 * A body with each record token read as "a task", "an event" or "a
 * document", for every place that shows a message as one plain line: a
 * reply's quote, a chat push, a notification row and a search snippet. Never
 * the name, so none of them can tell a reader what a record they can't open is
 * called. A caller that knows its one reader passes `wordOf`, which answers
 * what that reader may read in a token's place (`alone`: the token is all the
 * text there is), or `undefined` for the neutral words.
 */
export function plainRecordMentions(
  content: string,
  origins: readonly string[] = [],
  wordOf?: (target: RecordMentionTarget, alone: boolean) => string | undefined,
): string {
  const spans = findRecordMentionSpans(content, origins);
  if (spans.length === 0) return content;
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    const alone = content.trim().length === span.end - span.start;
    out +=
      content.slice(cursor, span.start) +
      (wordOf?.({ kind: span.kind, id: span.id }, alone) ??
        RECORD_MENTION_HIDDEN_LABELS[span.kind]);
    cursor = span.end;
  }
  return out + content.slice(cursor);
}

// ---------------------------------------------------------------------------
// The composer's picks
// ---------------------------------------------------------------------------

/**
 * A pick from the `+` list, kept beside a plain-text draft until send: the
 * draft shows `label`, and the send writes the record's token in its place
 * ({@link withRecordPicksApplied}).
 */
export interface RecordMentionPick extends RecordMentionTarget {
  /** What the draft shows: `+` and the record's name. */
  label: string;
}

/** The longest name a draft label carries before it is cut. */
const PICK_LABEL_MAX = 60;

/** The label a pick writes into a plain-text draft: `+` and the name. */
export function recordPickLabel(
  name: string,
  kind: RecordMentionKind = "task",
): string {
  const flat = name.replace(/\s+/g, " ").trim();
  // By code point, so the cut never splits an emoji's surrogate pair.
  const points = Array.from(flat);
  const cut =
    points.length > PICK_LABEL_MAX
      ? `${points
          .slice(0, PICK_LABEL_MAX - 1)
          .join("")
          .trimEnd()}…`
      : flat;
  return `+${cut || RECORD_MENTION_KIND_NAMES[kind].toLowerCase()}`;
}

/**
 * Whether `label` stands whole at `index` of `text`: after the start or
 * whitespace, before the end, whitespace or punctuation, so "+Book the venue"
 * never matches inside "+Book the venues". The one bound a label is swapped
 * at ({@link withRecordPicksApplied}) and counted by ({@link wholeLabelCount}).
 */
function standsWhole(text: string, index: number, label: string): boolean {
  const before = index === 0 ? "" : text.charAt(index - 1);
  const after = text.charAt(index + label.length);
  return (
    (!before || /\s/u.test(before)) && (!after || /[\s.,;:!?)\]]/u.test(after))
  );
}

/** Where a label first stands whole in `text`, or -1 when it doesn't. */
function labelIndex(text: string, label: string): number {
  for (let from = 0; ;) {
    const index = text.indexOf(label, from);
    if (index < 0) return -1;
    if (standsWhole(text, index, label)) return index;
    from = index + 1;
  }
}

/**
 * The body a draft sends: each pick's label, where the draft still holds it
 * whole, replaced by its record's token. A label the member edited since is
 * left as the text they wrote, which mentions nothing.
 *
 * Picks are kept one per pick, in the order made, so two copies of a group
 * task with one title ("+Clean kitchen" twice), or a task and an event that
 * share a name, each send their own token, in the order they were picked. The
 * longest labels go first, so "+Book venue" never takes the front of "+Book
 * venue deposit".
 */
export function withRecordPicksApplied(
  text: string,
  picks: readonly RecordMentionPick[],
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
      recordMentionToken(pick.kind, pick.id) +
      out.slice(index + pick.label.length);
  }
  return out;
}

/** How many times `label` stands whole in `text` (`standsWhole`). */
export function wholeLabelCount(text: string, label: string): number {
  let count = 0;
  for (let from = text.indexOf(label); from >= 0;) {
    if (standsWhole(text, from, label)) count += 1;
    from = text.indexOf(label, from + 1);
  }
  return count;
}

/**
 * `picks` with `pick` added. A label the text held whole before this pick
 * keeps its picks; ones past that count are left over from labels deleted
 * since (picked, erased, picked again as another record), and the newest of
 * them stand.
 */
export function withNewRecordPick<P extends { label: string }>(
  picks: readonly P[],
  text: string,
  pick: P,
): P[] {
  let keep = wholeLabelCount(text, pick.label);
  const kept: P[] = [];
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

/** `content` with each token on one of `origins` rewritten on production's. */
function withProductionTokens(
  content: string,
  origins: readonly string[],
): string {
  if (origins.length === 0) return content;
  const spans = findRecordMentionSpans(mentionableProse(content), origins);
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    out +=
      content.slice(cursor, span.start) +
      recordMentionToken(span.kind, span.id);
    cursor = span.end;
  }
  return out + content.slice(cursor);
}

/**
 * A sent body as a plain-text composer shows it for an edit (#6509): each
 * token a pill draws becomes the label a `+` pick would have written
 * (`labelFor`, normally `recordPickLabel` of the name the pill shows), with
 * the pick that writes the token back on save. So the member edits "+Book the
 * venue", as they edit an `@` name, and an unchanged mention saves as the
 * same token. `kinds` limits which tokens are read (the legacy phone chat
 * draws only tasks as chips, so only those become labels there).
 *
 * A token stays as written where its label couldn't come back as that token
 * ({@link withRecordPicksApplied} would put it elsewhere or nowhere): in code
 * or a Markdown link, which no pill draws, wrapped in `<…>` or emphasis, with
 * the same label already standing earlier in the text, or after an earlier
 * mention whose label is the same (two copies of a group task).
 */
export function recordTokensAsLabels(
  content: string,
  labelFor: (target: RecordMentionTarget) => string,
  kinds: readonly RecordMentionKind[] = RECORD_MENTION_KINDS,
  origins: readonly string[] = [],
): { text: string; picks: RecordMentionPick[] } {
  // A token on the reader's own origin (#7609) is read as production's, so
  // its label saves back as the minted token.
  content = withProductionTokens(content, origins);
  const spans = findRecordMentionSpans(mentionableProse(content)).filter(
    (span) => kinds.includes(span.kind),
  );
  let kept: { span: RecordMentionSpan; label: string }[] = [];
  let result = { text: content, picks: [] as RecordMentionPick[] };
  for (const span of spans) {
    const label = labelFor({ kind: span.kind, id: span.id });
    // Two records can share a name (two copies of a group task): a plain-text
    // box can't say which "+Clean kitchen" the member deleted, so a save
    // would hand the first one's token to the one left. The later one stays
    // as written.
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
      kind: at.kind,
      id: at.id,
      label,
    }));
    if (withRecordPicksApplied(text, picks) !== content) continue;
    kept = trial;
    result = { text, picks };
  }
  return result;
}

// ---------------------------------------------------------------------------
// The `+` list: which rows, in what order
// ---------------------------------------------------------------------------

/** An event the composer can offer. */
export interface EventMentionCandidate {
  id: string;
  name: string;
  /** When it starts (ISO). */
  start_time: string;
}

/** A document the composer can offer. */
export interface DocumentMentionCandidate {
  id: string;
  title: string;
  /** When it was added (ISO), for newest first; unknown sorts last. */
  created_at?: string | null;
}

/** One row of the `+` list. */
export type RecordMentionRow<T, E, D> =
  | { kind: "event"; event: E }
  | { kind: "task"; task: T }
  | { kind: "document"; document: D };

/** How many rows the `+` list shows. */
export const RECORD_MENTION_SUGGESTIONS_MAX = 8;

/**
 * Each kind's share of the list while every kind has rows to offer. A kind
 * with fewer gives its room to the others.
 */
export const RECORD_MENTION_SHARES: Record<RecordMentionKind, number> = {
  event: 2,
  task: 4,
  document: 2,
};

/**
 * Whether `name` holds every word of `query`, in any case and any order: the
 * one match every search-as-you-type list of records uses (the `+` list's
 * three kinds, and the attach menu's candidates).
 */
export function nameHoldsEveryWord(name: string, query: string): boolean {
  const lower = name.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => lower.includes(word));
}

/**
 * The events to offer for a query: names holding every word typed (any
 * case); a name that starts with the query first; then upcoming ones soonest
 * first, then past ones newest first.
 */
function rankedEvents<E extends EventMentionCandidate>(
  events: readonly E[],
  query: string,
  now: Date,
): E[] {
  const q = query.trim().toLowerCase();
  const at = now.getTime();
  const time = (event: E): number => {
    const ms = Date.parse(event.start_time);
    return Number.isNaN(ms) ? 0 : ms;
  };
  const rank = (event: E): number =>
    (q && !event.name.toLowerCase().startsWith(q) ? 2 : 0) +
    (time(event) < at ? 1 : 0);
  return events
    .filter((event) => nameHoldsEveryWord(event.name, query))
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      const past = time(a) < at;
      const byTime = past ? time(b) - time(a) : time(a) - time(b);
      return byTime !== 0 ? byTime : a.name.localeCompare(b.name);
    });
}

/**
 * The documents to offer for a query: titles holding every word typed; a
 * title that starts with the query first; then newest first.
 */
function rankedDocuments<D extends DocumentMentionCandidate>(
  documents: readonly D[],
  query: string,
): D[] {
  const q = query.trim().toLowerCase();
  const rank = (doc: D): number =>
    q && !doc.title.toLowerCase().startsWith(q) ? 1 : 0;
  return documents
    .filter((doc) => nameHoldsEveryWord(doc.title, query))
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      const added = (b.created_at ?? "").localeCompare(a.created_at ?? "");
      return added !== 0 ? added : a.title.localeCompare(b.title);
    });
}

/**
 * The `+` list's rows for a query, on both apps: one list in the board's kind
 * order (R6Composer: an event, a task, a document), at most
 * {@link RECORD_MENTION_SUGGESTIONS_MAX}. Each kind starts with its share
 * ({@link RECORD_MENTION_SHARES}: two events, four tasks, two documents), and
 * room a kind doesn't fill goes to the others, a row at a time in that same
 * order.
 *
 * `tasks` arrive already ranked (`taskMentionSuggestions`); events and
 * documents are ranked here. A kind the chapter has off is passed empty.
 */
export function recordMentionSuggestions<
  T,
  E extends EventMentionCandidate,
  D extends DocumentMentionCandidate,
>(
  offered: {
    tasks: readonly T[];
    events: readonly E[];
    documents: readonly D[];
  },
  query: string,
  now: Date,
): RecordMentionRow<T, E, D>[] {
  const ranked = {
    event: rankedEvents(offered.events, query, now),
    task: [...offered.tasks],
    document: rankedDocuments(offered.documents, query),
  };
  const take: Record<RecordMentionKind, number> = {
    event: Math.min(ranked.event.length, RECORD_MENTION_SHARES.event),
    task: Math.min(ranked.task.length, RECORD_MENTION_SHARES.task),
    document: Math.min(ranked.document.length, RECORD_MENTION_SHARES.document),
  };
  let room =
    RECORD_MENTION_SUGGESTIONS_MAX - take.event - take.task - take.document;
  while (room > 0) {
    let gave = false;
    for (const kind of RECORD_MENTION_KINDS) {
      if (room > 0 && take[kind] < ranked[kind].length) {
        take[kind] += 1;
        room -= 1;
        gave = true;
      }
    }
    if (!gave) break;
  }
  return [
    ...ranked.event
      .slice(0, take.event)
      .map((event) => ({ kind: "event" as const, event })),
    ...ranked.task
      .slice(0, take.task)
      .map((task) => ({ kind: "task" as const, task })),
    ...ranked.document
      .slice(0, take.document)
      .map((document) => ({ kind: "document" as const, document })),
  ];
}
