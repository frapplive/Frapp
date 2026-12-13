import { joinNames } from "./ai-copy";
import { ASK_COPY, type AskStreamEvent } from "./ask";
import { DEFAULT_POINT_WORDS, raised, type PointWords } from "./point-words";

/**
 * Ask's working state (`spec/behavior/ai.md` § Frapp Intelligence). The hook
 * keeps every read Frapp makes as a step (#5427); since #6287 (Paul,
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds")
 * they are drawn as one small line above the answer, "Thinking" and then
 * "Thought for 12 seconds", whose caret opens one short row per kind of
 * thing read. Web and the phone both draw from these functions, so the words
 * and the rules cannot drift.
 */

/**
 * What a step reads, for its icon. Open on the wire: a kind a build does not
 * know draws the plain mark (`other`).
 */
export const ASK_STEP_KINDS = [
  "chat",
  "channels",
  "records",
  "document",
  "minutes",
  "events",
  "attendance",
  "people",
  "tasks",
  "points",
  "dues",
  "hours",
  "backwork",
  "other",
] as const;
export type AskStepKind = (typeof ASK_STEP_KINDS)[number];

/**
 * How many things a step names: the names the read rows count and the
 * channels a conversation row shows (`askReadRows`).
 */
export const ASK_STEP_NAMES_MAX = 3;

/**
 * The kind of each read, by the read's name: the tool loop's tools and the
 * one-shot path's live reads. The server sends the kind with each read from
 * this map, so a tool added after a build shipped still gets its icon.
 */
const STEP_KINDS: Readonly<Record<string, AskStepKind>> = {
  search_messages: "chat",
  read_channel: "chat",
  list_channels: "channels",
  search_records: "records",
  find_documents: "records",
  read_document: "document",
  read_minutes: "minutes",
  list_meetings: "minutes",
  events: "events",
  open_event: "events",
  my_attendance: "attendance",
  event_attendance: "attendance",
  attendance_summary: "attendance",
  roster: "people",
  chapter_roles: "people",
  find_member: "people",
  member_contact: "people",
  my_tasks: "tasks",
  chapter_tasks: "tasks",
  my_points: "points",
  points_standings: "points",
  points_leaderboard: "points",
  my_standing: "points",
  my_dues: "dues",
  my_hours: "hours",
  service_hours: "hours",
  find_backwork: "backwork",
};

/** A read's kind by its name, or `other`. */
export function askStepKind(read: string | null | undefined): AskStepKind {
  if (!read || !Object.prototype.hasOwnProperty.call(STEP_KINDS, read)) {
    return "other";
  }
  return STEP_KINDS[read] as AskStepKind;
}

/** A kind from the wire, as one this build draws. */
export function askKnownStepKind(kind: string | null | undefined): AskStepKind {
  return (ASK_STEP_KINDS as readonly string[]).includes(kind ?? "")
    ? (kind as AskStepKind)
    : "other";
}

export type AskWorkStepState = "working" | "done" | "nothing" | "failed";

/** One step of a working turn. */
export interface AskWorkStep {
  /**
   * `call:<n>` for a tool-loop read; otherwise `search`, `read:<name>` or
   * `propose` (a card being worked out).
   */
  key: string;
  kind: AskStepKind;
  /** What it is doing, in the present tense: "Searching messages". */
  label: string;
  state: AskWorkStepState;
  /**
   * How many things it found, once the server said. Null for a step it
   * never counts (the one-shot path's live reads, a card being worked out),
   * which then shows no count rather than "Nothing found".
   */
  found: number | null;
  /** Up to `ASK_STEP_NAMES_MAX` things it found, by name. */
  names: readonly string[];
  /**
   * The tool-loop read's name (`list_meetings`), when the server sent it:
   * what tells a lookup, which gets no row, from a read.
   */
  tool?: string;
}

const SEARCH_KEY = "search";
const PROPOSE_KEY = "propose";

function settle(step: AskWorkStep): AskWorkStep {
  return step.state === "working" ? { ...step, state: "done" } : step;
}

/**
 * The steps after one stream event. Pure: the hook keeps the list, and both
 * clients draw it.
 *
 * - `searching` opens the turn with one working step, the search, which every
 *   turn starts with.
 * - A tool-loop read (`status` with `call`) replaces that opening step the
 *   first time, since the loop's first round is the search, and then adds one
 *   working step per read, in the order they started.
 * - Its `step` event says how it ended and what it found.
 * - The one-shot path's `reading` (no `call`) ends the search with how many
 *   sources it found, then adds the live reads it picked, working.
 * - `proposing` adds one step for the card being worked out.
 * - Writing, a card or the answer: every step still working is over, with
 *   no count unless the server gave one. A search that never ended, because
 *   nothing was read at all, goes, so a turn that read nothing shows no list.
 * - An error: no list ({@link askStepsStopped}); the failure is the turn's.
 */
export function askStepsOn(
  steps: readonly AskWorkStep[],
  event: AskStreamEvent,
): AskWorkStep[] {
  if (event.type === "status") {
    if (event.step === "searching") {
      return steps.length === 0
        ? [
            {
              key: SEARCH_KEY,
              kind: "records",
              label: ASK_COPY.steps.searching,
              state: "working",
              found: null,
              names: [],
            },
          ]
        : [...steps];
    }
    // A tool-loop read. A server from before #5427 names the tool with no
    // number and never says how it ended: its row settles with no count.
    if (
      event.step === "reading" &&
      (event.call !== undefined || event.tool !== undefined)
    ) {
      const key =
        event.call !== undefined
          ? `call:${event.call}`
          : `tool:${steps.filter((step) => step.key.startsWith("tool:")).length + 1}`;
      if (steps.some((step) => step.key === key)) return [...steps];
      const kept = steps.filter(
        (step) => !(step.key === SEARCH_KEY && step.state === "working"),
      );
      return [
        ...kept,
        {
          key,
          kind: event.kind
            ? askKnownStepKind(event.kind)
            : askStepKind(event.tool),
          label: event.label ?? ASK_COPY.steps.reading,
          state: "working",
          found: null,
          names: [],
          ...(event.tool ? { tool: event.tool } : {}),
        },
      ];
    }
    if (event.step === "reading") {
      const found = event.found ?? 0;
      const ended = steps.map((step) =>
        step.key === SEARCH_KEY
          ? {
              ...step,
              state: (found > 0 ? "done" : "nothing") as AskWorkStepState,
              found,
            }
          : step,
      );
      const reads = (event.reads ?? []).flatMap((name) => {
        const words = Object.prototype.hasOwnProperty.call(ASK_COPY.reads, name)
          ? ASK_COPY.reads[name]
          : undefined;
        const key = `read:${name}`;
        if (!words || ended.some((step) => step.key === key)) return [];
        return [
          {
            key,
            kind: askStepKind(name),
            label: `Reading ${words}`,
            state: "working" as const,
            found: null,
            names: [],
          },
        ];
      });
      return [...ended, ...reads];
    }
    if (event.step === "proposing") {
      // A card is being worked out: one step for it, however many reads
      // led there, settled when the card or the answer arrives.
      if (steps.some((step) => step.key === PROPOSE_KEY)) return [...steps];
      return [
        ...steps.filter(
          (step) => !(step.key === SEARCH_KEY && step.state === "working"),
        ),
        {
          key: PROPOSE_KEY,
          kind: "tasks",
          label: ASK_COPY.steps.proposing,
          state: "working",
          found: null,
          names: [],
        },
      ];
    }
    // `writing`, or a step this build does not know.
    return event.step === "writing" ? over(steps) : [...steps];
  }
  if (event.type === "step") {
    const key = `call:${event.call}`;
    return steps.map((step) => {
      if (step.key !== key) return step;
      const state: AskWorkStepState =
        event.outcome === "failed"
          ? "failed"
          : event.found > 0
            ? "done"
            : "nothing";
      return {
        ...step,
        ...(event.kind ? { kind: askKnownStepKind(event.kind) } : {}),
        state,
        found: event.found,
        names: [...new Set(event.names)].slice(0, ASK_STEP_NAMES_MAX),
      };
    });
  }
  if (event.type === "done" || event.type === "proposal") return over(steps);
  // The turn broke: what it was doing did not end, so it is not drawn as
  // done or as nothing found. The failure is the turn's own words.
  if (event.type === "error") return askStepsStopped();
  return [...steps];
}

/**
 * The steps of a turn that ended without the server saying how its work
 * ended (a refusal before the stream, a stream that broke): none. Before
 * #5427 such a turn drew no working line either.
 */
export function askStepsStopped(): AskWorkStep[] {
  return [];
}

/** The answer has started or the turn ended: nothing is still working. */
function over(steps: readonly AskWorkStep[]): AskWorkStep[] {
  return steps
    .filter((step) => !(step.key === SEARCH_KEY && step.state === "working"))
    .map(settle);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Reads that only find where to look (which meetings have minutes, which
 * channels exist). The row for what was then read says it; these get none.
 */
const LOOKUPS: ReadonlySet<string> = new Set([
  "list_meetings",
  "list_channels",
]);

/** A kind's name in its row, and what it counts, one and many. */
const KIND_ROWS: Readonly<
  Record<AskStepKind, { title: string; one: string; many: string }>
> = {
  chat: { title: "Conversations", one: "message", many: "messages" },
  channels: { title: "Channels", one: "channel", many: "channels" },
  records: { title: "Search", one: "result", many: "results" },
  document: { title: "Documents", one: "document", many: "documents" },
  minutes: { title: "Minutes", one: "meeting", many: "meetings" },
  events: { title: "Events", one: "event", many: "events" },
  attendance: { title: "Attendance", one: "event", many: "events" },
  people: { title: "Members", one: "member", many: "members" },
  tasks: { title: "Tasks", one: "task", many: "tasks" },
  points: { title: "Points", one: "entry", many: "entries" },
  dues: { title: "Dues", one: "entry", many: "entries" },
  hours: { title: "Service hours", one: "entry", many: "entries" },
  backwork: { title: "Backwork", one: "file", many: "files" },
  other: { title: "Other", one: "result", many: "results" },
};

/** One row under the caret: a kind of thing Frapp read, and how much of it. */
export interface AskReadRow {
  kind: AskStepKind;
  /** "Minutes". */
  title: string;
  /**
   * "4 meetings", "#exec-board", or "Couldn't read this" when no read of the
   * kind found anything and at least one failed. Null while it is still reading, or when the server never
   * counted (the one-shot path's live reads).
   */
  detail: string | null;
  /** Nothing of this kind was read and a read failed: the row is drawn quieter. */
  failed: boolean;
}

/**
 * What the caret opens: one row per kind of thing read, first read first.
 * No row for a lookup, for a card being worked out, or for a kind where
 * every read found nothing; a kind still being read shows with no count.
 */
export function askReadRows(
  steps: readonly AskWorkStep[],
  words: PointWords = DEFAULT_POINT_WORDS,
): AskReadRow[] {
  const byKind = new Map<AskStepKind, AskWorkStep[]>();
  for (const step of steps) {
    if (step.key === PROPOSE_KEY) continue;
    // The search every turn opens with is a placeholder until it ends: the
    // tool loop's first read replaces it.
    if (step.key === SEARCH_KEY && step.state === "working") continue;
    if (step.kind === "channels") continue;
    if (step.tool !== undefined && LOOKUPS.has(step.tool)) continue;
    byKind.set(step.kind, [...(byKind.get(step.kind) ?? []), step]);
  }
  const rows: AskReadRow[] = [];
  for (const [kind, reads] of byKind) {
    const { one, many } = KIND_ROWS[kind];
    // Points are titled in the chapter's own word ("Merits", #7551).
    const title =
      kind === "points" ? raised(words.points) : KIND_ROWS[kind].title;
    const found = reads.filter((step) => step.state === "done");
    const working = reads.some((step) => step.state === "working");
    if (found.length === 0 && !working) {
      if (reads.some((step) => step.state === "failed")) {
        rows.push({ kind, title, detail: ASK_COPY.step_failed, failed: true });
      }
      continue;
    }
    const counted = found.filter((step) => step.found !== null);
    // Two reads of the same thing (events, then that one event) are one
    // thing: when every read named all it found, count the names once each.
    const named = counted.every((step) => step.found === step.names.length);
    const total = named
      ? new Set(counted.flatMap((step) => step.names)).size
      : counted.reduce((sum, step) => sum + (step.found ?? 0), 0);
    let detail: string | null = null;
    if (kind === "chat") {
      // Names are channels, at most three a read: past two, the count of
      // messages says it without undercounting the channels.
      const channels = [...new Set(found.flatMap((step) => step.names))];
      const messages = counted.reduce(
        (sum, step) => sum + (step.found ?? 0),
        0,
      );
      detail =
        channels.length > 0 && channels.length <= 2
          ? joinNames(channels)
          : messages > 0
            ? plural(messages, one, many)
            : null;
    } else if (total > 0) {
      detail = plural(total, one, many);
    }
    rows.push({ kind, title, detail, failed: false });
  }
  return rows;
}

/**
 * How long Frapp thought, written out: "Thought for 12 seconds", "Thought
 * for 1 minute 5 seconds", "Thought for 2 minutes". Never under a second.
 */
export function askThoughtFor(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60)
    return `Thought for ${plural(seconds, "second", "seconds")}`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const words = plural(minutes, "minute", "minutes");
  return rest === 0
    ? `Thought for ${words}`
    : `Thought for ${words} ${plural(rest, "second", "seconds")}`;
}

/** What the thinking line reads from a turn: the hook's `AskExchange` fits. */
export interface AskThinkingTurn {
  phase: "working" | "done" | "failed";
  /** Null while the question is not sent yet (the AI question is open). */
  step?: string | null;
  thoughtMs?: number | undefined;
  answer: { status: string } | null;
}

/**
 * The line above the answer, or null for none: "Thinking" while Frapp works
 * and has not begun its answer, then how long it thought. A turn that
 * failed, or that no answer was attempted for (AI off, consent not given),
 * has no line: there was no thinking to tell. Nor has one whose question
 * is not sent yet.
 */
export function askThinkingLine(
  turn: AskThinkingTurn,
): { words: string; thinking: boolean } | null {
  if (turn.phase === "failed" || turn.answer?.status === "unavailable") {
    return null;
  }
  if (turn.thoughtMs !== undefined) {
    return { words: askThoughtFor(turn.thoughtMs), thinking: false };
  }
  return turn.phase === "working" && turn.step !== null
    ? { words: ASK_COPY.thinking, thinking: true }
    : null;
}

/** What a screen reader hears for one row: "Minutes, 4 meetings". */
export function askReadRowSpoken(row: AskReadRow): string {
  return row.detail ? `${row.title}, ${row.detail}` : row.title;
}
