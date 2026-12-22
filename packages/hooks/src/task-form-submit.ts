import { TASK_PAGE_WORDS } from "./use-task-page";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import type { TaskInput } from "@repo/chat-core/dispatch";
import {
  checkTaskForm,
  dueEntryOf,
  TASK_FORM_LABELS,
  taskFormCreate,
  type OpenTaskFormBody,
  type PostingFormEdit,
  type TaskFormBody,
  type TaskFormDraft,
  type TaskFormEdit,
  type TaskFormField,
} from "@repo/chat-core/task-form";
import {
  CREATE_CARD_WORDS,
  taskFirstDue,
  taskSeriesBody,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { claimLost } from "./open-task-lines";
import { POSTING_PAGE_WORDS } from "./posting-page";
import { actionFailure } from "./use-failure-line";
import type { TaskEdit } from "./use-tasks";

/** A field-level refusal shown under a task form row, or `null`. */
export type TaskFormProblem = { field: TaskFormField; text: string } | null;

/** A toast emitted by a task form submission helper. */
export interface TaskFormToast {
  line: string;
  track?: string;
  lasting?: boolean;
}

/**
 * Each app's PostHog prefix for task-form toasts (#8330): web uses
 * `"task-form"`, the phone uses `"task-form-screen"`.
 */
export type TaskFormTrackPrefix = "task-form" | "task-form-screen";

/** What New task's Give action does next, decided purely from the draft. */
export type TaskFormNewStep =
  | { kind: "refused"; problem: NonNullable<TaskFormProblem> }
  | { kind: "open"; body: OpenTaskFormBody }
  | { kind: "stage"; input: TaskInput }
  | { kind: "post"; input: TaskInput }
  | { kind: "create"; body: TaskFormBody };

/** Outcome of checking a seeded task form before saving. */
export type SeededTaskCheck =
  | { ok: true; body: TaskFormBody }
  | { ok: false; problem: NonNullable<TaskFormProblem> };

/**
 * Whether New task in a conversation stages as a composer waiting card
 * (#8187), used for the action button label when `chat?.stage` is set.
 * True when the draft is still refused or is a one-person task not up for
 * grabs; false for several people or a set, which are given at once.
 */
export function taskFormStages(draft: TaskFormDraft, now: Date): boolean {
  const preview = taskFormCreate({ ...draft, upForGrabs: false }, now);
  return (
    !preview.ok ||
    (preview.value.route !== "open-tasks" &&
      Boolean(preview.value.body.assignee_id))
  );
}

/**
 * Pure routing for New task's Give action, shared by web
 * (`apps/web/frapp/tasks/task-form.tsx`) and the phone
 * (`apps/mobile/frapp/tasks/task-form-screen.tsx`). Forces `upForGrabs` off
 * inside a conversation, checks the draft, and decides whether the screen
 * refuses, posts an open task, stages a composer card, posts a chat card,
 * or creates a task directly.
 */
export function taskFormNewStep(
  draft: TaskFormDraft,
  {
    inChat,
    canStage,
    now,
  }: { inChat: boolean; canStage: boolean; now: Date },
): TaskFormNewStep {
  const checked = taskFormCreate(
    inChat ? { ...draft, upForGrabs: false } : draft,
    now,
  );
  if (!checked.ok) {
    return {
      kind: "refused",
      problem: { field: checked.field, text: checked.problem },
    };
  }
  if (checked.value.route === "open-tasks") {
    return { kind: "open", body: checked.value.body };
  }
  const body = checked.value.body;
  if (canStage && body.assignee_id) {
    return { kind: "stage", input: { ...body, assignee_id: body.assignee_id } };
  }
  if (inChat && body.assignee_id) {
    return { kind: "post", input: { ...body, assignee_id: body.assignee_id } };
  }
  return { kind: "create", body };
}

/**
 * Posts a task up for grabs (`POST /v1/open-tasks`) from New task, toasting
 * on success and returning the failure when refused.
 */
export async function postOpenTaskFromForm(
  open: OpenTaskFormBody,
  {
    create,
    toast,
    track,
  }: {
    create: (body: OpenTaskFormBody) => Promise<unknown>;
    toast: (note: TaskFormToast) => void;
    track: TaskFormTrackPrefix;
  },
): Promise<ActionFailure | null> {
  try {
    await create(open);
    toast({
      line: TASK_FORM_LABELS.posted(open.title),
      track: `${track}: posted`,
    });
    return null;
  } catch (error) {
    return actionFailure(
      error,
      failureLine(error, CREATE_CARD_WORDS.postFailed),
    );
  }
}

/**
 * Creates a task (`POST /v1/tasks`) from New task, running `madeInstead`
 * after a successful create and choosing the single- or multi-assignee
 * toast line.
 */
export async function createTaskFromForm(
  body: TaskFormBody,
  {
    create,
    inChat,
    madeInstead,
    toast,
    track,
  }: {
    create: (body: TaskFormBody) => Promise<unknown>;
    inChat: boolean;
    madeInstead?: () => void;
    toast: (note: TaskFormToast) => void;
    track: TaskFormTrackPrefix;
  },
): Promise<ActionFailure | null> {
  try {
    await create(body);
    madeInstead?.();
    toast({
      line:
        inChat && body.assignee_ids
          ? TASK_FORM_LABELS.givenNoCard(body.assignee_ids.length)
          : TASK_FORM_LABELS.given(body.title),
      track: `${track}: given no card`,
    });
    return null;
  } catch (error) {
    return actionFailure(
      error,
      failureLine(error, CREATE_CARD_WORDS.postFailed),
    );
  }
}

/**
 * Checks a seeded task form (suggested task or minutes action item), keeping
 * the day it opened on valid even once it has passed (#6062).
 */
export function checkSeededTaskForm(
  sent: TaskFormDraft,
  start: TaskFormDraft,
  now: Date = new Date(),
): SeededTaskCheck {
  // The day it opened on stands even once it has passed: the minutes'
  // own day for an older meeting, which the server takes (#6062).
  const checked = checkTaskForm(sent, now, start);
  if (!checked.ok) {
    return {
      ok: false,
      problem: { field: checked.field, text: checked.problem },
    };
  }
  return { ok: true, body: checked.value };
}

/**
 * Saves an already-checked seeded task form (suggested task or minutes action
 * item), toasting on success and returning the failure when refused.
 */
export async function submitSeededTaskForm(
  body: TaskFormBody,
  sent: TaskFormDraft,
  {
    save,
    refusal,
    toast,
    track,
  }: {
    save: (body: TaskFormBody, draft: TaskFormDraft) => Promise<string>;
    refusal: (error: unknown) => string;
    toast: (note: TaskFormToast) => void;
    track: TaskFormTrackPrefix;
  },
): Promise<ActionFailure | null> {
  try {
    toast({
      line: await save(body, sent),
      track: `${track}: name`,
    });
    return null;
  } catch (error) {
    return actionFailure(error, refusal(error));
  }
}

/**
 * The writes one edit makes (`PATCH /v1/tasks/:id`), in order. A task given
 * to several people changes on everyone's copy (`scope: "group"`; a
 * confirmed copy keeps what it was paid on), except who has it, which hands
 * over this copy alone. The group's write goes first: saving again after a
 * refused hand-over finds nothing left to change in it.
 */
export function taskEditWrites(
  task: { groupId: string | null },
  body: TaskFormEdit,
  scope: "instance" | "series",
): TaskEdit[] {
  if (scope === "series") return [taskSeriesBody(body) as TaskEdit];
  if (task.groupId === null) return [body as TaskEdit];
  const { assignee_id, ...shared } = body;
  const writes: TaskEdit[] = [];
  if (Object.keys(shared).length > 0) {
    writes.push({ ...shared, scope: "group" } as TaskEdit);
  }
  if (assignee_id !== undefined) writes.push({ assignee_id });
  return writes;
}

/** Saves a task's Edit, as {@link taskEditWrites} splits it. */
export async function saveTaskEdit(
  task: { id: string; groupId: string | null },
  body: TaskFormEdit,
  scope: "instance" | "series",
  {
    update,
    toast,
  }: {
    update: (args: { id: string; body: TaskEdit }) => Promise<unknown>;
    toast: (note: TaskFormToast) => void;
  },
): Promise<ActionFailure | null> {
  try {
    for (const write of taskEditWrites(task, body, scope)) {
      await update({ id: task.id, body: write });
    }
    toast({ line: TASK_FORM_LABELS.saved });
    return null;
  } catch (error) {
    return actionFailure(error, failureLine(error, TASK_PAGE_WORDS.failed));
  }
}

/**
 * Saves an open-task posting edit (`PATCH /v1/open-tasks/:id`). A 409
 * claim conflict toasts `claimedFirst` and closes (`null`); any other
 * error is returned as the failure to say.
 */
export async function savePostingEdit(
  postingId: string,
  body: PostingFormEdit,
  {
    update,
    toast,
  }: {
    update: (args: { id: string; body: PostingFormEdit }) => Promise<unknown>;
    toast: (note: TaskFormToast) => void;
  },
): Promise<ActionFailure | null> {
  try {
    await update({ id: postingId, body });
    toast({ line: POSTING_PAGE_WORDS.saved });
    return null;
  } catch (error) {
    if (claimLost(error)) {
      toast({ line: POSTING_PAGE_WORDS.claimedFirst });
      return null;
    }
    return actionFailure(error, failureLine(error, TASK_PAGE_WORDS.failed));
  }
}

/** The first due day for the Repeats picker, falling back to `now`. */
export function taskFormFirstDue(
  draft: Pick<TaskFormDraft, "due" | "dueTime" | "repeat">,
  now: Date = new Date(),
): Date {
  const entry = dueEntryOf(draft);
  return (entry ? taskFirstDue(entry, draft.repeat.timeZone) : null) ?? now;
}
