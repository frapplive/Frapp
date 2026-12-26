import { joinNames } from "./ai-copy";
import { ASK_COPY, type AskStreamEvent } from "./ask";
import { DEFAULT_POINT_WORDS, type PointWords } from "./point-words";

/**
 * Ask's working state (`spec/behavior/ai.md` § Frapp Intelligence). The hook
 * keeps every read Frapp makes as a step (#5427); since #6287 (Paul,
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds")
 * they are drawn as one small line above the answer: what it is reading, and
 * then "Thought for 12 seconds", whose caret opens one short row per kind of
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
  "help",
  "other",
] as const;
export type AskStepKind = (typeof ASK_STEP_KINDS)[number];

/**
 * How many things a step names: the names the read rows count and the
 * channels a conversation row shows (`askReadRows`).
 */
export const ASK_STEP_NAMES_MAX = 3;

/**
 * The kind of each read, by the tool's name. The server sends the kind with each read from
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
  my_standing: "points",
  my_hours: "hours",
  service_hours: "hours",
  find_backwork: "backwork",
  search_help: "help",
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
   * `call:<n>` for a read; otherwise `search` (the placeholder a turn opens
   * with, until its first read) or `propose` (a card being worked out).
   */
  key: string;
  kind: AskStepKind;
  /** What it is doing, in the present tense: "Searching messages". */
  label: string;
  state: AskWorkStepState;
  /**
   * How many things it found, once the server said. Null for a step it
   * never counts (a card being worked out), which then shows no count
   * rather than "Nothing found".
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
    // A read of the loop, ended by the `step` event with the same `call`.
    if (event.step === "reading" && event.call !== undefined) {
      const key = `call:${event.call}`;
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

/** What a kind of read reads: all of it, and what it counts, one and many. */
const KIND_READS: Readonly<
  Record<AskStepKind, { all: string; one: string; many: string }>
> = {
  chat: { all: "messages", one: "message", many: "messages" },
  channels: { all: "channels", one: "channel", many: "channels" },
  records: { all: "the chapter's records", one: "record", many: "records" },
  document: { all: "documents", one: "document", many: "documents" },
  minutes: {
    all: "the minutes",
    one: "meeting's minutes",
    many: "meetings' minutes",
  },
  events: { all: "the calendar", one: "event", many: "events" },
  attendance: {
    all: "attendance",
    one: "event's attendance",
    many: "events' attendance",
  },
  people: { all: "members", one: "member", many: "members" },
  tasks: { all: "tasks", one: "task", many: "tasks" },
  points: {
    all: "points",
    one: "entry for points",
    many: "entries for points",
  },
  dues: { all: "dues", one: "dues entry", many: "dues entries" },
  hours: {
    all: "service hours",
    one: "service hours entry",
    many: "service hours entries",
  },
  backwork: { all: "backwork", one: "backwork file", many: "backwork files" },
  help: { all: "Frapp's help", one: "help page", many: "help pages" },
  other: { all: "that", one: "result", many: "results" },
};

/** One row under the caret: a kind of thing Frapp read, and how much of it. */
export interface AskReadRow {
  kind: AskStepKind;
  /**
   * "Read 3 tasks", "Read #exec-board", "Reading the minutes" while it still
   * is, or "Couldn't read the calendar" when no read of the kind found
   * anything and at least one failed.
   */
  words: string;
  /** Nothing of this kind was read and a read failed: the row is drawn quieter. */
  failed: boolean;
}

/**
 * What the caret opens: one row per kind of thing read, first read first.
 * No row for a lookup, for a card being worked out, or for a kind where
 * every read found nothing.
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
    const { all, one, many } = KIND_READS[kind];
    const add = (said: string, failed = false) =>
      rows.push({ kind, words: inPointWords(kind, said, words), failed });
    const found = reads.filter((step) => step.state === "done");
    const working = reads.find((step) => step.state === "working");
    if (found.length === 0) {
      if (working) add(working.label);
      else if (reads.some((step) => step.state === "failed")) {
        add(`Couldn't read ${all}`, true);
      }
      continue;
    }
    const counted = found.filter((step) => step.found !== null);
    const sum = counted.reduce((so, step) => so + (step.found ?? 0), 0);
    if (kind === "chat") {
      // Names are channels, at most three a read: past two, the count of
      // messages says it without undercounting the channels.
      const channels = [...new Set(found.flatMap((step) => step.names))];
      if (channels.length > 0 && channels.length <= 2) {
        add(`Read ${joinNames(channels)}`);
        continue;
      }
    }
    // Two reads of the same thing (events, then that one event) are one
    // thing: when every read named all it found, count the names once each.
    const named = counted.every((step) => step.found === step.names.length);
    const total =
      named && kind !== "chat"
        ? new Set(counted.flatMap((step) => step.names)).size
        : sum;
    add(`Read ${total > 0 ? plural(total, one, many) : all}`);
  }
  return rows;
}

/** What the server says of "points", in the chapter's own word (#7551). */
const inPointWords = (kind: AskStepKind, said: string, words: PointWords) =>
  kind === "points"
    ? said.replace(DEFAULT_POINT_WORDS.points, words.points)
    : said;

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
  steps?: readonly AskWorkStep[] | undefined;
  phase: "working" | "done" | "failed";
  /** Null while the question is not sent yet (the AI question is open). */
  step?: string | null;
  thoughtMs?: number | undefined;
  answer: { status: string } | null;
}

/**
 * The line above the answer, or null for none: what Frapp is doing until its
 * answer begins ("Reading your tasks", or "Thinking" before its first read),
 * then how long it thought. Between two reads it keeps the last one's words,
 * so the line never flickers. A turn that
 * failed, or that no answer was attempted for (AI off, consent not given),
 * has no line: there was no thinking to tell. Nor has one whose question
 * is not sent yet.
 */
export function askThinkingLine(
  turn: AskThinkingTurn,
  words: PointWords = DEFAULT_POINT_WORDS,
): { words: string; thinking: boolean } | null {
  if (turn.phase === "failed" || turn.answer?.status === "unavailable") {
    return null;
  }
  if (turn.thoughtMs !== undefined) {
    return { words: askThoughtFor(turn.thoughtMs), thinking: false };
  }
  if (turn.phase !== "working" || turn.step === null) return null;
  const doing = turn.steps?.filter(({ key }) => key !== SEARCH_KEY).at(-1);
  const said = doing?.label ?? ASK_COPY.thinking;
  return {
    words: inPointWords(doing?.kind ?? "other", said, words),
    thinking: true,
  };
}

/** Whether a turn has nothing to read yet, so a thread ends at its line. */
export const askStillThinking = (turn: AskThinkingTurn | undefined): boolean =>
  turn?.phase === "working" && turn.thoughtMs === undefined;
