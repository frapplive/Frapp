import {
  dueEntryFields,
  dueEntryFromTask,
  dueTimePassed,
  localIsoDate,
  splitDueEntry,
} from "@repo/formatting";
import {
  midSentence,
  MINUTES_DRAFT_COPY,
  NO_BASE_ROLE_ENTRY,
  noTaskRepeatDraft,
  TASK_EXTENSION_COPY,
  TASK_FOLLOWER_COPY,
  TASK_PEOPLE_MAX,
  TASK_REPEAT_NEEDS_DUE_DATE,
  TASK_SUBTASK_TITLE_MAX_LENGTH,
  TASK_SUBTASKS_MAX,
  TASK_TITLE_MAX_LENGTH,
  TASK_AUDIENCE_COPY,
  taskFirstDue,
  taskRepeatDraftFromRule,
  taskRepeatRuleOf,
  taskRepeatSummary,
  taskSaveScope,
  taskWhoAdded,
  taskWhoChapter,
  taskWhoRequest,
  tooLongRefusal,
  type RepeatDraft,
  type TaskProofKind,
  type TaskWhoChapter,
  type TaskWhoOpenTaskFields,
  type TaskWhoSet,
  raised,
  type PointWords,
} from "@repo/validation";
import { pointsFromInput, POINTS_INPUT_PROBLEM } from "./points-input";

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
  /**
   * A set in place of people (2026-12-17): the chapter, a role, a tier or a
   * class, each of whose members gets a copy (or, up for grabs, may claim
   * it). Or Everyone the meeting invites, kept from a suggested task whose
   * minutes said so (`meeting_invited`, #7533): read at accept time, so the
   * form sends no who while it is kept. Picking a person replaces either,
   * and picking a set replaces the people.
   */
  audience: TaskFormAudience;
  /** `YYYY-MM-DD`, or `null` for no due date (#5761). */
  due: string | null;
  /** `HH:MM`, or `null` for due by the end of the day. */
  dueTime: string | null;
  repeat: RepeatDraft;
  proof: TaskProofKind;
  /** Points, as typed. Blank reads as none. */
  pointsInput: string;
  description: string;
  /**
   * Its steps (subtasks, #4003), in order: a new task's only, as today's
   * New task, whose Edit has no steps either (`PATCH /v1/tasks/:id` takes
   * none; steps have their own routes).
   */
  steps: string[];
  /**
   * The tier, role or group it is from (#5473, `tier:<id>` …), or `null`
   * for from its creator alone. Not on a repeating task yet.
   */
  followedBy: string | null;
  /** A fixed deadline (#6096): no more time, urgent to whoever has it. */
  fixedDeadline: boolean;
  /**
   * Up for grabs (#4295): one task the first to claim it gets, among the
   * people picked, or the whole chapter with nobody picked. A new task's
   * only; it needs a due day and can't repeat.
   */
  upForGrabs: boolean;
}

/**
 * A who the form holds in place of people: everyone the meeting invites,
 * or a set picked in People's finder.
 */
export type TaskFormAudience = "invited" | TaskWhoSet | TaskFormAnyone | null;

/**
 * Up for grabs' own chapter, once it adds someone the chapter leaves out
 * (#8816): nobody picked Everyone, so it goes when the switch does.
 */
interface TaskFormAnyone extends TaskWhoChapter {
  implied: true;
}

const isImplied = (audience: TaskFormAudience): audience is TaskFormAnyone =>
  audience !== null && audience !== "invited" && "implied" in audience;

/**
 * Whether the set People shows can be taken off. Up for grabs, the chapter
 * can't: it is who may claim the task with nobody picked, so taking it off
 * would change nothing.
 */
export function taskFormSetRemovable(
  draft: Pick<TaskFormDraft, "audience" | "upForGrabs">,
): boolean {
  const set = taskFormSet(draft);
  return set !== null && !(draft.upForGrabs && set.kind === "chapter");
}

/** The set People holds, or null for people or Everyone invited. */
export function taskFormSet(
  draft: Pick<TaskFormDraft, "audience">,
): TaskWhoSet | null {
  const { audience } = draft;
  return audience && audience !== "invited" ? audience : null;
}

/**
 * The chapter, where the task is for everyone in it: picked in People, or up
 * for grabs with nobody picked, which anyone may claim. Null otherwise.
 */
export function taskFormChapter(
  draft: Pick<TaskFormDraft, "assigneeIds" | "audience" | "upForGrabs">,
): TaskWhoChapter | null {
  const set = taskFormSet(draft);
  if (set) return set.kind === "chapter" ? set : null;
  return draft.upForGrabs && !hasWho(draft) ? taskWhoChapter() : null;
}

/**
 * Whose the form's card says the task is, as the task's own page will: a
 * dashed box for whoever claims it, one other person's face, many people's
 * symbol, and else a box, the viewer's own or nobody's yet.
 */
export type TaskFormWhose =
  | { kind: "box"; box: "free" | "open" }
  | { kind: "face"; userId: string }
  | { kind: "people" };

export function taskFormWhose(
  draft: Pick<TaskFormDraft, "assigneeIds" | "audience" | "upForGrabs">,
  viewerId: string | null,
): TaskFormWhose {
  if (draft.upForGrabs) return { kind: "box", box: "free" };
  if (isGroupWho(draft)) return { kind: "people" };
  const [userId] = draft.assigneeIds;
  return userId && userId !== viewerId
    ? { kind: "face", userId }
    : { kind: "box", box: "open" };
}

/** A new task's draft: for whoever the plus or the page already names. */
export function taskFormDraftFrom(
  prefill: Partial<Pick<TaskFormDraft, "title" | "assigneeIds" | "due">> = {},
): TaskFormDraft {
  return {
    title: prefill.title ?? "",
    assigneeIds: prefill.assigneeIds ?? [],
    audience: null,
    due: prefill.due ?? null,
    dueTime: null,
    repeat: noTaskRepeatDraft(),
    proof: "none",
    pointsInput: "",
    description: "",
    steps: [],
    followedBy: null,
    fixedDeadline: false,
    upForGrabs: false,
  };
}

/**
 * A draft with every row's field, for one kept by an older build before
 * Steps, From, Fixed deadline and Up for grabs were rows (#7897).
 */
export function withTaskFormDefaults(draft: TaskFormDraft): TaskFormDraft {
  return {
    ...draft,
    steps: draft.steps ?? [],
    followedBy: draft.followedBy ?? null,
    fixedDeadline: draft.fixedDeadline ?? false,
    upForGrabs: draft.upForGrabs ?? false,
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
  /**
   * The series' rule, on a copy of a series that still makes copies
   * (`taskSeriesLive`); `null` otherwise, an ended series included. Only
   * such a copy's Repeat can change: a one-off task starts no series.
   */
  recurrence_rule: string | null;
  /** `tier:<id>` / `role:<id>` / `group:<id>`, or `null` (#5473). */
  followed_by?: string | null;
  fixed_deadline?: boolean | null;
}

/** A stored task read back into the form, its due on this device's clock. */
export function taskFormDraftOf(task: TaskFormStored): TaskFormDraft {
  const { dueDate, dueTime } = splitDueEntry(dueEntryFromTask(task));
  return {
    title: task.title,
    assigneeIds: task.assignee_id ? [task.assignee_id] : [],
    audience: null,
    due: dueDate || null,
    dueTime: dueDate ? (dueTime ?? null) : null,
    repeat: taskRepeatDraftFromRule(task.recurrence_rule),
    proof: task.proof_kind ?? "none",
    pointsInput: task.point_reward ? String(task.point_reward) : "",
    description: task.description ?? "",
    steps: [],
    followedBy: task.followed_by ?? null,
    fixedDeadline: !!task.fixed_deadline,
    upForGrabs: false,
  };
}

/**
 * A suggested task as Change before creating opens it: from minutes
 * (3B7) or an Ask card (#7367), whose repeat, points and proof the form
 * opens set (#6692), so Create task never makes something the card
 * wouldn't. Who is the people the card named, or everyone the meeting
 * invites (#7533).
 */
export interface TaskFormSeed {
  title: string;
  description: string | null;
  assigneeIds: string[];
  /** `"invited"` for a `meeting_invited` suggestion: Everyone invited. */
  audience?: TaskFormAudience;
  /** `YYYY-MM-DD`, or `null` for none. */
  due: string | null;
  dueAt?: string | null;
  recurrenceRule?: string | null;
  pointReward?: number | null;
  proofKind?: TaskProofKind | null;
  /** One task for whoever claims it first, on a suggestion that is one. */
  upForGrabs?: boolean;
  /** A Duplicate's steps, From and fixed deadline (#7897). */
  steps?: readonly string[];
  followedBy?: string | null;
  fixedDeadline?: boolean;
  /** Keeps what is typed under this name, for a form left and come back to. */
  keptAs?: string;
}

/** A suggested task's draft, for Change before creating. */
export function taskFormDraftOfSeed(seed: TaskFormSeed): TaskFormDraft {
  return {
    ...taskFormDraftOf({
      title: seed.title,
      description: seed.description,
      assignee_id: null,
      due_date: seed.due,
      due_at: seed.dueAt ?? null,
      point_reward: seed.pointReward ?? null,
      proof_kind: seed.proofKind ?? null,
      recurrence_rule: seed.recurrenceRule ?? null,
      followed_by: seed.followedBy ?? null,
      fixed_deadline: seed.fixedDeadline ?? false,
    }),
    steps: [...(seed.steps ?? [])],
    upForGrabs: seed.upForGrabs ?? false,
    assigneeIds: [...seed.assigneeIds],
    // Everyone invited stands in for people, never beside them.
    audience: seed.assigneeIds.length > 0 ? null : (seed.audience ?? null),
  };
}

/** The draft's due as the forms type it: `YYYY-MM-DD`, with `THH:MM`. */
export function dueEntryOf(
  draft: Pick<TaskFormDraft, "due" | "dueTime">,
): string {
  if (!draft.due) return "";
  return draft.dueTime ? `${draft.due}T${draft.dueTime}` : draft.due;
}

/**
 * A person added from People's Add; someone already there stays once. A
 * pick replaces Everyone invited (#7533), as a pick on the card does.
 */
export function withTaskFormPerson(
  draft: TaskFormDraft,
  userId: string,
): TaskFormDraft {
  if (draft.assigneeIds.includes(userId)) return draft;
  return {
    ...draft,
    assigneeIds: [...draft.assigneeIds, userId],
    audience: null,
  };
}

/**
 * Everyone invited, or a set, picked in People's finder: it replaces the
 * people, and whichever set was there.
 */
export function withTaskFormAudience(
  draft: TaskFormDraft,
  audience: Exclude<TaskFormAudience, null> = "invited",
): TaskFormDraft {
  return { ...draft, assigneeIds: [], audience };
}

/**
 * Everyone invited's or a set's chip ×, or its line unticked: People asks for
 * who again. A role added beside Everyone stays, as it does on an event, and
 * the task is then for it; two can't be one task's set.
 */
export function withoutTaskFormAudience(draft: TaskFormDraft): TaskFormDraft {
  const set = taskFormSet(draft);
  const [added, ...more] = set?.kind === "chapter" ? taskWhoAdded(set) : [];
  const stays =
    added && added !== NO_BASE_ROLE_ENTRY && more.length === 0 ? added : null;
  return { ...draft, audience: stays ? { kind: "role", id: stays } : null };
}

/**
 * Up for grabs turned on or off. Off, a chapter it stood in for goes too, so
 * the form asks who the task is for rather than giving everyone a copy.
 */
export function withTaskFormUpForGrabs(
  draft: TaskFormDraft,
  upForGrabs: boolean,
): TaskFormDraft {
  const audience =
    !upForGrabs && isImplied(draft.audience) ? null : draft.audience;
  return { ...draft, upForGrabs, audience };
}

/**
 * One of those Everyone leaves out, added to this task or put back (#8816):
 * `entry` is a role's id or `NO_BASE_ROLE_ENTRY`. Only a task for the
 * chapter has them.
 */
export function withTaskFormLeftOut(
  draft: TaskFormDraft,
  entry: string,
  added: boolean,
): TaskFormDraft {
  const chapter = taskFormChapter(draft);
  if (!chapter) return draft;
  const others = taskWhoAdded(chapter).filter((held) => held !== entry);
  const adds = added ? [...others, entry] : others;
  const next = taskWhoChapter(adds);
  if (draft.audience !== null && !isImplied(draft.audience)) {
    return withTaskFormAudience(draft, next);
  }
  return adds.length > 0
    ? withTaskFormAudience(draft, { ...next, implied: true })
    : { ...draft, audience: null };
}

/** Whether People holds anyone: picked people, a set, or Everyone invited. */
function hasWho(draft: Pick<TaskFormDraft, "assigneeIds" | "audience">) {
  return draft.assigneeIds.length > 0 || draft.audience !== null;
}

/**
 * Whether the task goes out as copies: several people, a set, or Everyone
 * invited. Such a task can't repeat yet (`spec/behavior/tasks.md` § Not yet).
 */
function isGroupWho(draft: Pick<TaskFormDraft, "assigneeIds" | "audience">) {
  return draft.assigneeIds.length > 1 || draft.audience !== null;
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
 * The day moved. A day taken off takes its time with it; Repeat stays as
 * set, and the form asks for a day again ({@link TASK_FORM_WORDS}.dueFirst)
 * rather than quietly stopping a series.
 */
export function withTaskFormDue(
  draft: TaskFormDraft,
  due: string | null,
): TaskFormDraft {
  if (due) return { ...draft, due };
  return { ...draft, due: null, dueTime: null };
}

/** The form's words for what it still needs. */
export const TASK_FORM_WORDS = {
  needsTitle: "Name the task first",
  titleTooLong: tooLongRefusal("the task's name", TASK_TITLE_MAX_LENGTH),
  needsPeople: "Add who it's for",
  tooManyPeople: `A task can go to up to ${TASK_PEOPLE_MAX} people at once`,
  dueFirst: TASK_REPEAT_NEEDS_DUE_DATE,
  /** The API makes several people's copies one time only, for now. */
  noRepeatForMany: "A task for several people can't repeat yet",
  /** Edit of a task that doesn't repeat: a new task repeats from the start. */
  repeatOnlyNew: "Only a new task can start repeating",
  duePassed: "That day has already passed",
  timePassed: "That time has already passed",
  points: POINTS_INPUT_PROBLEM,
  /** Edit changes one person's task; several are given out from New task. */
  editOnePerson: "An edit can give the task to one person",
  /** Up for grabs: whoever claims it gets it by a day (#4295). */
  grabsNeedsDue: "A task up for grabs needs a due day",
  fromNoRepeat: TASK_FOLLOWER_COPY.noRepeat,
  tooManySteps: `A task can have up to ${TASK_SUBTASKS_MAX} steps`,
  stepTooLong: tooLongRefusal("a step", TASK_SUBTASK_TITLE_MAX_LENGTH),
} as const;

/**
 * Whether Give can be pressed: a title and someone it's for, as the board's
 * New event says of Create. The rest is said when it is pressed.
 */
export function taskFormReady(draft: TaskFormDraft): boolean {
  return draft.title.trim() !== "" && (draft.upForGrabs || hasWho(draft));
}

/** Which row a problem belongs under. */
export type TaskFormField =
  "title" | "people" | "due" | "repeat" | "points" | "steps";

export type TaskFormCheck<T> =
  { ok: true; value: T } | { ok: false; field: TaskFormField; problem: string };

/** The create body a draft makes: `POST /v1/tasks`'s. */
export interface TaskFormBody {
  title: string;
  /** One person's task. */
  assignee_id?: string;
  /** Several people, a copy each (`assignee_ids`). */
  assignee_ids?: string[];
  /** A set, a copy each: the chapter, narrowed by one of the three ids. */
  audience?: "everyone";
  audience_role_id?: string;
  audience_group_id?: string;
  audience_tier_id?: string;
  /** With the chapter alone: whom it adds of those it leaves out. */
  audience_also_role_ids?: string[];
  audience_also_no_base_role?: boolean;
  due_date?: string;
  due_at?: string;
  recurrence_rule?: string;
  proof_kind?: TaskProofKind;
  point_reward?: number;
  description?: string;
  subtasks?: string[];
  followed_by?: string;
  fixed_deadline?: boolean;
}

/**
 * The create body for a task up for grabs: `POST /v1/open-tasks`'s. Who may
 * claim it is the people picked (`user_ids`), a set in their place, else the
 * whole chapter.
 */
export interface OpenTaskFormBody extends TaskWhoOpenTaskFields {
  title: string;
  description?: string;
  due_date: string;
  due_at?: string;
  point_reward?: number;
  proof_kind?: TaskProofKind;
  subtasks?: string[];
}

/** Which create a New task sends. */
export type TaskFormCreate =
  | { route: "tasks"; body: TaskFormBody }
  | { route: "open-tasks"; body: OpenTaskFormBody };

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
  if (title.length > TASK_TITLE_MAX_LENGTH) {
    return {
      ok: false,
      field: "title",
      problem: TASK_FORM_WORDS.titleTooLong,
    };
  }
  // Up for grabs with nobody picked is open to the whole chapter.
  if (!draft.upForGrabs && !hasWho(draft)) {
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
  if (draft.upForGrabs && !draft.due) {
    return { ok: false, field: "due", problem: TASK_FORM_WORDS.grabsNeedsDue };
  }
  const entry = dueEntryOf(draft);
  let rule: string | null = null;
  if (draft.repeat.preset !== "NONE" && draft.followedBy) {
    return {
      ok: false,
      field: "repeat",
      problem: TASK_FORM_WORDS.fromNoRepeat,
    };
  }
  if (draft.repeat.preset !== "NONE") {
    // Everyone invited and a set are a copy each, as several people are.
    if (isGroupWho(draft)) {
      return {
        ok: false,
        field: "repeat",
        problem: TASK_FORM_WORDS.noRepeatForMany,
      };
    }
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
  const points = pointsFromInput(draft.pointsInput);
  if (points === null) {
    return { ok: false, field: "points", problem: TASK_FORM_WORDS.points };
  }
  const steps = taskFormSteps(draft.steps);
  if (steps.length > TASK_SUBTASKS_MAX) {
    return { ok: false, field: "steps", problem: TASK_FORM_WORDS.tooManySteps };
  }
  if (steps.some((step) => step.length > TASK_SUBTASK_TITLE_MAX_LENGTH)) {
    return { ok: false, field: "steps", problem: TASK_FORM_WORDS.stepTooLong };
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
  /**
   * The due a form opened on, from somewhere else (an action item's day,
   * a suggestion's): kept as it was, it may have passed, as an edit keeps
   * a stored due (#6062).
   */
  kept?: Pick<TaskFormDraft, "due" | "dueTime">,
): TaskFormCheck<TaskFormBody> {
  const checked = checkShared(draft, now, kept);
  if (!checked.ok) return checked;
  const { title, dueFields, rule, points } = checked.value;
  const body: TaskFormBody = { title, ...dueFields };
  // One person's task is theirs alone; several get a copy each, as a set's
  // members do. Everyone invited sends no who: the suggestion's accept keeps
  // the minutes' own.
  const set = taskFormSet(draft);
  if (set) {
    Object.assign(body, taskWhoRequest({ kind: "each", target: set })?.fields);
  } else if (draft.audience !== "invited") {
    if (draft.assigneeIds.length === 1) body.assignee_id = draft.assigneeIds[0];
    else body.assignee_ids = [...draft.assigneeIds];
  }
  if (rule) body.recurrence_rule = rule;
  if (draft.proof !== "none") body.proof_kind = draft.proof;
  if (points > 0) body.point_reward = points;
  const description = draft.description.trim();
  if (description) body.description = description;
  const steps = taskFormSteps(draft.steps);
  if (steps.length > 0) body.subtasks = steps;
  if (draft.followedBy) body.followed_by = draft.followedBy;
  if (draft.fixedDeadline && draft.due) body.fixed_deadline = true;
  return { ok: true, value: body };
}

/** A step list as sent: trimmed, blanks dropped. */
function taskFormSteps(steps: readonly string[]): string[] {
  return steps.map((step) => step.trim()).filter(Boolean);
}

/** A draft up for grabs, without what a claim can't hold yet. */
export function taskFormOneOff(draft: TaskFormDraft): TaskFormDraft {
  return {
    ...draft,
    repeat: { ...draft.repeat, preset: "NONE" },
    followedBy: null,
    fixedDeadline: false,
  };
}

/**
 * New task's create (#7897): `POST /v1/tasks` as {@link checkTaskForm}
 * makes it, or, up for grabs, `POST /v1/open-tasks`, which takes no From,
 * fixed deadline or repeat. The form hides those rows while it is on, and,
 * as today's New task, nothing hidden is sent: a repeat or From set before
 * the switch is left out, never refused from a row that isn't drawn.
 */
export function taskFormCreate(
  draft: TaskFormDraft,
  now: Date,
): TaskFormCheck<TaskFormCreate> {
  if (!draft.upForGrabs) {
    const checked = checkTaskForm(draft, now);
    return checked.ok
      ? { ok: true, value: { route: "tasks", body: checked.value } }
      : checked;
  }
  const checked = checkShared(taskFormOneOff(draft), now);
  if (!checked.ok) return checked;
  const { title, dueFields, points } = checked.value;
  // Checked above: up for grabs always has a day.
  const body: OpenTaskFormBody = {
    title,
    due_date: dueFields.due_date!,
    ...(dueFields.due_at ? { due_at: dueFields.due_at } : {}),
  };
  if (draft.proof !== "none") body.proof_kind = draft.proof;
  if (points > 0) body.point_reward = points;
  const description = draft.description.trim();
  if (description) body.description = description;
  const steps = taskFormSteps(draft.steps);
  if (steps.length > 0) body.subtasks = steps;
  // Nobody picked, or the chapter, is open to the whole chapter.
  const set = taskFormSet(draft);
  if (set) {
    Object.assign(
      body,
      taskWhoRequest({ kind: "someone", target: set })?.fields,
    );
  } else if (draft.assigneeIds.length > 0) {
    body.user_ids = [...draft.assigneeIds];
  }
  return { ok: true, value: { route: "open-tasks", body } };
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
  followed_by?: string | null;
  fixed_deadline?: boolean;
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
  const series = stored.recurrence_rule !== null;
  // A copy of a series keeps a day (the series steps from it), and a
  // one-off task starts no series: each said as itself, before the Repeat
  // check would say something else.
  if (series && !draft.due) {
    return { ok: false, field: "due", problem: TASK_REPEAT_NEEDS_DUE_DATE };
  }
  if (!series && draft.repeat.preset !== "NONE") {
    return {
      ok: false,
      field: "repeat",
      problem: TASK_FORM_WORDS.repeatOnlyNew,
    };
  }
  if (isGroupWho(draft)) {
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
  if (series && rule !== stored.recurrence_rule) body.recurrence_rule = rule;
  if (draft.followedBy !== was.followedBy) body.followed_by = draft.followedBy;
  // A fixed deadline needs a day: a day taken off takes it with it.
  const fixed = draft.fixedDeadline && !!draft.due;
  if (fixed !== was.fixedDeadline) body.fixed_deadline = fixed;
  return { ok: true, value: { body, movesDay } };
}

/** The words New task and Edit show, in R15Calendar's order. */
export const TASK_FORM_LABELS = {
  newTitle: "New task",
  editTitle: "Edit task",
  give: "Give",
  save: "Save",
  name: "Task name",
  people: "People",
  addPeople: "Add",
  removePerson: (name: string) => `Remove ${name}`,
  /** Under People: whom Everyone leaves out, each with Add (#8816). */
  leftOut: TASK_AUDIENCE_COPY.leftOut,
  addLeftOut: TASK_AUDIENCE_COPY.addLeftOut,
  /** Add's name on its own: "Add Alumni". */
  addLeftOutNamed: (name: string) => `${TASK_AUDIENCE_COPY.addLeftOut} ${name}`,
  /** One of them once added, on the phone's list. */
  leftOutAdded: "Added",
  /** Under People on one person's copy: what is saved changes theirs too. */
  othersHaveIt: (count: number) =>
    count === 1
      ? "1 other person has this task too"
      : `${count} others have this task too`,
  /** People's chip for a suggested task's meeting invitees (#7533). */
  everyoneInvited: MINUTES_DRAFT_COPY.everyoneInvited,
  due: "Due",
  addDue: "Add a day",
  clearDue: "Clear due day",
  addTime: "Add a time",
  clearTime: "Take off the time",
  repeats: "Repeats",
  proof: "Proof",
  /** The chapter's word for points (#7551): "Merits". */
  points: (words: PointWords) => raised(words.points),
  details: "Details",
  detailsPlaceholder: "Add details",
  steps: "Steps",
  addStep: "Add a step",
  stepPlaceholder: "Next step",
  removeStep: (step: string) => `Remove ${step}`,
  from: TASK_FOLLOWER_COPY.field,
  justYou: TASK_FOLLOWER_COPY.justYou,
  fromHint: TASK_FOLLOWER_COPY.hint,
  fixedDeadline: TASK_EXTENSION_COPY.fixedDeadline,
  upForGrabs: "Up for grabs",
  posted: (title: string) => `${title} is up for grabs`,
  none: "None",
  given: (title: string) => `${title} is given out`,
  /** Several people from chat: the API posts no card for a group's copies. */
  givenNoCard: (count: number) => `Given to ${count} people.`,
  saved: "Saved",
  cantOpen: "Couldn't open this task",
  /** Under "All upcoming tasks": a done or overdue copy keeps its own. */
  seriesUpcomingNote: "Tasks already done or overdue stay as they were",
} as const;

/**
 * The line under the series question: "Take out the recycling repeats
 * every Sunday." (R15Calendar's, for a task).
 */
export function taskFormSeriesLine(draft: TaskFormDraft): string {
  const name = draft.title.trim() || "This task";
  const entry = dueEntryOf(draft);
  const first = entry ? taskFirstDue(entry, draft.repeat.timeZone) : null;
  if (!first || draft.repeat.preset === "NONE") return `${name} repeats.`;
  const summary = taskRepeatSummary(draft.repeat, first);
  return `${name} repeats ${midSentence(summary)}.`;
}

/** Proof's three answers, as the board writes them. */
export const TASK_FORM_PROOF_CHOICES = [
  { value: "none", label: "None" },
  { value: "photo", label: "Photo" },
  { value: "link", label: "Link" },
] as const satisfies readonly { value: TaskProofKind; label: string }[];

/** What saving a task's Edit does, decided before anything is sent. */
export type TaskFormSave =
  | { kind: "refused"; field: TaskFormField; problem: string }
  | { kind: "unchanged" }
  /**
   * What to send, to this task or the series. `ask` puts This task only or
   * All upcoming tasks first; a series write goes through `taskSeriesBody`.
   */
  | { kind: "save"; scope: "instance" | "series" | "ask"; body: TaskFormEdit };

/**
 * Edit's save, on web and the phone alike: only what changed against the
 * task as it was when Edit opened (`opened`, held by the form so a refetch
 * mid-edit can't make an untouched field read as changed), then whether it
 * goes to this copy, the series, or asks (`taskSaveScope`).
 */
export function taskFormSave(
  opened: TaskFormStored,
  draft: TaskFormDraft,
  task: { status: string; series?: { ended: boolean } | null },
  now: Date,
): TaskFormSave {
  const edit = taskFormEdit(opened, draft, now);
  if (!edit.ok)
    return { kind: "refused", field: edit.field, problem: edit.problem };
  const { body, movesDay } = edit.value;
  if (Object.keys(body).length === 0) return { kind: "unchanged" };
  const { recurrence_rule, ...rest } = body;
  const decided = taskSaveScope(task, {
    ...(recurrence_rule !== undefined ? { recurrence_rule } : {}),
    movesDay,
    changesOther: Object.keys(rest).length > 0,
  });
  if (decided.kind === "refuse") {
    return { kind: "refused", field: "repeat", problem: decided.message };
  }
  return { kind: "save", scope: decided.kind, body };
}

/** Why Give can't be pressed yet, or `null`. */
export function taskFormUnmet(draft: TaskFormDraft): string | null {
  if (taskFormReady(draft)) return null;
  return draft.title.trim()
    ? TASK_FORM_WORDS.needsPeople
    : TASK_FORM_WORDS.needsTitle;
}

/**
 * Which of the task form's jobs this is. One form serves them all, on web
 * and the phone alike (Paul, 2026-12-14: "they should all be the same
 * component ... and just have different props passed"):
 *
 * - `new`: New task from Calendar's Tasks or a task's Duplicate.
 * - `chat`: New task from a conversation's plus, which posts the task's card.
 * - `edit`: a task's Edit, which gives it to one person.
 * - `suggestion`: Change before creating, on a suggested task from minutes.
 * - `ask`: Edit on a task Frapp Intelligence suggests, which can be from a
 *   group or up for grabs as one asked for in words can.
 * - `action-item`: Make a task, on an action item of posted minutes.
 * - `posting`: Edit on a task up for grabs (#7840), whose who-may-claim is
 *   changed on its page, not here.
 */
export type TaskFormMode =
  | "new"
  /**
   * Edit on a task up for grabs (#7840): `PATCH /v1/open-tasks/:id` takes
   * its name, due, points, proof and details. Who may claim it is the
   * posting page's own row, and it keeps a due day (whoever claims it gets
   * it by then).
   */
  | "posting"
  | "chat"
  | "edit"
  | "suggestion"
  | "ask"
  /**
   * Make a task from an action item of posted minutes (#6062): its route
   * (`POST /v1/meetings/:id/action-items/:index/task`) carries the name,
   * the people and a due day, so the form shows only those.
   */
  | "action-item";

/** The rows a task form shows beyond its name and Due's day. */
export interface TaskFormRows {
  /** People: not on a posting, whose who-may-claim is its page's. */
  people: boolean;
  /**
   * People's finder offers the chapter, tiers, roles and classes beside
   * the people (2026-12-17): on New task and Change before creating, whose
   * routes take a set. An Edit gives the task to one person, and a chat's
   * task and an action item's go to people.
   */
  peopleSets: boolean;
  /**
   * Left out, under People, while the task is for the chapter (#8816): on
   * New task only, since a suggestion's accept takes no one to add.
   */
  leftOut: boolean;
  /** Due's clear: a posting keeps a due day. */
  clearDue: boolean;
  /** Up for grabs is on: the task goes to whoever claims it first. */
  grabs: boolean;
  /** Due's time beside its day. */
  dueTime: boolean;
  proof: boolean;
  details: boolean;
  repeat: boolean;
  points: boolean;
  steps: boolean;
  from: boolean;
  fixedDeadline: boolean;
  upForGrabs: boolean;
}

/**
 * Which rows the form shows, and why, in one place both apps read, so a
 * mode never quietly loses a row on one of them:
 *
 * - Repeats: not on a one-off task's Edit (it starts no series there), and
 *   not on a task up for grabs (a claim is a one-off).
 * - Points and Up for grabs are a manager's to give (`tasks:manage`), as
 *   the API holds. Up for grabs is New task's and Ask's, since a
 *   conversation's task posts a card to one person.
 * - Steps go with a new task only: an Edit changes them on the task's page.
 * - From and Fixed deadline: minutes suggest neither, an accept takes no
 *   Fixed deadline (`TaskSuggestionEditsDto`), and a task up for grabs has
 *   no one to answer to yet. Fixed deadline needs a due day.
 * - An action item's task (#6062) is a name, people and a due day only:
 *   what its route takes. The rest is set on the task once it is made.
 * - A posting's Edit (#7840) has no People (its page changes who may claim
 *   it) and no way to clear Due, and none of what a claim decides: Repeats,
 *   Steps, From, Fixed deadline.
 */
export function taskFormRows(
  mode: TaskFormMode,
  draft: TaskFormDraft,
  allowed: { managesTasks: boolean; repeatEditable: boolean },
): TaskFormRows {
  const creating = mode === "new" || mode === "chat";
  // What the form will send, whatever the permission read says yet: the
  // create goes to open tasks on `upForGrabs` alone (`taskFormCreate`), so
  // the rows follow the draft, not the switch's own gate.
  const asked = mode === "ask";
  const grabs = (mode === "new" || asked) && draft.upForGrabs;
  const suggestion = mode === "suggestion";
  const item = mode === "action-item";
  const posting = mode === "posting";
  return {
    people: !posting,
    peopleSets: mode === "new" || suggestion || asked,
    leftOut: mode === "new" && taskFormChapter(draft) !== null,
    clearDue: !posting,
    grabs,
    dueTime: !item,
    proof: !item,
    details: !item,
    repeat: allowed.repeatEditable && !grabs && !item && !posting,
    points: allowed.managesTasks && !item,
    steps: creating,
    from: !grabs && !suggestion && !item && !posting,
    fixedDeadline:
      !!draft.due && !grabs && !suggestion && !asked && !item && !posting,
    upForGrabs: (mode === "new" || asked) && allowed.managesTasks,
  };
}

/** A task up for grabs as stored, for its Edit (#7840) to read back. */
export interface PostingFormStored {
  title: string;
  description: string | null;
  due_date: string;
  due_at: string | null;
  point_reward: number | null;
  proof_kind: TaskProofKind;
}

/**
 * A posting as `GET /v1/open-tasks` reads it, kept to what its Edit reads
 * back, so both apps snapshot the same fields when Edit opens.
 */
export function postingFormStoredOf(
  posting: PostingFormStored,
): PostingFormStored {
  return {
    title: posting.title,
    description: posting.description,
    due_date: posting.due_date,
    due_at: posting.due_at,
    point_reward: posting.point_reward,
    proof_kind: posting.proof_kind,
  };
}

/** What a posting's Edit sends: only what changed (`PATCH /v1/open-tasks/:id`). */
export interface PostingFormEdit {
  title?: string;
  description?: string | null;
  due_date?: string;
  due_at?: string | null;
  point_reward?: number | null;
  proof_kind?: TaskProofKind;
}

/** A posting read into the form's draft, its due on this device's clock. */
export function postingFormDraftOf(posting: PostingFormStored): TaskFormDraft {
  // Up for grabs: Save needs a name, not someone it's for (`taskFormReady`).
  return { ...taskFormDraftOf(postingTaskStored(posting)), upForGrabs: true };
}

function postingTaskStored(posting: PostingFormStored): TaskFormStored {
  return {
    title: posting.title,
    description: posting.description,
    assignee_id: null,
    due_date: posting.due_date,
    due_at: posting.due_at,
    point_reward: posting.point_reward,
    proof_kind: posting.proof_kind,
    recurrence_rule: null,
  };
}

/**
 * A posting's Edit save (#7840), on web and the phone alike: only what
 * changed against the posting as Edit opened it, checked as a task's Edit
 * is (`taskFormEdit`) as a task up for grabs, so it is refused without a
 * due day (whoever claims it gets it by then).
 */
export function postingFormSave(
  opened: PostingFormStored,
  draft: TaskFormDraft,
  now: Date,
):
  | { kind: "refused"; field: TaskFormField; problem: string }
  | { kind: "unchanged" }
  | { kind: "save"; body: PostingFormEdit } {
  const edit = taskFormEdit(
    postingTaskStored(opened),
    // A posting's form has no Repeats, People, From or Fixed deadline row;
    // up for grabs, it needs nobody picked and does need a due day.
    {
      ...draft,
      upForGrabs: true,
      assigneeIds: [],
      repeat: noTaskRepeatDraft(),
      followedBy: null,
      fixedDeadline: false,
    },
    now,
  );
  if (!edit.ok) {
    return { kind: "refused", field: edit.field, problem: edit.problem };
  }
  const { title, description, due_date, due_at, point_reward, proof_kind } =
    edit.value.body;
  const body: PostingFormEdit = {};
  if (title !== undefined) body.title = title;
  if (description !== undefined) body.description = description;
  if (due_date) {
    body.due_date = due_date;
    body.due_at = due_at ?? null;
  }
  if (point_reward !== undefined) body.point_reward = point_reward;
  if (proof_kind !== undefined) body.proof_kind = proof_kind;
  if (Object.keys(body).length === 0) return { kind: "unchanged" };
  return { kind: "save", body };
}
