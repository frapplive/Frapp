import { codeOf, statusOf } from "@repo/api-sdk";
import { formatDueLabel, formatDueOn, isDueOverdue } from "@repo/formatting";
import {
  copyForErrorCode,
  STATUS_LABELS,
  TASK_PROOF_REQUIRED_CODE,
  TASK_RESUBMIT_NEEDS_CHANGE_CODE,
  taskNeedsSignOff,
  taskSignedOffAutomatically,
  type TaskProofKind,
  type TaskSeriesLine,
} from "@repo/validation";
import type { TaskStatus, TaskSubtask } from "./use-tasks";

/**
 * The task rules a chat task card applies, shared by web's
 * (`apps/web/components/chat/renderers/task-card.tsx`) and mobile's
 * (`apps/mobile/components/chat/task-card.tsx`). `spec/behavior/tasks.md`
 * § Chat Integration asks for one behaviour on every surface rather than a copy
 * each, and the rules below are the parts that are easy to get subtly wrong:
 * which status an action keys off (#1051), when no action is safe yet (#2065),
 * and who may confirm (#1056). Pure, so both renderers' specs can drive them.
 */

/**
 * The member-facing word for each status, on every task surface: the web
 * board's columns, the mobile board's rows and task screen, and both chat
 * cards. One table, so a task never reads one way on web and another on mobile.
 *
 * `COMPLETED` is the assignee's half of the job, not the end of it: an officer
 * still has to confirm before points move. It says who the task is waiting on,
 * so a member doesn't read it as settled while the officer reads it as theirs
 * to act on. "Done" alone was what mobile said, and it meant the opposite of
 * web's "Awaiting confirmation" to the member reading it.
 */
export const TASK_STATUS_LABELS: Record<TaskStatus, string> =
  STATUS_LABELS.task;

/** The word for a completion an officer has confirmed. */
export const TASK_CONFIRMED_LABEL = "Confirmed";

/**
 * The word for a completion that needed no sign-off (#4635, decision C): no
 * points and no proof, so it is Done when marked done.
 */
export const TASK_DONE_LABEL = "Done";

/**
 * The word for a task an officer sent back (#4635): stored `IN_PROGRESS`
 * with `sent_back_at` set. Worked out on read, never stored as a status, so it
 * sits beside `TASK_STATUS_LABELS` rather than in it.
 */
export const TASK_NEEDS_CHANGES_LABEL = "Needs changes";

/**
 * The verbs every task surface puts on its controls, so web's buttons, the
 * mobile task screen and both chat cards name each move the same way.
 */
export const TASK_ACTION_LABELS = {
  start: "Start",
  complete: "Mark done",
  /** The assignee taking back their own "done" before an officer confirms it. */
  reopen: "Mark not done",
  confirm: "Confirm",
  confirmed: TASK_CONFIRMED_LABEL,
  /** An officer returning a completion to its assignee with a reason. */
  reject: "Send back",
} as const;

/**
 * The word a task's status shows, wherever it is drawn.
 *
 * `TASK_STATUS_LABELS` by status, except:
 * - a confirmed completion: confirming leaves `status` at `COMPLETED` and
 *   sets `points_awarded`, so the label alone would go on saying "Waiting on
 *   an officer" forever. It reads Confirmed, or Done when it needed no
 *   sign-off (#4635; only when the caller passes `proof_kind`, since without
 *   it there is no telling).
 * - a task an officer sent back reads Needs changes (#4635) until it is
 *   marked done again.
 */
export function taskStatusLabel(task: {
  status: TaskStatus;
  points_awarded: boolean;
  stored_status?: TaskStatus;
  sent_back_at?: string | null;
  point_reward?: number | null;
  proof_kind?: TaskProofKind | null;
}): string {
  if (task.status === "COMPLETED" && task.points_awarded) {
    return task.proof_kind != null && !taskNeedsSignOff(task)
      ? TASK_DONE_LABEL
      : TASK_CONFIRMED_LABEL;
  }
  if (isSentBack(task)) return TASK_NEEDS_CHANGES_LABEL;
  return TASK_STATUS_LABELS[task.status];
}

/**
 * A task's display status by the member's own day (#5774). The API ends a
 * date-only task's day where its assignee is (#8008), while every due line
 * counts days on the device. The two differ for an officer in another zone
 * than the assignee, and for a list read before midnight and drawn after, so
 * a row could read "Due today" under Overdue. This reads a date-only task's
 * overdue by the device's day, so the heading, the badge and the row agree. A
 * task due at a time keeps the server's status: both sides read one instant.
 */
export function localTaskStatus(
  task: {
    status: TaskStatus;
    stored_status?: TaskStatus;
    due_date?: string | null;
    due_at?: string | null;
  },
  now: Date = new Date(),
): TaskStatus {
  if (task.status === "COMPLETED" || task.due_at || !task.due_date) {
    return task.status;
  }
  const stored =
    task.stored_status ?? (task.status === "OVERDUE" ? "TODO" : task.status);
  if (stored !== "TODO" && stored !== "IN_PROGRESS") return task.status;
  return isDueOverdue(task.due_date, now) ? "OVERDUE" : stored;
}

/**
 * Whether an officer sent the task back and it waits on its assignee again
 * (#4635): stored `IN_PROGRESS` with `sent_back_at` set. An overdue one still
 * counts, since the reason is what the assignee needs to see.
 */
export function isSentBack(task: {
  status: TaskStatus;
  stored_status?: TaskStatus;
  sent_back_at?: string | null;
}): boolean {
  return (
    !!task.sent_back_at && (task.stored_status ?? task.status) === "IN_PROGRESS"
  );
}

/**
 * A task status's tone, named as web's `Badge` kinds so web hands it to its
 * `Badge` as it is and the phone turns it into a status hue
 * (`statusToneHue` in `apps/mobile/lib/status-tone-hue.ts`). A status
 * colour, never the chapter accent: in a green or red chapter an accent status
 * reads as done or overdue.
 */
export type TaskStatusTone =
  "outline" | "info" | "success" | "warning" | "destructive";

/**
 * The tone a task's status is drawn in, the same on every task surface of
 * both apps (#4133):
 *
 * - sent back (Needs changes, #4635): warning, back with its assignee with
 *   something to fix;
 * - Overdue: destructive, the one a member has to act on;
 * - Completed: success once the points are awarded, warning while it waits
 *   on an officer's confirm, since nothing has been awarded yet;
 * - In progress: info;
 * - To do, or a status this build doesn't know: outline, quiet until someone
 *   starts it.
 *
 * Pass `stored_status` and `sent_back_at` where the task carries them: without
 * them a sent-back task reads as In progress.
 */
export function taskStatusTone(task: {
  status: TaskStatus;
  stored_status?: TaskStatus;
  sent_back_at?: string | null;
  points_awarded?: boolean | null;
}): TaskStatusTone {
  if (isSentBack(task)) return "warning";
  switch (task.status) {
    case "OVERDUE":
      return "destructive";
    case "COMPLETED":
      return task.points_awarded ? "success" : "warning";
    case "IN_PROGRESS":
      return "info";
    default:
      return "outline";
  }
}

/**
 * Whether the assignee can take back their own "done": the task is completed
 * and no officer has confirmed it. The server allows `COMPLETED → IN_PROGRESS`
 * for the assignee only in that window (`task.service.ts`), as a
 * compare-and-set against a confirm, so this is the client's offer, never the
 * grant.
 */
export function canReopenOwnTask(input: {
  stored: TaskStatus | undefined;
  pointsAwarded: boolean;
  isAssignee: boolean;
  /**
   * `true` for a task signed off as it was marked done because it needed no
   * sign-off (#4635, `taskSignedOffAutomatically`): nothing was paid, so it
   * can still be taken back. An officer's confirmation can't be.
   */
  signedOffAutomatically?: boolean;
}): boolean {
  return (
    input.isAssignee &&
    input.stored === "COMPLETED" &&
    (!input.pointsAwarded || input.signedOffAutomatically === true)
  );
}

/** The task as `GET /v1/tasks/{id}` returns it, as much as a card reads. */
export interface LiveTask {
  id: string;
  /** Display status, by this device's day (`localTaskStatus`). Drives the badge. */
  status: TaskStatus;
  /**
   * The persisted status (#1051), which drives the actions. `undefined` from a
   * pre-#1051 API, deliberately not defaulted, so a caller can tell "unknown"
   * from a real value.
   */
  stored_status: TaskStatus | undefined;
  points_awarded: boolean;
  /**
   * Whom the task is assigned to now. An officer's edit can hand it to
   * someone else after the card was posted (#4296), so the card's controls
   * follow this, not the snapshot's assignee.
   */
  assignee_id: string | undefined;
  /** Whether each subtask is done, in order (#4003); empty for none. */
  subtasks: { done_at: string | null }[];
  /**
   * When the task is due now: its `due_at` when it has a time of day, else
   * its `due_date`. An edit can move it after a card was posted, so a card's
   * countdown reads this rather than the snapshot's date (#4135). `null` when
   * the task has no due date (#5761); `undefined` when the read didn't say.
   */
  due: string | null | undefined;
  point_reward: number | null;
  /** What Mark done needs (#4635). */
  proof_kind: TaskProofKind;
  /** The assignee's link proof, while the completion stands. */
  proof_link: string | null;
  /** When an officer last sent it back, and why (#4635). */
  sent_back_at: string | null;
  sent_back_reason: string | null;
  /** The assignee's reply sent with Mark done. */
  completion_note: string | null;
  /** When it was marked done and confirmed: equal for an automatic sign-off. */
  completed_at: string | null;
  confirmed_at: string | null;
  /**
   * Task photos (#4635): reference photos, then proof photos, each in
   * order. Read each through `useTaskPhotoUrl`.
   */
  photos: LiveTaskPhoto[];
}

/** One task photo as a card reads it. */
export interface LiveTaskPhoto {
  id: string;
  kind: "reference" | "proof";
  storage_path: string;
  /**
   * The link the task read signed with it (#4646), until `url_expires_at`;
   * `useTaskPhotoUrl` draws from it before asking for one of its own.
   */
  url?: string | null;
  url_expires_at?: string | null;
}

/**
 * What a task card's due line reads (#5761): the live task's due once it is
 * read, which may be none, else the due the card was posted with.
 */
export function cardTaskDue(
  live: Pick<LiveTask, "due"> | null | undefined,
  payload: { due_date: string | null; due_at?: string | null },
): string | null {
  if (live && live.due !== undefined) return live.due;
  return payload.due_at ?? payload.due_date;
}

/**
 * A task's due line, worded the same on every task surface of both apps
 * (#4133, #4135): the countdown (`"Due tomorrow"`, `"Overdue by 2 days"`,
 * `"Due today at 5 PM"`) while it means something, red only once the task is
 * overdue (Shawn's pick, #4133). A finished task past its date reads the plain
 * `"Due Sep 3"`, never as a charge against handed-in work, and a task whose
 * status the viewer can't read gets the plain date too, since its countdown
 * might not be true. `null` for a missing or unreadable date.
 */
export function taskDueLine(
  due: string | null | undefined,
  status: TaskStatus | null | undefined,
  now: Date = new Date(),
): { text: string; overdue: boolean } | null {
  if (!due) return null;
  if (!status) {
    const on = formatDueOn(due, now);
    return on ? { text: on, overdue: false } : null;
  }
  const label = formatDueLabel(due, now);
  if (!label) return null;
  const pastDue = isDueOverdue(due, now);
  if (status === "COMPLETED") {
    if (!pastDue) return { text: label, overdue: false };
    const on = formatDueOn(due, now);
    return on ? { text: on, overdue: false } : null;
  }
  return { text: label, overdue: pastDue || status === "OVERDUE" };
}

/**
 * Whether a value off the wire is a status the clients know.
 *
 * Read against `TASK_STATUS_LABELS`, whose `Record<TaskStatus, …>` type makes
 * the compiler list every member, so a status added to the union can't be left
 * out of the guard. Shared so the task ladder (`nextTapSequence`, below)
 * and both chat cards reject the same unknown values.
 */
export function isTaskStatus(value: unknown): value is TaskStatus {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(TASK_STATUS_LABELS, value)
  );
}

/**
 * `useTask`'s data as a `LiveTask`, or `null` when there is none yet (loading,
 * a 403 or 404, or a shape without an id or a known status).
 */
export function readLiveTask(data: unknown): LiveTask | null {
  if (!data || typeof data !== "object") return null;
  const r = data as Record<string, unknown>;
  if (typeof r.id !== "string" || !isTaskStatus(r.status)) return null;
  const stored = isTaskStatus(r.stored_status) ? r.stored_status : undefined;
  return {
    id: r.id,
    // Left as served when the stored status is unknown: the actions read an
    // `OVERDUE` with none as "offer nothing" (#1051).
    status: stored
      ? localTaskStatus({
          status: r.status,
          stored_status: stored,
          due_date: typeof r.due_date === "string" ? r.due_date : null,
          due_at: typeof r.due_at === "string" ? r.due_at : null,
        })
      : r.status,
    stored_status: stored,
    points_awarded: r.points_awarded === true,
    assignee_id: typeof r.assignee_id === "string" ? r.assignee_id : undefined,
    subtasks: Array.isArray(r.subtasks)
      ? r.subtasks
          .filter(
            (row): row is Record<string, unknown> =>
              !!row && typeof row === "object",
          )
          .map((row) => ({
            done_at: typeof row.done_at === "string" ? row.done_at : null,
          }))
      : [],
    due:
      typeof r.due_at === "string" && r.due_at !== ""
        ? r.due_at
        : typeof r.due_date === "string" && r.due_date !== ""
          ? r.due_date
          : r.due_date === null
            ? null
            : undefined,
    point_reward: typeof r.point_reward === "number" ? r.point_reward : null,
    proof_kind:
      r.proof_kind === "photo" || r.proof_kind === "link"
        ? r.proof_kind
        : "none",
    proof_link: nonEmptyString(r.proof_link),
    sent_back_at: nonEmptyString(r.sent_back_at),
    sent_back_reason: nonEmptyString(r.sent_back_reason),
    completion_note: nonEmptyString(r.completion_note),
    completed_at: nonEmptyString(r.completed_at),
    confirmed_at: nonEmptyString(r.confirmed_at),
    photos: readLiveTaskPhotos(r.photos),
  };
}

/** A task's `photos` off the wire, dropping any row without its fields. */
export function readLiveTaskPhotos(value: unknown): LiveTaskPhoto[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    if (
      typeof r.id !== "string" ||
      typeof r.storage_path !== "string" ||
      (r.kind !== "reference" && r.kind !== "proof")
    ) {
      return [];
    }
    const signed =
      typeof r.url === "string" && typeof r.url_expires_at === "string"
        ? { url: r.url, url_expires_at: r.url_expires_at }
        : {};
    return [
      { id: r.id, kind: r.kind, storage_path: r.storage_path, ...signed },
    ];
  });
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** The columns a task row and a chat task card both carry. */
export type TaskActionStatusInput = {
  status: TaskStatus;
  stored_status?: TaskStatus;
};

/**
 * Which status a row's *actions* are decided by.
 *
 * Not `status`: that is the rendered value, and `OVERDUE` renders identically
 * for a stored `TODO` and a stored `IN_PROGRESS` while the server checks its
 * transition table against the stored one (#1051). Columns and badges keep
 * using `status`; only affordances come through here, so the two authorities
 * never get mixed on one row.
 *
 * A row whose *persisted* status is `OVERDUE` maps to `TODO`, because
 * `VALID_ASSIGNEE_TRANSITIONS[OVERDUE]` is `[IN_PROGRESS]`, the same move
 * Start makes. The fallback to `status` covers a pre-#1051 API, where an
 * overdue row simply offers nothing rather than guessing.
 */
export function actionStatus(
  task: TaskActionStatusInput,
): TaskStatus | undefined {
  if (task.stored_status === undefined) {
    // Pre-#1051 API. Derivation only ever *produces* `OVERDUE`, so any other
    // rendered value is also the stored one and is safe to act on; `OVERDUE`
    // alone is ambiguous, and returning `undefined` there offers no action.
    return task.status === "OVERDUE" ? undefined : task.status;
  }
  return task.stored_status === "OVERDUE" ? "TODO" : task.stored_status;
}

/**
 * One control on a task card, in the order the card draws them. `confirmed` is
 * a disabled indicator, not an action: an admin sees that the completion was
 * confirmed, and the card never shows a live Confirm for it twice.
 */
export type TaskCardControl =
  "start" | "complete" | "confirm" | "confirmed" | "reject";

/**
 * Whether the viewer may read the card's task at all. `GET /v1/tasks/{id}`
 * answers only the assignee and a `tasks:manage` holder; anyone else gets a
 * 403, so a card shouldn't ask for them and shows no live status instead.
 */
export function canReadCardTask(input: {
  isAssignee: boolean;
  canManage: boolean;
}): boolean {
  return input.isAssignee || input.canManage;
}

/**
 * The controls a task card offers this viewer.
 *
 * - **Nothing until the live task is read** (#2065). The payload's status is
 *   the creation-time `TODO` forever, so acting on it would offer Start on a
 *   task that is already in progress or done, and the server would refuse it.
 * - **The assignee** walks `TODO → IN_PROGRESS → COMPLETED`, keyed off the
 *   stored status (`actionStatus`).
 * - **A `tasks:manage` holder** confirms or sends back someone else's
 *   completion. Never their own: the server refuses a self-confirm (#1056)
 *   and a self-send-back (#5917), and the assignee's own way back is Mark
 *   not done. Once points are awarded, the only control left is
 *   the Confirmed indicator, except on a task that needed no sign-off
 *   (#4635): it is Done with nothing to confirm, and Send back stays.
 */
export function taskCardControls(input: {
  live: LiveTask | null;
  isAssignee: boolean;
  canManage: boolean;
}): TaskCardControl[] {
  const { live, isAssignee, canManage } = input;
  if (!live) return [];
  const stored = actionStatus(live);
  if (isAssignee && stored === "TODO") return ["start"];
  if (isAssignee && stored === "IN_PROGRESS") return ["complete"];
  if (stored !== "COMPLETED" || !canManage) return [];
  if (!taskSendBackOpen({ ...live, stored_status: stored })) {
    return ["confirmed"];
  }
  if (isAssignee) return [];
  if (live.points_awarded || !taskNeedsSignOff(live)) return ["reject"];
  return ["confirm", "reject"];
}

/**
 * What the new look's task card (R6Cards, web and the phone) offers from
 * the card itself, from `taskCardControls`: Start, Mark done and Confirm as
 * one press, and Open task for whatever takes more than a press.
 *
 * - Mark done is one press only when the task asks for no proof and wasn't
 *   sent back (the assignee then answers the officer); otherwise the task's
 *   page takes the proof or the reply.
 * - The card draws no photo or link, so a completion with proof to look at
 *   is confirmed on the task's page, where the proof is.
 * - An officer can reach a task the card offers them nothing on (to edit
 *   it) until its points are paid; beside a press it would be a second
 *   action.
 *
 * Nothing at all while Tasks is off for the chapter.
 */
export function taskCardPresses(input: {
  live: LiveTask | null;
  isAssignee: boolean;
  canManage: boolean;
  tasksOff: boolean;
}): { start: boolean; complete: boolean; confirm: boolean; onPage: boolean } {
  const { live, isAssignee, canManage, tasksOff } = input;
  const controls = tasksOff
    ? []
    : taskCardControls({ live, isAssignee, canManage });
  const atOnce =
    live !== null && live.proof_kind === "none" && !isSentBack(live);
  const start = controls.includes("start");
  const complete = controls.includes("complete") && atOnce;
  const confirm = controls.includes("confirm") && live?.proof_kind === "none";
  const onPage =
    controls.includes("reject") ||
    (controls.includes("complete") && !atOnce) ||
    (!tasksOff &&
      canEditCardTask({ live, canManage }) &&
      !start &&
      !complete &&
      !confirm);
  return { start, complete, confirm, onPage };
}

/**
 * Whether a completion can still be sent back (#4635), for a `tasks:manage`
 * holder: marked done, and not yet paid, or signed off as it was marked
 * because it needed no sign-off (`taskSignedOffAutomatically`), where nothing
 * was paid. The API's own test (`isReopenable`). The chat task card and the
 * phone's task screen and long-press menu (#5513) offer Send back by it.
 */
export function taskSendBackOpen(task: {
  stored_status?: string | null;
  points_awarded?: boolean | null;
  completed_at?: string | null;
  confirmed_at?: string | null;
  point_reward?: number | null;
  proof_kind?: string | null;
}): boolean {
  return (
    task.stored_status === "COMPLETED" &&
    (!task.points_awarded || taskSignedOffAutomatically(task))
  );
}

/**
 * Whether the viewer is a task card's assignee, for its controls: the live
 * task's assignee once it is read, since an edit may have reassigned it
 * (#4296), else the snapshot's. A missing viewer matches no one.
 */
export function viewerIsCardAssignee(
  viewerId: string | null | undefined,
  snapshotAssigneeId: string | null | undefined,
  live: Pick<LiveTask, "assignee_id"> | null,
): boolean {
  if (!viewerId) return false;
  return viewerId === (live?.assignee_id ?? snapshotAssigneeId);
}

/**
 * Whether a task card offers its viewer Edit (#4512): a `tasks:manage`
 * holder, once the live task is read, until the task is confirmed. The same
 * rule as the Tasks board's Edit (#4296): a confirmed task's points were paid
 * on it as it stood, so it has none. The card is how Activity and chat show a
 * task, so this is what puts Edit wherever a task is shown.
 */
export function canEditCardTask(input: {
  live: LiveTask | null;
  canManage: boolean;
}): boolean {
  return input.canManage && !!input.live && !input.live.points_awarded;
}

/** A task as an edit form opens it: the fields it shows and compares. */
export interface EditableCardTask {
  id: string;
  title: string;
  description: string | null;
  assignee_id: string;
  /** Null for a task with no due date (#5761). */
  due_date: string | null;
  due_at: string | null;
  point_reward: number | null;
  status: TaskStatus;
  stored_status: TaskStatus | undefined;
  subtasks: TaskSubtask[];
  /**
   * Its photos (#4635), reference then proof: the edit form keeps the
   * reference ones, the way the board's task row carries them.
   */
  photos: LiveTaskPhoto[];
  proof_kind: TaskProofKind;
  /**
   * How it repeats, on a copy of a repeating task (#5119): the edit shows
   * its Repeat and asks "This task only" / "All upcoming tasks", as the
   * board's does. `null` for a task that doesn't repeat.
   */
  series: TaskSeriesLine | null;
}

/** A task read's `series`, or `null` when it isn't one (#5119). */
export function readTaskSeries(value: unknown): TaskSeriesLine | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.recurrence_rule !== "string" ||
    typeof v.next_due_date !== "string" ||
    typeof v.ended !== "boolean"
  ) {
    return null;
  }
  return {
    recurrence_rule: v.recurrence_rule,
    next_due_date: v.next_due_date,
    ended: v.ended,
  };
}

/**
 * `useTask`'s data as what an edit form opens on, or `null` while it can't
 * be edited from (not read yet, or missing a field the form needs).
 */
export function readEditableCardTask(data: unknown): EditableCardTask | null {
  const live = readLiveTask(data);
  if (!live) return null;
  const r = data as Record<string, unknown>;
  if (
    typeof r.title !== "string" ||
    typeof r.assignee_id !== "string" ||
    r.assignee_id === "" ||
    // Null is a task with no due date (#5761); anything else is unreadable.
    (r.due_date !== null &&
      (typeof r.due_date !== "string" || r.due_date === ""))
  ) {
    return null;
  }
  return {
    id: live.id,
    title: r.title,
    description: typeof r.description === "string" ? r.description : null,
    assignee_id: r.assignee_id,
    due_date: typeof r.due_date === "string" ? r.due_date : null,
    due_at: typeof r.due_at === "string" && r.due_at !== "" ? r.due_at : null,
    point_reward: typeof r.point_reward === "number" ? r.point_reward : null,
    status: live.status,
    stored_status: live.stored_status,
    subtasks: Array.isArray(r.subtasks) ? (r.subtasks as TaskSubtask[]) : [],
    photos: live.photos,
    proof_kind: live.proof_kind,
    series: readTaskSeries(r.series),
  };
}

/*
 * The task lifecycle ladder, as the *client* is allowed to walk it.
 *
 * Mirrors `VALID_ASSIGNEE_TRANSITIONS` in
 * `apps/api/src/application/services/task.service.ts`, which is the authority.
 * This copy exists only so a task surface can stop *offering* a tap it knows
 * will 400; it never grants one — the server re-checks every PATCH and
 * `useUpdateTaskStatus` rolls back on rejection.
 *
 * Two facts shape every caller.
 *
 * **There is no `TODO → COMPLETED` edge.** The server's table is
 * `TODO → [IN_PROGRESS]`, `IN_PROGRESS → [COMPLETED]`, `COMPLETED → []`. A
 * checkbox is drawn as a binary control (`canvas-screens.dc.html` s08), but
 * completing a fresh task is genuinely two writes. Any "one tap, one PATCH"
 * implementation collects a guaranteed 400 on every `TODO` row.
 *
 * **The ladder is keyed off `stored_status`, never `status`.** `OVERDUE` is
 * synthesized at read time and collapses `TODO` and `IN_PROGRESS` into one
 * indistinct value, so a client holding only `status` cannot tell which
 * transition is legal — which is precisely why #1051 put `stored_status` on the
 * wire. `useUpdateTaskStatus`'s `onMutate` patches both halves, so the value
 * read here stays correct through an optimistic write.
 */

/**
 * The full write sequence one tap should send, keyed by the stored status.
 *
 * **Not** a copy of the server's table — `TODO` maps to two writes because the
 * server accepts only `IN_PROGRESS` from `TODO`, and a drawn checkbox means
 * "done". This is the ladder that reaches the drawn outcome through transitions
 * the server will actually take.
 *
 * `OVERDUE` has no rung of its own. The API derives it on read and never
 * writes it, but the column allows it and older rows carry it, and a stored
 * `OVERDUE` takes the `TODO` ladder: the server accepts `OVERDUE →
 * IN_PROGRESS`, the move Start makes. `actionStatus` maps it, the rule every
 * task surface keys its actions off (`spec/behavior/tasks.md`).
 */
const LADDER: Record<"TODO" | "IN_PROGRESS" | "COMPLETED", TaskStatus[]> = {
  TODO: ["IN_PROGRESS", "COMPLETED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
};

/**
 * Is this task still owed?
 *
 * The same predicate `selectNextTask` (`apps/mobile/components/chat/
 * up-next-strip.tsx`) applies when it picks the UP NEXT row — "`COMPLETED`
 * excluded, `OVERDUE` kept" — stated once here so the strip and the task rows
 * cannot drift into two definitions of an open task. The strip picks one row
 * and the rows render every one, so they share the rule rather than the
 * selector.
 */
export function isOpenTask(storedStatus: string | null): boolean {
  return storedStatus !== "COMPLETED";
}

/**
 * The PATCH sequence one checkbox tap should send, in order.
 *
 * An empty array means **the row must not be pressable at all** — not that the
 * handler should no-op. A control that silently swallows taps reads as
 * broken; the caller drops its press entirely and marks the control disabled.
 *
 * Which rung is `actionStatus`'s answer, so the task rows and both chat task
 * cards offer the same move on the same row. `displayStatus` is only consulted
 * in the degraded branch: a row with no `stored_status` (a pre-#1051 API) is
 * recoverable when the display value is itself a stored one, and
 * unrecoverable when it is `OVERDUE`. There, offering either transition is a
 * coin flip that 400s half the time, so the row goes inert instead.
 */
export function nextTapSequence(
  storedStatus: string | null,
  displayStatus: string | null,
): TaskStatus[] {
  // A stored value this module doesn't know is not the degraded branch:
  // guessing from the display could offer a write the server refuses.
  if (storedStatus !== null && !isTaskStatus(storedStatus)) return [];
  const stored = storedStatus ?? undefined;
  const status = isTaskStatus(displayStatus) ? displayStatus : stored;
  if (status === undefined) return [];
  const rung = actionStatus({ status, stored_status: stored });
  return rung === undefined || rung === "OVERDUE" ? [] : LADDER[rung];
}

/**
 * What a task row's checkbox sends, both ways: the ladder to done on an open
 * task, and back to `IN_PROGRESS` on the viewer's own completion an officer
 * hasn't confirmed (`canReopenOwnTask`), the way a checked reminder unchecks.
 * Empty once confirmed: points have moved, and the server refuses the reopen.
 * A task that needed no sign-off (no points, no proof; #4635) is Done as it
 * is marked, signed off with nothing paid, so its box still unchecks; one an
 * officer confirmed doesn't (`taskSignedOffAutomatically`).
 *
 * It reads the moves as the assignee's and takes no assignee argument: a
 * caller offers the box only on the viewer's own task (Everyone's checks
 * `assigneeId`, #5948; the task screen, `taskScreenControls`).
 */
export function checkboxSequence(row: {
  storedStatus: string | null;
  displayStatus: string | null;
  pointsAwarded: boolean;
  pointReward?: number | null;
  /** Omitted reads as needing sign-off, the safe side. */
  proofKind?: TaskProofKind;
  completedAt?: string | null;
  confirmedAt?: string | null;
}): TaskStatus[] {
  const stored = isTaskStatus(row.storedStatus) ? row.storedStatus : undefined;
  if (
    canReopenOwnTask({
      stored,
      pointsAwarded: row.pointsAwarded,
      isAssignee: true,
      signedOffAutomatically:
        row.proofKind !== undefined &&
        taskSignedOffAutomatically({
          points_awarded: row.pointsAwarded,
          completed_at: row.completedAt,
          confirmed_at: row.confirmedAt,
          point_reward: row.pointReward,
          proof_kind: row.proofKind,
        }),
    })
  ) {
    return ["IN_PROGRESS"];
  }
  return nextTapSequence(row.storedStatus, row.displayStatus);
}

/**
 * Was this Mark done refused for want of proof (`TASK_PROOF_REQUIRED_CODE`,
 * #4565) or, on a task an officer sent back, of something new
 * (`TASK_RESUBMIT_NEEDS_CHANGE_CODE`, #4635)? The line to show, or `null` for
 * any other failure. Matched by the code, never the message, as an installed
 * build must be, and said in the shared copy web shows (`copyForErrorCode`).
 *
 * The phone asks for proof before it sends (`taskMarkDoneCheck`), so this is the
 * case where the task changed after it was read (an officer switched it to
 * Photo, or sent it back). The board and the task card then open the Mark
 * done sheet with this line in it, so the member adds what's missing there.
 */
export function taskProofRefusal(error: unknown): string | null {
  if (statusOf(error) !== 400) return null;
  const code = codeOf(error);
  if (
    code === TASK_PROOF_REQUIRED_CODE ||
    code === TASK_RESUBMIT_NEEDS_CHANGE_CODE
  ) {
    return copyForErrorCode(code);
  }
  return null;
}
