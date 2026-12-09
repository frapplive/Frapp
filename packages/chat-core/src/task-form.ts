import {
  dueEntryFields,
  dueEntryFromTask,
  dueTimePassed,
  localIsoDate,
  splitDueEntry,
} from "@repo/formatting";
import {
  noTaskRepeatDraft,
  POINTS_ADJUSTMENT_MAX,
  TASK_PEOPLE_MAX,
  taskFirstDue,
  taskRepeatDraftFromRule,
  taskRepeatRuleOf,
  type RepeatDraft,
  type TaskProofKind,
} from "@repo/validation";

/**
 * The new app's New task form, and Edit, which is the same form (R15Calendar,
 * cutover 3A9, #7008): "the same shape as an event". Web's pane and the
 * phone's screen both hold this draft, so the two can't drift. Its rows, in
 * the board's order: People, Due (a day, then Add a time), Repeats, Proof
 * (None, Photo or Link), Points and details.
 *
 * The rules underneath are `@repo/validation`'s and `@repo/formatting`'s,
 * which today's forms use too: how a task repeats (`repeat-draft`), what
 * Mark done needs (`task-proof`) and how a due day and time are sent
 * (`date-entry`). What saving an edit asks is `taskSaveScope`.
 */
export interface TaskFormDraft {
  title: string;
  /** Who it's for, in the order picked. Each gets their own copy. */
  assigneeIds: string[];
  /** `YYYY-MM-DD`, or `null` for no due date (#5761). */
  due: string | null;
  /** `HH:MM`, or `null` for due by the end of the day. */
  dueTime: string | null;
  repeat: RepeatDraft;
  proof: TaskProofKind;
  /** Points, as typed. Blank reads as none. */
  pointsInput: string;
  description: string;
}

/** A new task's draft: for whoever the plus or the page already names. */
export function taskFormDraftFrom(
  prefill: Partial<Pick<TaskFormDraft, "title" | "assigneeIds" | "due">> = {},
): TaskFormDraft {
  return {
    title: prefill.title ?? "",
    assigneeIds: prefill.assigneeIds ?? [],
    due: prefill.due ?? null,
    dueTime: null,
    repeat: noTaskRepeatDraft(),
    proof: "none",
    pointsInput: "",
    description: "",
  };
}

/** A task as stored, for Edit to read back and compare against. */
export interface TaskFormStored {
  title: string;
  description: string | null;
  assignee_id: string | null;
  due_date: string | null;
  due_at?: string | null;
  point_reward: number | null;
  proof_kind?: TaskProofKind | null;
  /** The series' rule, on a copy of a live series; `null` otherwise. */
  recurrence_rule: string | null;
}

/** A stored task read back into the form, its due on this device's clock. */
export function taskFormDraftOf(task: TaskFormStored): TaskFormDraft {
  const { dueDate, dueTime } = splitDueEntry(dueEntryFromTask(task));
  return {
    title: task.title,
    assigneeIds: task.assignee_id ? [task.assignee_id] : [],
    due: dueDate || null,
    dueTime: dueDate ? (dueTime ?? null) : null,
    repeat: taskRepeatDraftFromRule(task.recurrence_rule),
    proof: task.proof_kind ?? "none",
    pointsInput: task.point_reward ? String(task.point_reward) : "",
    description: task.description ?? "",
  };
}

/** The draft's due as the forms type it: `YYYY-MM-DD`, with `THH:MM`. */
function dueEntryOf(draft: Pick<TaskFormDraft, "due" | "dueTime">): string {
  if (!draft.due) return "";
  return draft.dueTime ? `${draft.due}T${draft.dueTime}` : draft.due;
}

/** A person added from People's Add; someone already there stays once. */
export function withTaskFormPerson(
  draft: TaskFormDraft,
  userId: string,
): TaskFormDraft {
  if (draft.assigneeIds.includes(userId)) return draft;
  return { ...draft, assigneeIds: [...draft.assigneeIds, userId] };
}

/** A person's chip ×. */
export function withoutTaskFormPerson(
  draft: TaskFormDraft,
  userId: string,
): TaskFormDraft {
  return {
    ...draft,
    assigneeIds: draft.assigneeIds.filter((id) => id !== userId),
  };
}

/**
 * The day moved: a day taken off takes its time and its repeat with it,
 * since a repeat steps from the due day.
 */
export function withTaskFormDue(
  draft: TaskFormDraft,
  due: string | null,
): TaskFormDraft {
  if (due) return { ...draft, due };
  return { ...draft, due: null, dueTime: null, repeat: noTaskRepeatDraft() };
}

/** The form's words for what it still needs. */
export const TASK_FORM_WORDS = {
  needsTitle: "Name the task first",
  needsPeople: "Add who it's for",
  tooManyPeople: `A task can go to up to ${TASK_PEOPLE_MAX} people at once`,
  dueFirst: "Pick a due day before it repeats",
  duePassed: "That day has already passed",
  timePassed: "That time has already passed",
  points: `Points must be a whole number, up to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}`,
  /** Edit changes one person's task; several are given out from New task. */
  editOnePerson: "An edit can give the task to one person",
} as const;

/**
 * Whether Give can be pressed: a title and someone it's for, as the board's
 * New event says of Create. The rest is said when it is pressed.
 */
export function taskFormReady(draft: TaskFormDraft): boolean {
  return draft.title.trim() !== "" && draft.assigneeIds.length > 0;
}

/** Which row a problem belongs under. */
export type TaskFormField = "title" | "people" | "due" | "repeat" | "points";

export type TaskFormCheck<T> =
  { ok: true; value: T } | { ok: false; field: TaskFormField; problem: string };

/** The create body a draft makes: `POST /v1/tasks`'s. */
export interface TaskFormBody {
  title: string;
  /** One person's task. */
  assignee_id?: string;
  /** Several people, a copy each (`assignee_ids`). */
  assignee_ids?: string[];
  due_date?: string;
  due_at?: string;
  recurrence_rule?: string;
  proof_kind?: TaskProofKind;
  point_reward?: number;
  description?: string;
}

/** Points, as typed: blank is none. */
function pointsOf(input: string): number | null {
  const text = input.trim();
  if (!text) return 0;
  if (!/^\d{1,6}$/.test(text)) return null;
  const points = Number(text);
  return points <= POINTS_ADJUSTMENT_MAX ? points : null;
}

interface Checked {
  title: string;
  dueFields: { due_date?: string; due_at?: string };
  rule: string | null;
  points: number;
}

/**
 * The checks a create and an edit share, in the board's order. `kept` is an
 * edit's due as stored: a task already overdue can still be renamed, so
 * only a newly picked day or time is refused for having passed.
 */
function checkShared(
  draft: TaskFormDraft,
  now: Date,
  kept?: Pick<TaskFormDraft, "due" | "dueTime">,
): TaskFormCheck<Checked> {
  const title = draft.title.trim();
  if (!title) {
    return { ok: false, field: "title", problem: TASK_FORM_WORDS.needsTitle };
  }
  if (draft.assigneeIds.length === 0) {
    return {
      ok: false,
      field: "people",
      problem: TASK_FORM_WORDS.needsPeople,
    };
  }
  if (draft.assigneeIds.length > TASK_PEOPLE_MAX) {
    return {
      ok: false,
      field: "people",
      problem: TASK_FORM_WORDS.tooManyPeople,
    };
  }
  const keptDay = kept?.due === draft.due;
  if (draft.due && !keptDay && draft.due < localIsoDate(now)) {
    return { ok: false, field: "due", problem: TASK_FORM_WORDS.duePassed };
  }
  if (
    draft.due &&
    dueTimePassed(
      { dueDate: draft.due, dueTime: draft.dueTime },
      now,
      kept?.due ? { dueDate: kept.due, dueTime: kept.dueTime } : undefined,
    )
  ) {
    return { ok: false, field: "due", problem: TASK_FORM_WORDS.timePassed };
  }
  const entry = dueEntryOf(draft);
  let rule: string | null = null;
  if (draft.repeat.preset !== "NONE") {
    const first = entry ? taskFirstDue(entry, draft.repeat.timeZone) : null;
    if (!first) {
      return { ok: false, field: "repeat", problem: TASK_FORM_WORDS.dueFirst };
    }
    const repeat = taskRepeatRuleOf(draft.repeat, first);
    if (!repeat.ok) {
      return { ok: false, field: "repeat", problem: repeat.error };
    }
    rule = repeat.rule;
  }
  const points = pointsOf(draft.pointsInput);
  if (points === null) {
    return { ok: false, field: "points", problem: TASK_FORM_WORDS.points };
  }
  return {
    ok: true,
    value: {
      title,
      dueFields: entry ? dueEntryFields(entry) : {},
      rule,
      points,
    },
  };
}

/** The draft as a create body, or the first thing wrong with it. */
export function checkTaskForm(
  draft: TaskFormDraft,
  now: Date,
): TaskFormCheck<TaskFormBody> {
  const checked = checkShared(draft, now);
  if (!checked.ok) return checked;
  const { title, dueFields, rule, points } = checked.value;
  const body: TaskFormBody = { title, ...dueFields };
  // One person's task is theirs alone; several get a copy each.
  if (draft.assigneeIds.length === 1) body.assignee_id = draft.assigneeIds[0];
  else body.assignee_ids = [...draft.assigneeIds];
  if (rule) body.recurrence_rule = rule;
  if (draft.proof !== "none") body.proof_kind = draft.proof;
  if (points > 0) body.point_reward = points;
  const description = draft.description.trim();
  if (description) body.description = description;
  return { ok: true, value: body };
}

/** What an edit sends: only what changed (`PATCH /v1/tasks/:id`). */
export interface TaskFormEdit {
  title?: string;
  description?: string | null;
  assignee_id?: string;
  due_date?: string | null;
  due_at?: string | null;
  point_reward?: number | null;
  proof_kind?: TaskProofKind;
  /** Present when the Repeat changed; `null` stops it. */
  recurrence_rule?: string | null;
}

/**
 * The draft as an edit of `stored`: only the fields that changed, so an
 * untouched form saves nothing, and with `movesDay` for `taskSaveScope`
 * (`@repo/validation`), which decides whether to ask This task or All
 * upcoming tasks. An edit gives the task to one person; several are given
 * out from New task.
 */
export function taskFormEdit(
  stored: TaskFormStored,
  draft: TaskFormDraft,
  now: Date,
): TaskFormCheck<{ body: TaskFormEdit; movesDay: boolean }> {
  const was = taskFormDraftOf(stored);
  if (draft.assigneeIds.length > 1) {
    return {
      ok: false,
      field: "people",
      problem: TASK_FORM_WORDS.editOnePerson,
    };
  }
  const checked = checkShared(draft, now, was);
  if (!checked.ok) return checked;
  const { title, dueFields, rule, points } = checked.value;
  const body: TaskFormEdit = {};
  if (title !== stored.title.trim()) body.title = title;
  const description = draft.description.trim();
  if (description !== (stored.description ?? "").trim()) {
    body.description = description || null;
  }
  const assignee = draft.assigneeIds[0];
  if (assignee && assignee !== stored.assignee_id) body.assignee_id = assignee;
  const movesDay = draft.due !== was.due;
  if (movesDay || draft.dueTime !== was.dueTime) {
    // The day and its time go together, so the pair always agrees.
    body.due_date = dueFields.due_date ?? null;
    body.due_at = dueFields.due_at ?? null;
  }
  if (points !== (stored.point_reward ?? 0)) {
    body.point_reward = points > 0 ? points : null;
  }
  if (draft.proof !== (stored.proof_kind ?? "none")) {
    body.proof_kind = draft.proof;
  }
  if (rule !== stored.recurrence_rule) body.recurrence_rule = rule;
  return { ok: true, value: { body, movesDay } };
}
