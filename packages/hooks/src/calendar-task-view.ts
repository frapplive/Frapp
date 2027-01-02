"use client";

import { useMemo } from "react";
import { formatDay, formatDueLabel } from "@repo/formatting";
import {
  AI_SUGGESTION_COPY,
  LAST_YEAR_COPY,
  can,
  DEFAULT_POINT_WORDS,
  firstNameOf,
  mayNudgeTask,
  memberLabel,
  nudgedRecently,
  TASK_AUDIENCE_COPY,
  type PointWords,
} from "@repo/validation";
import {
  checkboxSequence,
  nextTapSequence,
  TASK_ACTION_LABELS,
  TASK_NEEDS_CHANGES_LABEL,
  TASK_STATUS_LABELS,
} from "./task-card";
import { claimLost, openTaskLine, selectOpenTasks } from "./open-task-lines";
import { errorCopy } from "./error-copy";
import {
  readTaskRows,
  rowIsOverdue,
  rowIsSentBack,
  rowStatus,
  taskScreenControls,
  type TaskRowModel,
} from "./task-page";
import {
  compareTasksByDue,
  taskDueBucket,
  TASK_DUE_BUCKET_LABELS,
  type TaskDueBucket,
} from "./task-views";
import {
  isWaitingTask,
  useAiSuggestions,
  type AiSuggestion,
} from "./use-ai-suggestions";
import { useKeptShell } from "./kept-shell";
import { onFirstTry, useFirstHold } from "./first-try";
import { useMeetings, type MeetingSummary } from "./use-meetings";
import { minutesOpening, type MinutesOpening } from "./resources-minutes";
import { useChatOnly } from "./chapter-gates";
import { lastYearRows, type LastYearRow } from "./last-year-suggestions";
import { useMemberDisplayNames } from "./use-members";
import { useNow, useNowSelect } from "./use-now";
import { usePointWords } from "./use-point-words";
import { useShellLook } from "./shell-look";
import { useActiveChapterId } from "./use-frapp-client";
import { useOpenTasks, type OpenTask } from "./use-open-tasks";
import { useOwnOpenTasks, useTasks } from "./use-tasks";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * The Tasks page (#9143), worked out once for web
 * (`apps/web/frapp/calendar/tasks-view.tsx`) and the phone
 * (`apps/mobile/frapp/calendar/tasks-view.tsx`).
 *
 * The order: for an officer, Waiting on you first (completions to confirm or
 * send back, and asks for more time), then the sections, then Up for grabs,
 * then what nobody has asked for yet: Suggested (minutes whose suggested tasks
 * wait for a decision, #7460) and This time last year (last year's events and
 * tasks, for whoever may decide them, #7811). The page's word says whose:
 * Mine, Given (an officer's), and All. `GET /v1/tasks` gives
 * everyone's tasks only to a `tasks:manage` holder, so for a member the last
 * is Up for grabs alone (Paul, 2026-12-06 on #7004: "Only Up for grabs"; no
 * new endpoint), before This time last year's events for one who may edit
 * events. Which column web gives each section is `taskColumns` (`use-tasks-view.ts`).
 *
 * Mine ends with Done: one's own tasks signed off in the last
 * `DONE_LIST_DAYS`, newest first, so a task ticked by mistake can still be
 * found (Paul, 2026-12-15).
 *
 * A row keeps at most one action (R3's rule): the tick on one's own task
 * that needs no proof, Claim on Up for grabs, or, on one's own done task
 * with no proof, its ticked box, which marks it not done (`untickOf`).
 * The tick saves at once with Undo and holds its row in place for a moment
 * (`useTaskTicks`, `task-ticks.ts`). Everything else is on the task's page.
 * A task given to many people is one row with their faces.
 * A Suggested row keeps none: it opens the event page, where the minutes'
 * suggestion card has Create task and Dismiss
 * (`spec/behavior/meetings.md` § Suggested tasks).
 */

export type TaskViewScope = "mine" | "given" | "chapter";

export const TASK_VIEW_WORDS = {
  scope: "Whose tasks",
  mine: "Mine",
  given: "Given",
  chapter: "All",
  suggested: AI_SUGGESTION_COPY.listHeading,
  suggestedTasks: AI_SUGGESTION_COPY.waiting,
  minutes: AI_SUGGESTION_COPY.meetingFallback,
  waitingOnYou: "Waiting on you",
  /** What waits, short enough for a card: whose it is and what they did. */
  finishedIt: (name: string | null) => `${name ?? "Someone"} finished it`,
  asksForTime: (name: string | null) =>
    `${name ?? "Someone"} asks for more time`,
  openTitle: "Open",
  handedIn: TASK_STATUS_LABELS.COMPLETED,
  /** One's own tasks done in the last week (`DONE_LIST_DAYS`), signed off. */
  doneRecently: "Done",
  upForGrabs: TASK_AUDIENCE_COPY.upForGrabs,
  claim: "Claim",
  claimIt: (title: string) => `Claim: ${title}`,
  claimed: "It's yours",
  claimLost: "Someone claimed it first.",
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  tick: (title: string) => `${TASK_ACTION_LABELS.complete}: ${title}`,
  /** The tick's hover word (`hover-words.ts`). */
  tickWord: TASK_ACTION_LABELS.complete,
  /** A done row's box, which takes the done back. */
  untick: (title: string) => `${TASK_ACTION_LABELS.reopen}: ${title}`,
  untickWord: TASK_ACTION_LABELS.reopen,
  /** The toast after the tick, which offers Undo. */
  markedDone: "Marked done",
  /** The toast after Undo or the done box. */
  markedNotDone: "Marked not done",
  doneToday: "Done today",
  doneOn: (day: string) => `Done ${day}`,
  open: (count: number) => `${count} open`,
  overdue: (count: number) => `${count} overdue`,
  people: (count: number) => (count === 1 ? "1 person" : `${count} people`),
  done: (count: number) => `${count} done`,
  loading: "Loading tasks",
  cantLoad: "Tasks couldn't load.",
  failed: "Couldn't save that.",
} as const;

/** How many rows a section shows before "Show all". */
export const TASK_VIEW_SECTION_ROWS = 8;

/**
 * Whether a row is the open task up for grabs an address holds
 * (`posting=`, #7713): web's `/events?…&posting=` and the phone's
 * Calendar route, where today's Activity opened it.
 */
export function isHeldPosting(
  row: { kind: string; openTaskId?: string },
  posting: string | undefined,
): boolean {
  return (
    posting !== undefined && row.kind === "open" && row.openTaskId === posting
  );
}

/**
 * The rows a section draws: the first few, or all of them when the viewer
 * asked (`showAll`) or the held posting sits past the first few. Worked out
 * from the rows each render, so a posting a refetch adds after the section
 * first drew still opens it whole (#7713 review).
 */
export function shownTaskViewRows<
  Row extends { kind: string; openTaskId?: string },
>(
  rows: readonly Row[],
  { showAll, posting }: { showAll: boolean; posting: string | undefined },
): { rows: readonly Row[]; many: boolean; whole: boolean; holds: boolean } {
  const heldAt = rows.findIndex((row) => isHeldPosting(row, posting));
  const many = rows.length > TASK_VIEW_SECTION_ROWS;
  const whole = showAll || heldAt >= TASK_VIEW_SECTION_ROWS;
  return {
    rows: many && !whole ? rows.slice(0, TASK_VIEW_SECTION_ROWS) : rows,
    many,
    whole,
    holds: heldAt !== -1,
  };
}

export type TaskViewRow =
  | {
      kind: "task";
      key: string;
      taskId: string;
      /** `RowInput.copiesOf`. */
      copies: readonly string[];
      title: string;
      meta: string;
      overdue: boolean;
      /** Whose face leads: the assignee, when it isn't the viewer's own. */
      face: string | null;
      /** The tick: the viewer's own task, done in one press. */
      tick: TaskRowModel | null;
      /** Done: its box is drawn ticked. */
      done: boolean;
      /**
       * A done row's box as a press: the viewer's own completion they may
       * still take back (`checkboxSequence`), back to In progress.
       */
      untick: TaskRowModel | null;
    }
  | {
      kind: "group";
      key: string;
      /** A copy to open: the group's page is any copy's. */
      taskId: string;
      /** `RowInput.copiesOf`. */
      copies: readonly string[];
      title: string;
      meta: string;
      overdue: boolean;
      /** The first few people's ids, for stacked faces. */
      faces: string[];
    }
  | {
      kind: "suggested";
      key: string;
      /** The minutes the suggestions came from. */
      meetingId: string;
      /**
       * Where the row opens (`minutesOpening`): the event, whose page holds
       * the suggestion card, or today's minutes page once it was deleted.
       */
      opening: MinutesOpening;
      title: string;
      meta: string;
    }
  | {
      /**
       * One of last year's suggestions (#7811): its row's press opens the
       * form filled in from it, its ⋯ has Already planned and Not this year.
       */
      kind: "last-year";
      key: string;
      suggestionId: string;
      /** Last year's event (Add to calendar) or task (Create task). */
      what: LastYearRow["kind"];
      title: string;
      meta: string;
      seed: LastYearRow["seed"];
    }
  | {
      kind: "open";
      key: string;
      openTaskId: string;
      title: string;
      meta: string;
      canClaim: boolean;
    };

export interface TaskViewSection {
  key: string;
  title: string;
  /** "4", "9 open · 3 overdue". */
  count: string | null;
  rows: TaskViewRow[];
  /**
   * Nudge all (#8003), on the Overdue heading under All for an officer:
   * every open overdue task of someone else's not nudged today, and the
   * people it reaches, by name, for the confirm. Empty once all were
   * nudged today, when the heading's Nudge all waits.
   */
  nudgeAll?: TaskNudgeAll;
}

/** What Nudge all on an Overdue heading sends (#8003). */
export interface TaskNudgeAll {
  /** The tasks not nudged in the last day, grouped by person. */
  taskIds: string[];
  /** The same tasks, one list per person, so a send never splits a person. */
  byPerson: string[][];
  /** Who it reaches, by name, each once. */
  people: string[];
}

/**
 * Nudge all's tasks among `rows` (#8003): open overdue tasks the viewer may
 * nudge as an officer, not nudged in the last day, and their people. `null`
 * when no overdue task here is one the viewer may nudge at all (only their
 * own, say), so the heading offers nothing; empty lists when every one of
 * them was nudged in the last day, so it reads All nudged.
 */
function taskNudgeAll(
  rows: readonly TaskRowModel[],
  input: { viewerId: string | null; nameOf: (id: string) => string; now: Date },
): TaskNudgeAll | null {
  const nowMs = input.now.getTime();
  const byAssignee = new Map<string, string[]>();
  let eligible = 0;
  for (const row of rows) {
    if (bucketOf(row, input.now) !== "overdue") continue;
    const facts = {
      assigneeId: row.assigneeId,
      createdBy: row.createdBy,
      done: row.isDone,
      lastNudgedAt: row.lastNudgedAt,
    };
    if (!mayNudgeTask(facts, input.viewerId, true) || !row.assigneeId) continue;
    eligible += 1;
    if (nudgedRecently(row.lastNudgedAt, nowMs)) continue;
    const theirs = byAssignee.get(row.assigneeId) ?? [];
    theirs.push(row.id);
    byAssignee.set(row.assigneeId, theirs);
  }
  if (eligible === 0) return null;
  const byPerson = [...byAssignee.values()];
  return {
    taskIds: byPerson.flat(),
    byPerson,
    people: [...byAssignee.keys()].map(input.nameOf),
  };
}

/**
 * Nudge all's sends (#8003): the server takes at most `max` tasks a request,
 * so the people are packed into requests of up to `max`, a person never split
 * across two (so each still gets one push), unless one person alone has more.
 */
export function taskNudgeBatches(
  byPerson: readonly (readonly string[])[],
  max: number,
): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  for (const theirs of byPerson) {
    if (current.length > 0 && current.length + theirs.length > max) {
      batches.push(current);
      current = [];
    }
    for (const id of theirs) {
      if (current.length === max) {
        batches.push(current);
        current = [];
      }
      current.push(id);
    }
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function nudgeAllOf(nudge: TaskNudgeAll | null): { nudgeAll?: TaskNudgeAll } {
  return nudge ? { nudgeAll: nudge } : {};
}

const BUCKET_ORDER: readonly TaskDueBucket[] = [
  "overdue",
  "today",
  "week",
  "later",
  "none",
];

function dueOf(row: TaskRowModel): string | null {
  return row.dueAt ?? row.dueDay;
}

/** Overdue first, then by day, then by time within it (`compareTasksByDue`). */
function byDue(
  a: TaskRowModel,
  b: TaskRowModel,
  now: Date = new Date(),
): number {
  return compareTasksByDue(dueFields(a, now), dueFields(b, now));
}

function dueFields(row: TaskRowModel, now: Date) {
  return {
    due_date: row.dueDay,
    due_at: row.dueAt,
    title: row.title,
    status: rowStatus(row, now).status,
  };
}

function bucketOf(row: TaskRowModel, now: Date): TaskDueBucket {
  return taskDueBucket(
    {
      due_date: row.dueDay,
      due_at: row.dueAt,
      status: rowStatus(row, now).status,
    },
    now,
  );
}

/** A task of the viewer's own that is due: which side of today it is on. */
export type DueTask = { row: TaskRowModel; overdue: boolean };

/**
 * The viewer's own open tasks that are overdue or due today, soonest first:
 * the rows Mine lists under Overdue and Today, the tasks in Needs you on the
 * channel list (#8301), and, counted, what the phone's Calendar tab and
 * web's Calendar row wear (#8300; Paul, 2026-12-19). One rule, so the count
 * and the rows can't disagree.
 */
export function dueTasks(
  rows: readonly TaskRowModel[],
  viewerId: string | null,
  now: Date,
): DueTask[] {
  if (!viewerId) return [];
  const due: DueTask[] = [];
  for (const row of rows) {
    if (row.assigneeId !== viewerId || row.isDone) continue;
    const bucket = bucketOf(row, now);
    if (bucket === "overdue" || bucket === "today") {
      due.push({ row, overdue: bucket === "overdue" });
    }
  }
  return due.sort((a, b) => byDue(a.row, b.row));
}

/** The caller's own open tasks (#8448) as rows; `null` until they are read. */
export function useOwnOpenTaskRows({
  enabled = true,
}: { enabled?: boolean } = {}): {
  rows: TaskRowModel[] | null;
  isError: boolean;
} {
  const tasks = useOwnOpenTasks({ enabled });
  const rows = useMemo(
    () => (tasks.data === undefined ? null : readTaskRows(tasks.data)),
    [tasks.data],
  );
  return { rows, isError: tasks.isError };
}

/**
 * How many `dueTasks` the caller has, moving with the clock via
 * {@link useNowSelect} so the caller re-renders only when the count changes.
 * 0 while the list is unknown.
 */
export function useDueTaskCount(options: { enabled?: boolean } = {}): number {
  const { rows } = useOwnOpenTaskRows(options);
  const viewerId = useViewerUserId();
  return useNowSelect((nowMs) =>
    rows === null ? 0 : dueTasks(rows, viewerId, new Date(nowMs)).length,
  );
}

/**
 * How far back Mine's Done list reaches: a task signed off as it was marked
 * (no points, no proof) leaves every other list at once, so this is where a
 * stray tick can be seen and taken back (Paul, 2026-12-15).
 */
const DONE_LIST_DAYS = 7;

/** When it was done: marked, or failing that, signed off. */
function doneAt(row: TaskRowModel): number {
  const at = Date.parse(row.completedAt ?? row.confirmedAt ?? "");
  return Number.isNaN(at) ? 0 : at;
}

/** "Done today", "Done December 12": a done row's line, not its due date. */
function doneLine(row: TaskRowModel, now: Date): string | null {
  const at = doneAt(row);
  if (at === 0) return null;
  const when = new Date(at);
  return when.toDateString() === now.toDateString()
    ? TASK_VIEW_WORDS.doneToday
    : TASK_VIEW_WORDS.doneOn(formatDay(when, now) ?? "");
}

/**
 * A done row's box as a press: Mark not done, while the server takes it
 * and the task has no proof. Reopening drops a handed-in photo, link or note
 * (`reopenCompletion`), which no Undo brings back, so a proof task is taken
 * back from its own page, never by one press on a list.
 */
export function untickOf(row: TaskRowModel): TaskRowModel | null {
  if (!row.isDone || row.proofKind !== "none") return null;
  return checkboxSequence(row)[0] === "IN_PROGRESS" ? row : null;
}

/** The one press a row of one's own keeps: Mark done, when nothing is asked. */
export function tickOf(row: TaskRowModel): TaskRowModel | null {
  if (row.isDone || row.proofKind !== "none" || rowIsSentBack(row)) return null;
  return nextTapSequence(row.storedStatus, row.displayStatus).length > 0
    ? row
    : null;
}

type RowInput = {
  viewerId: string | null;
  nameOf: (id: string) => string;
  /**
   * Everyone's copies of a task given to many, done ones too, else its own id
   * alone: its page goes from one person's to the next, and its row is the
   * open one for each of them.
   */
  copiesOf: (row: TaskRowModel) => readonly string[];
  now: Date;
};

function taskRow(row: TaskRowModel, input: RowInput): TaskViewRow {
  const mine = row.assigneeId === input.viewerId;
  const due = row.isDone
    ? doneLine(row, input.now)
    : formatDueLabel(dueOf(row), input.now);
  return {
    kind: "task",
    key: `task:${row.id}`,
    taskId: row.id,
    copies: input.copiesOf(row),
    title: row.title,
    meta: [
      due,
      mine || !row.assigneeId ? null : input.nameOf(row.assigneeId),
      rowIsSentBack(row) ? TASK_NEEDS_CHANGES_LABEL : null,
    ]
      .filter((part): part is string => !!part)
      .join(" · "),
    overdue: !row.isDone && rowIsOverdue(row, input.now),
    face: mine ? null : row.assigneeId,
    tick: mine ? tickOf(row) : null,
    done: row.isDone,
    untick: mine ? untickOf(row) : null,
  };
}

/**
 * Tasks as rows, a group's copies folded into one: "Due today · 50 people
 * · 31 done", with the first faces.
 */
function foldGroups(
  rows: readonly TaskRowModel[],
  input: RowInput,
): { item: TaskViewRow; lead: TaskRowModel }[] {
  const groups = new Map<string, TaskRowModel[]>();
  const out: { item: TaskViewRow; lead: TaskRowModel }[] = [];
  for (const row of rows) {
    if (!row.groupId) {
      out.push({ item: taskRow(row, input), lead: row });
      continue;
    }
    const copies = groups.get(row.groupId);
    if (copies) copies.push(row);
    else groups.set(row.groupId, [row]);
  }
  for (const [groupId, copies] of groups) {
    if (copies.length === 1) {
      out.push({ item: taskRow(copies[0]!, input), lead: copies[0]! });
      continue;
    }
    const sorted = [...copies].sort((a, b) => byDue(a, b, input.now));
    const lead = sorted[0]!;
    const total = lead.group?.total ?? copies.length;
    const done = lead.group?.done ?? copies.filter((c) => c.isDone).length;
    out.push({
      lead,
      item: {
        kind: "group",
        key: `group:${groupId}`,
        taskId: lead.id,
        copies: input.copiesOf(lead),
        title: lead.title,
        meta: [
          formatDueLabel(dueOf(lead), input.now),
          TASK_VIEW_WORDS.people(total),
          done > 0 ? TASK_VIEW_WORDS.done(done) : null,
        ]
          .filter((part): part is string => !!part)
          .join(" · "),
        overdue: copies.some(
          (copy) => !copy.isDone && rowIsOverdue(copy, input.now),
        ),
        faces: sorted
          .flatMap((copy) => (copy.assigneeId ? [copy.assigneeId] : []))
          .slice(0, 5),
      },
    });
  }
  return out;
}

/** Open tasks in due sections: Overdue, Today, This week, Later, No due date. */
function dueSections(
  rows: readonly TaskRowModel[],
  input: RowInput,
  keyPrefix: string,
  { nudgeOverdue = false }: { nudgeOverdue?: boolean } = {},
): TaskViewSection[] {
  const folded = foldGroups(
    [...rows].sort((a, b) => byDue(a, b, input.now)),
    input,
  );
  return BUCKET_ORDER.flatMap((bucket) => {
    const inBucket = folded.filter(
      ({ lead }) => bucketOf(lead, input.now) === bucket,
    );
    if (inBucket.length === 0) return [];
    return [
      {
        key: `${keyPrefix}:${bucket}`,
        title: TASK_DUE_BUCKET_LABELS[bucket],
        count: String(inBucket.length),
        rows: inBucket.map(({ item }) => item),
        ...(nudgeOverdue && bucket === "overdue"
          ? nudgeAllOf(taskNudgeAll(rows, input))
          : {}),
      },
    ];
  });
}

function upForGrabsSection(
  postings: readonly OpenTask[],
  now: Date,
  words: PointWords,
): TaskViewSection[] {
  if (postings.length === 0) return [];
  return [
    {
      key: "up-for-grabs",
      title: TASK_VIEW_WORDS.upForGrabs,
      count: String(postings.length),
      rows: postings.map((posting) => ({
        kind: "open",
        key: `open:${posting.id}`,
        openTaskId: posting.id,
        title: posting.title,
        meta: openTaskLine(posting, now, words),
        canClaim: posting.viewer_can_claim === true,
      })),
    },
  ];
}

/**
 * Suggested (#7460): one row per minutes whose suggested tasks wait,
 * the newest meeting first, titled by the meeting and its day with how
 * many wait. Only suggestions from minutes: Ask's own task cards stay
 * in Ask, and last year's events are another kind.
 */
function suggestedSection(
  suggestions: readonly AiSuggestion[],
  meetings: readonly MeetingSummary[],
  now: Date,
): TaskViewSection[] {
  const counts = new Map<string, number>();
  for (const item of suggestions) {
    if (!isWaitingTask(item) || item.source.type !== "meeting") continue;
    counts.set(item.source.id, (counts.get(item.source.id) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const byId = new Map(meetings.map((meeting) => [meeting.id, meeting]));
  const startOf = (meetingId: string) =>
    byId.get(meetingId)?.event_start_time ?? "";
  let total = 0;
  const ordered = [...counts].sort(([a], [b]) =>
    startOf(b).localeCompare(startOf(a)),
  );
  const rows: TaskViewRow[] = ordered.map(([meetingId, count]) => {
    total += count;
    const meeting = byId.get(meetingId);
    return {
      kind: "suggested",
      key: `suggested:${meetingId}`,
      meetingId,
      opening: minutesOpening(meetingId, meeting),
      title: meeting?.event_name ?? TASK_VIEW_WORDS.minutes,
      meta: [
        meeting ? formatDay(meeting.event_start_time, now) : null,
        TASK_VIEW_WORDS.suggestedTasks(count),
      ]
        .filter((part): part is string => !!part)
        .join(" · "),
    };
  });
  return [
    {
      key: "suggested",
      title: TASK_VIEW_WORDS.suggested,
      count: String(total),
      rows,
    },
  ];
}

/**
 * This time last year (#7811; Paul's pick, 2026-12-16), last on the page:
 * last year's events and tasks the chapter hasn't got this year, each
 * decided in place.
 */
function lastYearSection(
  suggestions: readonly AiSuggestion[],
): TaskViewSection[] {
  const rows = lastYearRows(suggestions);
  if (rows.length === 0) return [];
  return [
    {
      key: "last-year",
      title: LAST_YEAR_COPY.heading,
      count: String(rows.length),
      rows: rows.map(({ kind, ...row }) => ({
        ...row,
        kind: "last-year",
        what: kind,
      })),
    },
  ];
}

/**
 * What waits on a task manager: a completion to confirm or send back, and an
 * ask for more time. Nobody signs off their own.
 */
function waitingOnYou({
  tasks,
  viewerId,
  canManage,
}: {
  tasks: readonly TaskRowModel[];
  viewerId: string | null;
  canManage: boolean;
}): TaskRowModel[] {
  if (!canManage) return [];
  return tasks.filter((row) => {
    if (row.assigneeId === viewerId) return false;
    const controls = taskScreenControls({
      row,
      viewerId,
      canManage,
      toggleRefused: false,
    });
    return controls.confirm || asksForTime(row);
  });
}

const asksForTime = (row: TaskRowModel) =>
  row.extension?.status === "pending" && !row.isDone;

/** Whose it is and what they did, as its card says it: "Aaron finished it". */
function waitingLine(
  row: TaskRowModel,
  nameFor: (userId: string) => string | null | undefined,
): string {
  const name = (row.assigneeId && nameFor(row.assigneeId)) || null;
  const words = asksForTime(row)
    ? TASK_VIEW_WORDS.asksForTime
    : TASK_VIEW_WORDS.finishedIt;
  return words(name && firstNameOf(name));
}

/** One thing waiting on a task manager, as its card says it. */
export type WaitingOnYou = {
  taskId: string;
  title: string;
  /** `waitingLine`. */
  line: string;
  /** Whose it is, for their face. */
  from: string | null;
};

/**
 * The same, over the Calendar's days, from the read those days are from. Null
 * while something waits and whether it waits on the viewer isn't known yet:
 * the days under it hold until then, since it would push them down.
 */
export function useWaitingOnYou(taskRows: unknown): WaitingOnYou[] | null {
  const { nameFor } = useMemberDisplayNames();
  const kept = useKeptShell();
  const viewerId = useViewerUserId() ?? kept?.me?.id ?? null;
  const permissionsQuery = useMyPermissions();
  const { permissions } = useShellLook().access;
  const unknown = permissions === undefined && onFirstTry(permissionsQuery);
  const canManage = unknown || can("tasks:manage", permissions);
  const waiting = useMemo(
    () =>
      waitingOnYou({
        tasks: readTaskRows(taskRows),
        viewerId,
        canManage,
      }).map((row) => ({
        taskId: row.id,
        title: row.title,
        line: waitingLine(row, nameFor),
        from: row.assigneeId,
      })),
    [taskRows, viewerId, canManage, nameFor],
  );
  return unknown && waiting.length > 0 ? null : waiting;
}

/** Everything the Tasks view lists, in order, for one scope. */
export function calendarTaskView(input: {
  tasks: readonly TaskRowModel[];
  open: readonly OpenTask[];
  /** The waiting suggestions (`GET /v1/ai/suggestions`), read for an officer. */
  suggestions?: readonly AiSuggestion[];
  /**
   * The minutes the viewer may read, to name a suggestion's meeting and
   * open its event. Null while they load: Suggested waits for them, so a
   * row never shows unnamed or opens the wrong page.
   */
  meetings?: readonly MeetingSummary[] | null;
  scope: TaskViewScope;
  viewerId: string | null;
  canManage: boolean;
  nameFor: (userId: string) => string | null | undefined;
  now: Date;
  /** The chapter's word for points (#7551); the default when left out. */
  pointWords?: PointWords;
}): TaskViewSection[] {
  const { tasks, scope, viewerId, canManage, now } = input;
  const words = input.pointWords ?? DEFAULT_POINT_WORDS;
  const open = selectOpenTasks([...input.open]);
  const copies = new Map<string, string[]>();
  for (const { id, groupId } of tasks) {
    if (groupId) copies.set(groupId, [...(copies.get(groupId) ?? []), id]);
  }
  const lines: RowInput = {
    viewerId,
    nameOf: (userId) => memberLabel(input.nameFor(userId) ?? null, userId),
    copiesOf: ({ id, groupId }) =>
      (groupId !== null && copies.get(groupId)) || [id],
    now,
  };

  // Last year's suggestions are read for whoever may decide one (an
  // event's takes Edit events, a task's Manage tasks, #4549), and the
  // server lists only those this viewer may, so they show as listed.
  const last = lastYearSection(input.suggestions ?? []);

  // A member with All: Up for grabs alone (Paul, #7004).
  if (scope === "chapter" && !canManage) {
    return [
      ...upForGrabsSection(
        open.filter((posting) => posting.viewer_can_claim === true),
        now,
        words,
      ),
      ...last,
    ];
  }
  if (canManage && input.meetings !== null) {
    last.unshift(
      ...suggestedSection(input.suggestions ?? [], input.meetings ?? [], now),
    );
  }

  const sections: TaskViewSection[] = [];
  if (canManage) {
    const waiting = waitingOnYou(input);
    if (waiting.length > 0) {
      sections.push({
        key: "waiting",
        title: TASK_VIEW_WORDS.waitingOnYou,
        count: String(waiting.length),
        rows: waiting.map((row) => ({
          kind: "task",
          key: `waiting:${row.id}`,
          taskId: row.id,
          // One person's, whoever else has it.
          copies: [row.id],
          title: row.title,
          meta: waitingLine(row, input.nameFor),
          overdue: false,
          face: row.assigneeId,
          tick: null,
          done: false,
          untick: null,
        })),
      });
    }
  }

  if (scope === "mine") {
    const mine = tasks.filter((row) => row.assigneeId === viewerId);
    sections.push(
      ...dueSections(
        mine.filter((row) => !row.isDone),
        lines,
        "mine",
      ),
    );
    const handedIn = mine.filter((row) => row.isDone && !row.pointsAwarded);
    if (handedIn.length > 0) {
      sections.push({
        key: "handed-in",
        title: TASK_VIEW_WORDS.handedIn,
        count: String(handedIn.length),
        rows: handedIn
          .sort((a, b) => byDue(a, b, input.now))
          .map((row) => taskRow(row, lines)),
      });
    }
    const since = now.getTime() - DONE_LIST_DAYS * 24 * 60 * 60 * 1000;
    const doneRecently = mine
      .filter((row) => row.isDone && row.pointsAwarded && doneAt(row) >= since)
      .sort((a, b) => doneAt(b) - doneAt(a));
    if (doneRecently.length > 0) {
      sections.push({
        key: "done",
        title: TASK_VIEW_WORDS.doneRecently,
        count: String(doneRecently.length),
        rows: doneRecently.map((row) => taskRow(row, lines)),
      });
    }
    sections.push(
      ...upForGrabsSection(
        open.filter((posting) => posting.viewer_can_claim === true),
        now,
        words,
      ),
    );
    return [...sections, ...last];
  }

  if (scope === "given") {
    const given = tasks.filter(
      (row) => row.createdBy === viewerId && !row.isDone,
    );
    const folded = foldGroups(
      [...given].sort((a, b) => byDue(a, b, input.now)),
      lines,
    );
    if (folded.length > 0) {
      const overdue = folded.filter(
        ({ item }) =>
          (item.kind === "task" || item.kind === "group") && item.overdue,
      ).length;
      sections.push({
        key: "given",
        title: TASK_VIEW_WORDS.openTitle,
        count: [
          TASK_VIEW_WORDS.open(folded.length),
          overdue > 0 ? TASK_VIEW_WORDS.overdue(overdue) : null,
        ]
          .filter((part): part is string => !!part)
          .join(" · "),
        rows: folded.map(({ item }) => item),
      });
    }
    sections.push(
      ...upForGrabsSection(
        open.filter((posting) => posting.created_by === viewerId),
        now,
        words,
      ),
    );
    return [...sections, ...last];
  }

  sections.push(
    ...dueSections(
      tasks.filter((row) => !row.isDone),
      lines,
      "chapter",
      { nudgeOverdue: true },
    ),
  );
  return [...sections, ...upForGrabsSection(open, now, words), ...last];
}

/** A scope named in an address (`?whose=`), else Mine. */
export function taskViewScopeOf(
  value: string | null | undefined,
): TaskViewScope {
  return value === "given" || value === "chapter" ? value : "mine";
}

/**
 * The scopes this viewer is offered. Someone who can't manage tasks sees only
 * what is up for grabs of the rest of the chapter's, so that is what theirs is
 * called.
 */
export function taskViewScopes(
  canManage: boolean,
): { value: TaskViewScope; label: string }[] {
  return [
    { value: "mine", label: TASK_VIEW_WORDS.mine },
    ...(canManage
      ? [{ value: "given" as const, label: TASK_VIEW_WORDS.given }]
      : []),
    {
      value: "chapter",
      label: canManage ? TASK_VIEW_WORDS.chapter : TASK_VIEW_WORDS.upForGrabs,
    },
  ];
}

/**
 * The Tasks page's reads and its sections, for one scope. `GET /v1/tasks` is
 * the Calendar's read as well, so it is shared.
 */
export function useCalendarTaskView(asked: TaskViewScope) {
  const nowMs = useNow();
  const viewerId = useViewerUserId();
  const permissionsQuery = useMyPermissions();
  const permissions = permissionsQuery.data?.permissions as
    readonly string[] | undefined;
  const shownPermissions = useShellLook().access.permissions;
  // Named from what this device kept until the live ones land, so an
  // officer's third view doesn't arrive late and push the last one.
  const scopes = taskViewScopes(can("tasks:manage", shownPermissions));
  // One left on by someone who has since lost it falls back to their own.
  const scope = scopes.some(({ value }) => value === asked) ? asked : "mine";
  const canManage = can("tasks:manage", permissions);
  // Suggestions from minutes are a task manager's (#7460); last year's
  // events are also for whoever may edit events (#7811, `ai.md` § Who
  // sees one).
  // Deciding one makes a task or an event, so a chat only chapter is shown
  // none (#8877).
  const chatOnly = useChatOnly();
  const readsSuggestions =
    !chatOnly && (canManage || can("events:update", permissions));
  const tasksQuery = useTasks();
  const openQuery = useOpenTasks();
  // Suggested is an officer's (#7460). The server lists only what the
  // caller could accept, so these reads are skipped for anyone else.
  const suggestionsQuery = useAiSuggestions({
    enabled: readsSuggestions,
  });
  const readsMeetings =
    readsSuggestions &&
    canManage &&
    (suggestionsQuery.data?.items ?? []).some(
      (item) => isWaitingTask(item) && item.source.type === "meeting",
    );
  const meetingsQuery = useMeetings({ enabled: readsMeetings });
  const { nameFor } = useMemberDisplayNames();
  // Read by its two words, so the list isn't rebuilt on every render.
  const { point, points } = usePointWords();
  // Suggested waits for the minutes that name its rows; a failed read
  // still lists them, unnamed, opening today's minutes page.
  const meetingsWait =
    meetingsQuery.data === undefined && !meetingsQuery.isError;
  const sections = useMemo(
    () =>
      calendarTaskView({
        tasks: readTaskRows(tasksQuery.data),
        open: openQuery.data ?? [],
        suggestions: readsSuggestions
          ? (suggestionsQuery.data?.items ?? [])
          : [],
        meetings: meetingsWait ? null : (meetingsQuery.data ?? []),
        scope,
        viewerId,
        canManage,
        nameFor,
        now: new Date(nowMs),
        pointWords: { point, points },
      }),
    [
      tasksQuery.data,
      openQuery.data,
      suggestionsQuery.data,
      meetingsQuery.data,
      meetingsWait,
      scope,
      viewerId,
      canManage,
      readsSuggestions,
      nameFor,
      nowMs,
      point,
      points,
    ],
  );
  const unread = tasksQuery.data === undefined && !tasksQuery.isError;
  // An officer's view also waits for Suggested, which stands beside the rest
  // on a wide page, so nothing makes room for it as it arrives. Another page
  // can read the minutes at any time, so only a read this one asked for holds
  // it, and nothing takes the list away once it is drawn.
  const held = useFirstHold(
    unread ||
      onFirstTry(permissionsQuery) ||
      (readsSuggestions && onFirstTry(suggestionsQuery)) ||
      (readsMeetings && onFirstTry(meetingsQuery)),
    useActiveChapterId() ?? undefined,
  );
  return {
    sections,
    canManage,
    scopes,
    /** The one shown: the one asked for, or yours when it isn't offered. */
    scope,
    loading: unread || held,
    failed: tasksQuery.data === undefined && tasksQuery.isError,
    retrying: tasksQuery.isFetching,
    retry: () => {
      void tasksQuery.refetch();
      void openQuery.refetch();
      if (readsSuggestions) void suggestionsQuery.refetch();
      if (canManage && meetingsQuery.isError) void meetingsQuery.refetch();
    },
  };
}

export type CalendarTaskViewData = ReturnType<typeof useCalendarTaskView>;

/**
 * What a failed Claim says, wherever it is pressed (Calendar's Up for
 * grabs row, a posting's page, on web and the phone): a claim that got
 * there first by name, anything else as the shared write failure.
 */
export function claimProblem(error: unknown): string {
  return claimLost(error)
    ? TASK_VIEW_WORDS.claimLost
    : `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}`;
}
