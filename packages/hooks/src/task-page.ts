/**
 * The task page's rules (#5492, cutover 3A2 #7001): one task's row as both
 * apps read it off `GET /v1/tasks` (`toTaskRow`), which controls a viewer
 * gets on its page and in its long-press menu, where the bar puts them, its
 * History, and a group task's copies. Pure, so web's and the phone's task
 * pages compose them and their specs drive them here. The phone's task
 * screen (`apps/mobile/app/(app)/task-details.tsx`) was their first reader.
 *
 * Every control follows `task.controller.ts` exactly. Mark done is the
 * assignee's or a `tasks:manage` holder's (`PATCH /v1/tasks/:id/status`);
 * Mark not done only the assignee's, before an officer confirms (an officer
 * moving someone's completion back is Send back, its own endpoint). Edit,
 * Delete and Remove people are `tasks:manage`, and Edit is refused once a
 * task is confirmed. There is no creator rule. Confirm and Send back
 * (`POST /v1/tasks/:id/confirm` and `/reject`, #5513) are a `tasks:manage`
 * holder's. Confirm is on a completion waiting on their sign-off, never
 * their own (`taskAwaitsReview`: the API refuses a self-confirm). Send back
 * is wherever chat's task card offers it (`taskSendBackOpen`, the API's
 * `isReopenable`): any completion not yet paid, or signed off as it was
 * marked; on their own the page offers Mark not done instead, which does
 * the same for the assignee.
 *
 * A row's long-press menu (#5492) reads the same controls
 * (`taskMenuKeys`), so the menu and the page can't disagree about who may
 * do what.
 *
 * `GET /v1/tasks` is declared in `openapi.json` with no response schema, so
 * `openapi-typescript` infers its body as `never`. It is narrowed at the
 * boundary here, and a row that cannot be drawn honestly is dropped rather
 * than rendering "Invalid Date" downstream.
 *
 * Imported by path (`@repo/hooks/task-page`), not through the package's
 * index.
 */

import {
  formatPointsChip,
  formatRelativeDayTime,
  localIsoDate,
} from "@repo/formatting";
import type { TaskFormSeed } from "@repo/chat-core/task-form";
import {
  cantAskForMoreTime,
  mayNudgeTask,
  readFrappLinks,
  TASK_EXTENSION_NEEDS_OFFICER,
  TASK_EXTENSION_STATUSES,
  TASK_FOLLOWER_COPY,
  TASK_NUDGE_WORDS,
  taskGroupLabel,
  taskNeedsSignOff,
  taskSeriesLive,
  taskSignedOffAutomatically,
  type CantAskForMoreTime,
  type FrappLink,
  type TaskExtensionNeedsOfficer,
  type TaskProofKind,
  type TaskSeriesLine,
} from "@repo/validation";
import {
  canReopenOwnTask,
  checkboxSequence,
  isOpenTask,
  isSentBack,
  isTaskStatus,
  localTaskStatus,
  readLiveTaskPhotos,
  readTaskSeries,
  TASK_ACTION_LABELS,
  taskSendBackOpen,
  type LiveTask,
  type LiveTaskPhoto,
} from "./task-card";
import {
  taskAwaitsReview,
  taskCompletedBy,
  taskConfirmLabel,
} from "./task-review";
import type { TaskExtensionSummary } from "./use-task-extensions";
import type { TaskStatus } from "./use-tasks";
import { num, records, str } from "./narrow";

export interface TaskRowModel {
  id: string;
  title: string;
  /** Free text the officer wrote when assigning it. Read on the task screen. */
  description: string | null;
  /** Who assigned it: the member an unconfirmed completion is waiting on. */
  createdBy: string | null;
  /** The persisted status. What `nextTapSequence` keys off. May be `null`. */
  storedStatus: string | null;
  /** What the server wants rendered — may be the synthesized `OVERDUE`. */
  displayStatus: string | null;
  dueDate: string | null;
  /** The stored `due_date`, the creator's calendar day, for an edit (#4296). */
  dueDay: string | null;
  /** The stored `due_at`, when it has a time, for an edit (#4296). */
  dueAt: string | null;
  /** Whom it is assigned to. */
  assigneeId: string | null;
  completedAt: string | null;
  /** Who marked it done (#5732); null while open or from an older read. */
  completedBy: string | null;
  /** When an officer confirmed it; `null` while it waits on one. */
  confirmedAt: string | null;
  pointReward: number | null;
  pointsAwarded: boolean;
  isDone: boolean;
  isOverdue: boolean;
  /** Its checklist, in order (#4003); empty for none. */
  subtasks: TaskRowSubtask[];
  /** What Mark done needs (#4635): nothing, photos or a link. */
  proofKind: TaskProofKind;
  /** The assignee's link proof, while the completion stands. */
  proofLink: string | null;
  /** When and why an officer last sent it back (#4635). */
  sentBackAt: string | null;
  sentBackReason: string | null;
  /** The assignee's reply sent with Mark done. */
  completionNote: string | null;
  /** Reference photos, then proof photos, each in order (#4635). */
  photos: LiveTaskPhoto[];
  /** When it was assigned: the task screen's first History line (#5492). */
  createdAt: string | null;
  /** The group task this is one member's copy of (#4295 step 3), or `null`. */
  groupId: string | null;
  /** The minutes it was suggested from (#5562): read for their name now. */
  meetingId: string | null;
  /**
   * The tier, role or group it is from (#5473, `tasks.md` § Following a
   * task), as `tier:<id>` / `role:<id>` / `group:<id>`, or `null` for a task
   * from its creator alone.
   */
  followedBy: string | null;
  /** That tier's, role's or group's name now; `null` once deleted. */
  followedByName: string | null;
  /** Its Frapp links (`spec/behavior/frapp-links.md`), ids only for a record. */
  attachments: FrappLink[];
  /**
   * The group this copy is one of (#4295 step 3; 2026-11-18): who the task
   * went to and how far along the copies are, or `null` for one person's.
   */
  group: TaskRowGroup | null;
  /**
   * The Up for grabs posting it was claimed from, or `null`: its assignee
   * can give it back until it is done.
   */
  openTaskId: string | null;
  /**
   * The repeating series this task is a copy of (#5119): its rule, next day
   * and whether it ended, or `null` for a task that doesn't repeat.
   */
  series: TaskSeriesLine | null;
  /**
   * A fixed deadline (#6096): never extendable, and drawn urgent (the
   * danger red) to its assignee.
   */
  fixedDeadline: boolean;
  /** Its latest request for more time (#6096), or `null` for none. */
  extension: TaskExtensionSummary | null;
  /**
   * How many times it was reminded from chat (#6485): counted task mentions,
   * at most one per sender an hour. 0 from an older API.
   */
  reminderCount: number;
  /**
   * The latest nudge (#8003): when, and who sent it. `null` for never, and
   * from an older API.
   */
  lastNudgedAt: string | null;
  lastNudgedBy: string | null;
  /**
   * On the assignee's own task (#6096): they used 3 extensions in 30 days and
   * can't ask again until an officer restores it.
   */
  extensionRequestsBlocked: boolean;
}

/** A group task's summary, as the task reads carry it (`group`). */
export interface TaskRowGroup {
  audience: string;
  /** The role or chapter group it went to (`role`, `group`), else `null`. */
  targetId: string | null;
  targetName: string | null;
  total: number;
  /** Copies marked done, confirmed or still waiting on an officer. */
  done: number;
  confirmed: number;
}

function toGroup(value: unknown): TaskRowGroup | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const audience = str(record, "audience");
  if (!audience) return null;
  return {
    audience,
    targetId: str(record, "target_id"),
    targetName: str(record, "target_name"),
    total: num(record, "total") ?? 0,
    done: num(record, "done") ?? 0,
    confirmed: num(record, "confirmed") ?? 0,
  };
}

/**
 * Whether an officer sent the task back and it waits on its assignee
 * (Needs changes, #4635), by the shared rule (`isSentBack`).
 */
export function rowIsSentBack(row: TaskRowModel): boolean {
  const stored = isTaskStatus(row.storedStatus) ? row.storedStatus : undefined;
  const status = isTaskStatus(row.displayStatus)
    ? row.displayStatus
    : (stored ?? "TODO");
  return isSentBack({
    status,
    stored_status: stored,
    sent_back_at: row.sentBackAt,
  });
}

/** Whether a completion of this task waits on an officer (#4635, decision C). */
export function rowNeedsSignOff(row: TaskRowModel): boolean {
  return taskNeedsSignOff({
    point_reward: row.pointReward,
    proof_kind: row.proofKind,
  });
}

/**
 * Whether the completion was signed off as it was marked done, needing no
 * sign-off (#4635), rather than confirmed by an officer: it can still be
 * taken back.
 */
export function rowSignedOffAutomatically(row: TaskRowModel): boolean {
  return taskSignedOffAutomatically({
    points_awarded: row.pointsAwarded,
    completed_at: row.completedAt,
    confirmed_at: row.confirmedAt,
    point_reward: row.pointReward,
    proof_kind: row.proofKind,
  });
}

export interface TaskRowSubtask {
  id: string;
  title: string;
  done: boolean;
}

function toSubtasks(value: unknown): TaskRowSubtask[] {
  if (!Array.isArray(value)) return [];
  const rows: TaskRowSubtask[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = str(record, "id");
    const title = str(record, "title");
    if (!id || !title) continue;
    rows.push({ id, title, done: typeof record.done_at === "string" });
  }
  return rows;
}

/** One `GET /v1/tasks` row as the board draws it, or `null` if it can't be. */
export function toTaskRow(row: Record<string, unknown>): TaskRowModel | null {
  const id = str(row, "id");
  const title = str(row, "title");
  if (!id || !title) return null;

  const storedStatus = str(row, "stored_status");
  const displayStatus = str(row, "status");

  return {
    id,
    title,
    description: str(row, "description"),
    createdBy: str(row, "created_by"),
    storedStatus,
    displayStatus,
    // A task due at a time carries its instant here, so the subtitle, the
    // urgency and the order all read the time (#4003).
    dueDate: str(row, "due_at") ?? str(row, "due_date"),
    dueDay: str(row, "due_date"),
    dueAt: str(row, "due_at"),
    assigneeId: str(row, "assignee_id"),
    completedAt: str(row, "completed_at"),
    completedBy: str(row, "completed_by"),
    confirmedAt: str(row, "confirmed_at"),
    pointReward: num(row, "point_reward"),
    pointsAwarded: row.points_awarded === true,
    // Read off the row, never recomputed. `toDisplayStatus` derives it in UTC
    // against the *server's* today; a local recomputation would disagree with it
    // every evening west of Greenwich — which is exactly when someone finishes
    // a task due today.
    isDone: !isOpenTask(storedStatus ?? displayStatus),
    // The server's Overdue, read by the member's own day (#5774): it calls a
    // task with only a date overdue once that date ends in UTC, the evening
    // here, so a task due today read Overdue on Calendar's Tasks (Paul,
    // 2026-12-15). It only ever takes Overdue away, never adds it.
    isOverdue:
      displayStatus === "OVERDUE" &&
      localTaskStatus({
        status: displayStatus,
        stored_status: isTaskStatus(storedStatus) ? storedStatus : undefined,
        due_date: str(row, "due_date"),
        due_at: str(row, "due_at"),
      }) === "OVERDUE",
    subtasks: toSubtasks(row.subtasks),
    proofKind:
      row.proof_kind === "photo" || row.proof_kind === "link"
        ? row.proof_kind
        : "none",
    proofLink: str(row, "proof_link"),
    sentBackAt: str(row, "sent_back_at"),
    sentBackReason: str(row, "sent_back_reason"),
    completionNote: str(row, "completion_note"),
    photos: readLiveTaskPhotos(row.photos),
    createdAt: str(row, "created_at"),
    groupId: str(row, "group_id"),
    meetingId: str(row, "meeting_id"),
    followedBy: str(row, "followed_by"),
    followedByName: str(row, "followed_by_name"),
    attachments: readFrappLinks(row.attachments),
    group: toGroup(row.group),
    openTaskId: str(row, "open_task_id"),
    series: readTaskSeries(row.series),
    fixedDeadline: row.fixed_deadline === true,
    extension: readExtension(row.extension),
    reminderCount:
      typeof row.reminder_count === "number" && row.reminder_count > 0
        ? row.reminder_count
        : 0,
    lastNudgedAt: str(row, "last_nudged_at"),
    lastNudgedBy: str(row, "last_nudged_by"),
    extensionRequestsBlocked: row.extension_requests_blocked === true,
  };
}

const EXTENSION_STATUSES: readonly string[] = TASK_EXTENSION_STATUSES;
const NEEDS_OFFICER: readonly string[] = TASK_EXTENSION_NEEDS_OFFICER;

function readNeedsOfficer(
  value: string | null,
): TaskExtensionSummary["needs_officer"] {
  return value && NEEDS_OFFICER.includes(value)
    ? (value as TaskExtensionNeedsOfficer)
    : null;
}

/**
 * A task read's `extension` (#6096), or `null` for none or one this build
 * can't read: a status it doesn't know, or no day asked for.
 */
function readExtension(value: unknown): TaskExtensionSummary | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const id = str(record, "id");
  const status = str(record, "status");
  const toDueDate = str(record, "to_due_date");
  if (!id || !status || !EXTENSION_STATUSES.includes(status) || !toDueDate) {
    return null;
  }
  return {
    id,
    status: status as TaskExtensionSummary["status"],
    reason: str(record, "reason") ?? "",
    from_due_date: str(record, "from_due_date") ?? "",
    from_due_at: str(record, "from_due_at"),
    to_due_date: toDueDate,
    to_due_at: str(record, "to_due_at"),
    needs_officer: readNeedsOfficer(str(record, "needs_officer")),
    auto_approved: record.auto_approved === true,
    decline_reason: str(record, "decline_reason"),
    decided_at: str(record, "decided_at"),
    created_at: str(record, "created_at") ?? "",
  };
}

/**
 * Who a group task went to, in the shared words (`taskGroupLabel`):
 * "Everyone", "Everyone in Philanthropy", "6 people". `null` for one
 * person's task.
 */
export function rowGroupLabel(row: TaskRowModel): string | null {
  if (!row.group) return null;
  return taskGroupLabel({
    audience: row.group.audience,
    target_name: row.group.targetName,
    total: row.group.total,
  });
}

/** A row's status as `taskStatusLabel` and the status hue read it. */
export function rowStatus(row: TaskRowModel): {
  status: TaskStatus;
  stored_status?: TaskStatus;
  points_awarded: boolean;
  sent_back_at: string | null;
  point_reward: number | null;
  proof_kind: TaskRowModel["proofKind"];
} {
  const stored = isTaskStatus(row.storedStatus) ? row.storedStatus : undefined;
  return {
    status: isTaskStatus(row.displayStatus)
      ? row.displayStatus
      : (stored ?? "TODO"),
    stored_status: stored,
    points_awarded: row.pointsAwarded,
    sent_back_at: row.sentBackAt,
    point_reward: row.pointReward,
    proof_kind: row.proofKind,
  };
}

export interface TaskScreenControls {
  /** Whether the viewer may mark it done: the long-press menu's first row. */
  markDone: boolean;
  /**
   * Mark done as the page's main action, with the proof fields above it:
   * only on the viewer's own task. An officer opens someone else's to see
   * how it's going, not to hand in their proof (2026-12-14).
   */
  markDoneHere: boolean;
  /**
   * An officer's Mark done on someone else's task, in the page's ⋯: only
   * where no proof is owed, since the proof is theirs to send.
   */
  markDoneForThem: boolean;
  /**
   * An officer's sign-off on someone's completion (#5513): the accent pill,
   * where Mark done would be (a done task has no Mark done).
   */
  confirm: boolean;
  /**
   * Confirm in a row's long-press menu, which shows no proof: only on a task
   * that asked for none, the To review row's own rule (#4635), so a photo or
   * link is seen on the screen before it is confirmed.
   */
  confirmInMenu: boolean;
  /** Send back, with a reason (`taskBarLayout` says where it sits). */
  sendBack: boolean;
  edit: boolean;
  /** The minus, on a group task's copy. */
  removePeople: boolean;
  /**
   * In More: Start, the assignee's To do → In progress (#5492), which chat's
   * task card offers and the screen otherwise didn't.
   */
  start: boolean;
  /** In More: Mark not done. */
  reopen: boolean;
  /** In More: Give it back, on a task claimed from Up for grabs. */
  release: boolean;
  /** In More, destructive. */
  delete: boolean;
  /** In More, destructive and last: every copy of a group task. */
  deleteForEveryone: boolean;
  /**
   * The long-press menu's Reassign: the screen's edit, opened on Assign to.
   * On a group's copy too, which hands over that one copy (#5514): the
   * instance edit takes `assignee_id`, though a group edit refuses it.
   */
  reassign: boolean;
  /** The long-press menu's Duplicate: New task, filled in from this one. */
  duplicate: boolean;
  /**
   * Ask for more time (#6096): the assignee of an open, dated task with no
   * fixed deadline, no request waiting and the right to ask
   * (`cantAskForMoreTime`). A round on the bar, or in More when it is full.
   */
  askForMoreTime: boolean;
  /**
   * Nudge (#8003): someone else's open task the viewer gave, or any member's
   * for an officer (`mayNudgeTask`). Shown even inside the day after a
   * nudge, as Nudged and greyed (`nudgedRecently`).
   */
  nudge: boolean;
}

export function taskScreenControls({
  row,
  viewerId,
  canManage,
  toggleRefused,
}: {
  row: TaskRowModel;
  viewerId: string | null;
  /** `tasks:manage`, read with `can`, so an owner's `*` counts. */
  canManage: boolean;
  /**
   * A gate refusal latched on a status or review write (#2710): no Mark
   * done, Confirm or Send back. The routes share the subscription and module
   * gates, so a refusal on one is a refusal on all.
   */
  toggleRefused: boolean;
}): TaskScreenControls {
  const isAssignee = viewerId !== null && row.assigneeId === viewerId;
  const stored = isTaskStatus(row.storedStatus) ? row.storedStatus : undefined;
  const reviewed = {
    assignee_id: row.assigneeId,
    stored_status: stored ?? null,
    points_awarded: row.pointsAwarded,
    completed_at: row.completedAt,
    confirmed_at: row.confirmedAt,
    point_reward: row.pointReward,
    proof_kind: row.proofKind,
  };
  const awaitsReview =
    !toggleRefused && taskAwaitsReview(reviewed, { viewerId, canManage });
  // The screen's edit in place (#5514): a confirmed task can't change, and
  // the fields need an assignee (an undated task is editable, #5761).
  const edit = taskEditable(editFactsOfRow(row), canManage);
  // A status this build doesn't know has no sequence to send, so no Mark
  // done that would do nothing (the board's `canToggle` guard).
  const markDone =
    !row.isDone &&
    (isAssignee || canManage) &&
    !toggleRefused &&
    checkboxSequence(row).length > 0;
  return {
    markDone,
    markDoneHere: markDone && isAssignee,
    // Not before the viewer is known: it may be their own.
    markDoneForThem:
      markDone && viewerId !== null && !isAssignee && row.proofKind === "none",
    confirm: awaitsReview,
    confirmInMenu: awaitsReview && row.proofKind === "none",
    // Not before the viewer is known: it may be their own.
    sendBack:
      !toggleRefused &&
      canManage &&
      viewerId !== null &&
      !isAssignee &&
      taskSendBackOpen(reviewed),
    edit,
    removePeople: canManage && row.groupId !== null,
    reopen:
      !toggleRefused &&
      canReopenOwnTask({
        stored,
        pointsAwarded: row.pointsAwarded,
        isAssignee,
        signedOffAutomatically: rowSignedOffAutomatically(row),
      }),
    // The API's assignee transition: their own task, still To do. The
    // stored status, as the card reads it, so an overdue To do starts too.
    start: isAssignee && stored === "TODO" && !toggleRefused,
    // The assignee of a task taken from Up for grabs, until it is done
    // (`POST /v1/tasks/:id/release`).
    release: isAssignee && row.openTaskId !== null && !row.isDone,
    delete: canManage,
    deleteForEveryone: canManage && row.groupId !== null,
    reassign: edit,
    // Creating needs `tasks:manage` (`POST /v1/tasks`), nothing more.
    duplicate: canManage,
    // An officer who can edit the task moves its due themselves, as on web.
    askForMoreTime:
      !edit && !toggleRefused && rowCantAskForMoreTime(row, viewerId) === null,
    nudge: mayNudgeTask(
      {
        assigneeId: row.assigneeId,
        createdBy: row.createdBy,
        done: row.isDone,
        lastNudgedAt: row.lastNudgedAt,
      },
      viewerId,
      canManage,
    ),
  };
}

/** A task's long-press menu rows (#5492), in the order they are drawn. */
export type TaskMenuKey =
  | "markDone"
  | "confirm"
  | "sendBack"
  | "start"
  | "askForMoreTime"
  | "reopen"
  | "edit"
  | "reassign"
  | "removePeople"
  | "duplicate"
  | "delete"
  | "deleteForEveryone";

/**
 * Which rows a task's long-press menu draws: what the task screen offers the
 * same viewer, less Give it back (the screen's, by its More). Mark done is
 * the task screen's pill, so it leads, or on a completion waiting on the
 * viewer, Confirm (where no proof needs seeing first) then Send back
 * (#5513); the two deletes are last, and red.
 *
 * `group`: a Calendar row that stands for every copy of a group task
 * (an officer's "4 of 12 done"), which can only be acted on as a group:
 * Remove people, Duplicate, Delete for everyone.
 */
export function taskMenuKeys(
  controls: TaskScreenControls,
  scope: "copy" | "group" = "copy",
): TaskMenuKey[] {
  const keys: TaskMenuKey[] = [];
  if (scope === "copy") {
    if (controls.markDone) keys.push("markDone");
    if (controls.confirmInMenu) keys.push("confirm");
    if (controls.sendBack) keys.push("sendBack");
    if (controls.start) keys.push("start");
    if (controls.askForMoreTime) keys.push("askForMoreTime");
    if (controls.reopen) keys.push("reopen");
    if (controls.edit) keys.push("edit");
    if (controls.reassign) keys.push("reassign");
  }
  if (controls.removePeople) keys.push("removePeople");
  if (controls.duplicate) keys.push("duplicate");
  if (scope === "copy" && controls.delete) keys.push("delete");
  if (controls.deleteForEveryone) keys.push("deleteForEveryone");
  return keys;
}

/** A task page's ⋯ rows (#7897), in the order they are drawn. */
export type TaskPageMenuKey =
  | "markDoneForThem"
  | "start"
  | "release"
  | "duplicate"
  | "copyLink"
  | "sendInChat"
  | "delete"
  | "deleteForEveryone";

/**
 * Which rows a task page's ⋯ draws (#7897), on web
 * (`apps/web/frapp/tasks/task-page.tsx`) and the phone
 * (`apps/mobile/frapp/tasks/task-screen.tsx`): an officer's Mark done for
 * them on someone else's task, Start and Give it back for the assignee,
 * Duplicate for whoever may create, Copy link and Send in chat (#8187) for
 * anyone who can see it, then after a line the deletes. Edit is the header's button,
 * Mark done, Confirm and More time the page's own. Copy link is always
 * there; where it is the only row, the page draws it as its own icon
 * button (`loneMenuRow`), never a ⋯ of one.
 */
export function taskPageMenuKeys(
  controls: TaskScreenControls,
): TaskPageMenuKey[] {
  const keys: TaskPageMenuKey[] = [];
  if (controls.markDoneForThem) keys.push("markDoneForThem");
  if (controls.start) keys.push("start");
  if (controls.release) keys.push("release");
  if (controls.duplicate) keys.push("duplicate");
  keys.push("copyLink", "sendInChat");
  if (controls.delete) keys.push("delete");
  if (controls.deleteForEveryone) keys.push("deleteForEveryone");
  return keys;
}

/**
 * The ⋯ as both apps draw it: the common rows, a line, then the red ones.
 * `entryFor` makes one app's row.
 */
export function taskPageMenuEntries<E>(
  keys: readonly TaskPageMenuKey[],
  entryFor: (key: TaskPageMenuKey) => E,
): (E | "separator")[] {
  const red = (key: TaskPageMenuKey) =>
    key === "delete" || key === "deleteForEveryone";
  const entries: (E | "separator")[] = keys
    .filter((key) => !red(key))
    .map(entryFor);
  const reds = keys.filter(red);
  if (reds.length > 0) entries.push("separator", ...reds.map(entryFor));
  return entries;
}

/** A person row's answers on a task's People (#7897). */
export type TaskPersonMenuKey = "nudge" | "sendBack" | "decline" | "takeOff";

/**
 * A person row's ⋯ (#7897): the rare answers sit here, the main one
 * (Confirm, Approve) stays the row's button. Nudge first for the giver or an
 * officer on someone's open part (#8003), Send back beside a Confirm,
 * Decline beside an Approve, then after a line Take off this task, in red.
 */
export function taskPersonMenuKeys(person: {
  nudge?: boolean;
  review: boolean;
  extensionId: string | null;
  removable: boolean;
}): TaskPersonMenuKey[] {
  const keys: TaskPersonMenuKey[] = [];
  if (person.nudge) keys.push("nudge");
  if (person.review) keys.push("sendBack");
  if (person.extensionId) keys.push("decline");
  if (person.removable) keys.push("takeOff");
  return keys;
}

/** What a Delete removes: one copy, every copy of a group, or the repeat. */
export type TaskDeleteScope = "instance" | "group" | "series";

/** `useDeleteTask`'s argument for a Delete's answer. */
export function taskDeleteTarget(
  id: string,
  scope: TaskDeleteScope,
): string | { id: string; scope: "group" | "series" } {
  return scope === "instance" ? id : { id, scope };
}

/**
 * Whether an "All upcoming tasks" delete takes this copy with it (#5119):
 * the server ends the series and deletes its open copy only while it is
 * still to come and no one has started it (to do, no proof, no step
 * checked; `spec/behavior/tasks.md` § Repeating tasks). Any other copy stays,
 * so the task screen stays on it. Its answer doesn't say, so this is the
 * same rule read off the row.
 */
export function seriesDeleteTakesCopy(row: TaskRowModel): boolean {
  return (
    row.displayStatus === "TODO" &&
    (row.storedStatus ?? "TODO") === "TODO" &&
    !row.proofLink &&
    !row.photos.some((photo) => photo.kind === "proof") &&
    !row.subtasks.some((subtask) => subtask.done)
  );
}

/** Said on the task screen when the repeat stopped and this copy stayed. */
export const SERIES_STOPPED_LINE =
  "Stopped repeating. This task and any done or overdue ones stay.";

/** What decides whether a task can be edited, from a row or a card's read. */
export interface TaskEditFacts {
  pointsAwarded: boolean;
  confirmedAt: string | null;
  assigneeId: string | null;
}

export function editFactsOfRow(row: TaskRowModel): TaskEditFacts {
  return {
    pointsAwarded: row.pointsAwarded,
    confirmedAt: row.confirmedAt,
    assigneeId: row.assigneeId,
  };
}

/** A chat card's live task, as `taskEditable` reads it. */
export function editFactsOfLive(live: LiveTask): TaskEditFacts {
  return {
    pointsAwarded: live.points_awarded,
    confirmedAt: live.confirmed_at,
    assigneeId: live.assignee_id ?? null,
  };
}

/**
 * Who may edit a task in place (#5514), the task screen's rule and the chat
 * card's Edit gate alike, so the card never opens an edit the screen won't
 * draw: a `tasks:manage` holder, until the task is confirmed (paid, or
 * signed off), with an assignee (a task up for grabs has no assignee yet).
 * A task with no due date (#5761) is editable too: its Due field says so and
 * can give it one. The API refuses an edit once confirmed.
 */
export function taskEditable(task: TaskEditFacts, canManage: boolean): boolean {
  return (
    canManage &&
    !task.pointsAwarded &&
    task.confirmedAt === null &&
    task.assigneeId !== null
  );
}

/** Why the viewer can't ask, read off a task screen row. */
export function rowCantAskForMoreTime(
  row: TaskRowModel,
  viewerId: string | null,
): CantAskForMoreTime | null {
  return cantAskForMoreTime(
    {
      assignee_id: row.assigneeId ?? "",
      status: row.displayStatus ?? undefined,
      stored_status: row.storedStatus ?? undefined,
      points_awarded: row.pointsAwarded,
      due_date: row.dueDay,
      due_at: row.dueAt,
      fixed_deadline: row.fixedDeadline,
      extension: row.extension,
      extension_requests_blocked: row.extensionRequestsBlocked,
    },
    viewerId,
  );
}

/** The task fields Mark done reads. */
export interface MarkDoneTask {
  proofKind: TaskProofKind;
  /** It waits on its assignee after a send-back (Needs changes). */
  sentBack: boolean;
}

/**
 * Whether Mark done opens its sheet first (#4635): the task asks for a photo
 * or a link, or an officer sent it back and it needs something new. Any other
 * task is marked done at once, as before.
 */
export function markDoneAsks(task: MarkDoneTask): boolean {
  return task.proofKind !== "none" || task.sentBack;
}

/** Mark done's label: "Mark done with a photo" on a task that asks for one. */
export function markDoneLabel(base: string, proofKind: TaskProofKind): string {
  if (proofKind === "photo") return `${base} with a photo`;
  if (proofKind === "link") return `${base} with a link`;
  return base;
}

/** One History line: what happened, then when (and why, for a send-back). */
export interface TaskHistoryLine {
  key: "assigned" | "done" | "sent-back" | "nudged" | "confirmed";
  title: string;
  meta: string;
  at: number;
}

/**
 * What happened to the task, oldest first, from its own timestamps: no
 * history endpoint exists, so a step a later one overwrote (a completion an
 * officer sent back, then the next) shows only as it now stands, as
 * Todoist's task page lists the activity it holds.
 */
export function taskHistory(
  row: TaskRowModel,
  nameOf: (userId: string) => string,
  now: Date,
): TaskHistoryLine[] {
  const lines: TaskHistoryLine[] = [];
  const add = (
    key: TaskHistoryLine["key"],
    title: string,
    when: string | null,
    extra?: string | null,
  ) => {
    if (!when) return;
    const at = Date.parse(when);
    const label = formatRelativeDayTime(when, now);
    if (Number.isNaN(at) || !label) return;
    lines.push({
      key,
      title,
      meta: extra ? `${label} · ${extra}` : label,
      at,
    });
  };
  add(
    "assigned",
    row.createdBy ? `Assigned by ${nameOf(row.createdBy)}` : "Assigned",
    row.createdAt,
  );
  // Who marked it done (#5732): `completed_by`, since an officer may mark a
  // member's task done for them; the assignee on a completion from before
  // the API kept it. "Submitted to Exec board" when a group follows it
  // (#5473), the words web's review header takes
  // (`TASK_FOLLOWER_COPY.submittedTo`).
  if (row.isDone) {
    const doneBy = taskCompletedBy({
      completed_by: row.completedBy,
      assignee_id: row.assigneeId,
    });
    add(
      "done",
      doneBy ? `Marked done by ${nameOf(doneBy)}` : "Marked done",
      row.completedAt,
      row.followedBy
        ? TASK_FOLLOWER_COPY.submittedTo(row.followedByName)
        : null,
    );
  }
  add("sent-back", "Sent back", row.sentBackAt, row.sentBackReason);
  // The latest nudge (#8003), whoever sent it.
  add(
    "nudged",
    row.lastNudgedBy
      ? TASK_NUDGE_WORDS.nudgedBy(nameOf(row.lastNudgedBy))
      : TASK_NUDGE_WORDS.nudged,
    row.lastNudgedAt,
  );
  // A completion that needed no sign-off is confirmed as it is marked done:
  // its one line is Marked done.
  if (row.pointsAwarded && !rowSignedOffAutomatically(row)) {
    add("confirmed", "Confirmed", row.confirmedAt);
  }
  return lines.sort((a, b) => a.at - b.at);
}

/**
 * A group task's copies, one a member, read off the board's query: an
 * officer's `GET /v1/tasks` holds the whole chapter's tasks, so no endpoint
 * of its own is needed. Empty for anyone else, whose read holds only theirs.
 */
export function groupCopies(
  data: unknown,
  groupId: string | null,
): TaskRowModel[] {
  if (!groupId) return [];
  const copies: TaskRowModel[] = [];
  for (const raw of records(data)) {
    if (str(raw, "group_id") !== groupId) continue;
    const row = toTaskRow(raw);
    if (row?.assigneeId) copies.push(row);
  }
  return copies;
}

/** Every task a `GET /v1/tasks` read holds, as rows; unreadable ones left out. */
export function readTaskRows(data: unknown): TaskRowModel[] {
  return records(data).flatMap((raw) => {
    const row = toTaskRow(raw);
    return row ? [row] : [];
  });
}

/** Where a copy stands, for ordering Who has it: what's left leads. */
function copyRank(row: TaskRowModel): number {
  if (row.isOverdue) return 0;
  if (!row.isDone) return 1;
  if (!row.pointsAwarded) return 2;
  return 3;
}

/**
 * Who has it, in order: overdue, still to do, waiting on an officer, then
 * confirmed, by name within each, so the members still to finish lead, as
 * web's Who's left lists them.
 */
export function sortCopies(
  copies: readonly TaskRowModel[],
  nameOf: (userId: string) => string,
): TaskRowModel[] {
  return [...copies].sort(
    (a, b) =>
      copyRank(a) - copyRank(b) ||
      nameOf(a.assigneeId ?? "").localeCompare(nameOf(b.assigneeId ?? "")),
  );
}

/**
 * A copy Remove people may take out: one not yet confirmed. A confirmed copy
 * stays, its points paid on it, and the API refuses it.
 */
export function copyRemovable(copy: TaskRowModel): boolean {
  return !copy.pointsAwarded;
}

/**
 * Whether Remove may go ahead with these picks: at least one, and not every
 * copy, since taking out everyone is Delete for everyone (the API's 400).
 */
export function removalAllowed(
  picked: ReadonlySet<string>,
  copies: readonly TaskRowModel[],
): { ok: boolean; everyone: boolean; count: number } {
  const count = livePicks(picked, copies).size;
  const everyone = copies.length > 0 && count >= copies.length;
  return { ok: count > 0 && !everyone, everyone, count };
}

/**
 * The picks that still name a copy Remove may take out: a refetch can drop a
 * copy (taken out elsewhere) or confirm one meanwhile, and a pick left over
 * from it must not count, or send.
 */
export function livePicks(
  picked: ReadonlySet<string>,
  copies: readonly TaskRowModel[],
): ReadonlySet<string> {
  const removable = new Set(
    copies.filter(copyRemovable).map((copy) => copy.assigneeId),
  );
  return new Set([...picked].filter((userId) => removable.has(userId)));
}

/** "Remove 3", the select mode's one pill. */
export function removeLabel(count: number): string {
  return `Remove ${count}`;
}

/** What the confirm asks, and what is said once it lands. */
export function removeConfirmTitle(count: number): string {
  return count === 1 ? "Take 1 person out?" : `Take ${count} people out?`;
}

export const REMOVE_CONFIRM_BODY =
  "Their copies of this task are deleted. Everyone else keeps theirs.";

export function removedLine(count: number): string {
  // Every pick had left already (taken out from another phone or the web):
  // nothing changed, and saying "0 people" would read as a failure.
  if (count === 0) return "They were already off this task.";
  return count === 1
    ? "Took 1 person out of this task."
    : `Took ${count} people out of this task.`;
}

/** Said in select mode once every copy is picked. */
export const REMOVE_EVERYONE_NOTE =
  "That's everyone. Use Delete for everyone in More instead.";

/**
 * Mark done's words in the bar. With two or more round controls beside it
 * (an officer's Edit, Remove people, More), "Mark done with a photo" would
 * not fit a 320pt phone, so the pill says "Mark done" and the proof it asks
 * for is its spoken hint and the first thing its sheet asks; with one round
 * or none there is room for the whole verb.
 */
export function markDoneBarLabel(
  proofKind: TaskRowModel["proofKind"],
  rounds: number,
): { label: string; hint: string | undefined } {
  const full = markDoneLabel(TASK_ACTION_LABELS.complete, proofKind);
  if (rounds < 2 || full === TASK_ACTION_LABELS.complete) {
    return { label: full, hint: undefined };
  }
  return { label: TASK_ACTION_LABELS.complete, hint: `${full}.` };
}

/**
 * The most round controls the bar holds beside its pill: at 320pt, a fourth
 * leaves the pill no room for its verb.
 */
const BAR_ROUNDS_MAX = 3;

/**
 * Confirm's words in the bar (#5513): the payout named on it, as web's review
 * says it (`taskConfirmLabel`, "Confirm · +10 pts"), beside up to two round
 * controls: shorter than Mark done's longest, it still fits a 320pt phone
 * there. Beside three, `markDoneBarLabel`'s crowded-bar rule: the pill says
 * "Confirm" and the payout is its spoken hint.
 */
export function confirmBarLabel(
  pointReward: number | null,
  rounds: number,
): { label: string; hint: string | undefined } {
  const full = taskConfirmLabel(pointReward);
  if (rounds < BAR_ROUNDS_MAX || full === TASK_ACTION_LABELS.confirm) {
    return { label: full, hint: undefined };
  }
  return {
    label: TASK_ACTION_LABELS.confirm,
    hint: `Awards ${formatPointsChip(pointReward ?? 0)}.`,
  };
}

/** Where the bar's controls sit, for `taskBarLayout`. */
export interface TaskBarLayout {
  /** Send back as a round beside the pill, or as More's first row. */
  sendBackRound: boolean;
  sendBackInMore: boolean;
  /** Edit as a round, or in More, after Send back. */
  editRound: boolean;
  editInMore: boolean;
  /** Ask for more time (#6096) as a round, or in More once the bar is full. */
  askRound: boolean;
  askInMore: boolean;
  /** Whether More is drawn at all. */
  moreShown: boolean;
  /** The rounds beside the pill, More included: the pill's words read it. */
  rounds: number;
}

/**
 * Where the bar puts Send back and Edit (#5513), so the pill keeps room for
 * its words at 320pt.
 *
 * - While Confirm shows, Edit moves into More, as web's review puts Edit
 *   under its ⋯ so nothing competes with the decision (#4693). That leaves
 *   an officer's usual review two rounds, Send back and More, beside
 *   "Confirm · +10 pts".
 * - Send back is a round while the bar holds fewer than three others, else
 *   More's first row: Send back or Edit, then Delete and Delete for everyone.
 * - Ask for more time (#6096), the assignee's, is a round only on a bar with
 *   no other round, so Mark done keeps its whole verb ("Mark done with a
 *   photo"); beside More or any other round it is a row in More, after the
 *   status moves.
 */
export function taskBarLayout({
  controls,
  removePeople,
  otherMoreRows,
}: {
  controls: Pick<TaskScreenControls, "confirm" | "sendBack" | "edit"> &
    Partial<Pick<TaskScreenControls, "askForMoreTime">>;
  /** Remove people's round is drawn (a group's copy, its copies read). */
  removePeople: boolean;
  /** More's other rows: Start, Mark not done, Give it back, the deletes. */
  otherMoreRows: number;
}): TaskBarLayout {
  const editInMore = controls.edit && controls.confirm;
  const editRound = controls.edit && !controls.confirm;
  const moreRows = otherMoreRows + (editInMore ? 1 : 0);
  const others = [editRound, removePeople, moreRows > 0].filter(Boolean).length;
  const sendBackRound = controls.sendBack && others < BAR_ROUNDS_MAX;
  const sendBackInMore = controls.sendBack && !sendBackRound;
  const moreBefore = moreRows > 0 || sendBackInMore;
  const used = [editRound, removePeople, sendBackRound, moreBefore].filter(
    Boolean,
  ).length;
  const ask = controls.askForMoreTime === true;
  const askRound = ask && used === 0;
  const askInMore = ask && !askRound;
  const moreShown = moreBefore || askInMore;
  return {
    sendBackRound,
    sendBackInMore,
    editRound,
    editInMore,
    askRound,
    askInMore,
    moreShown,
    rounds: [
      sendBackRound,
      editRound,
      removePeople,
      askRound,
      moreShown,
    ].filter(Boolean).length,
  };
}

/**
 * A task as the new app's Edit compares against (`TaskFormStored` in
 * `@repo/chat-core/task-form`, #7008): its stored day and time, and the
 * series' rule only on a copy of a series that still makes copies.
 */
export function taskFormStoredOfRow(row: TaskRowModel): {
  title: string;
  description: string | null;
  assignee_id: string | null;
  due_date: string | null;
  due_at: string | null;
  point_reward: number | null;
  proof_kind: TaskProofKind;
  recurrence_rule: string | null;
  followed_by: string | null;
  fixed_deadline: boolean;
} {
  return {
    followed_by: row.followedBy,
    fixed_deadline: row.fixedDeadline,
    title: row.title,
    description: row.description,
    assignee_id: row.assigneeId,
    due_date: row.dueDay,
    due_at: row.dueAt,
    point_reward: row.pointReward,
    proof_kind: row.proofKind,
    recurrence_rule: taskSeriesLive(row.series)
      ? (row.series?.recurrence_rule ?? null)
      : null,
  };
}

/**
 * What New task opens on for a task's Duplicate (#7897), after today's
 * phone Duplicate (`taskDuplicateOf`, #5492): its words, points, proof,
 * steps, fixed deadline and who, as a new task. Who is the same person, or
 * for a group's copy every person its copies went to: the new form gives
 * to people, so a chapter-, role- or tier-wide task comes back as the
 * people it reached, where today's kept the audience. Its From only when
 * `follows` says the viewer is in it, since `POST /v1/tasks` refuses a
 * From its creator isn't in. Not its photos, its repeat, nor anything that
 * happened to it. Its day stays while it is still ahead, and a time that
 * has gone goes, so the form opens ready to give.
 */
export function taskDuplicateSeed(
  row: TaskRowModel,
  /** A group copy's people, in order (the task page's People). */
  groupPeople: readonly string[],
  now: Date,
  /** Whether the viewer is in a tier, role or group (their From choices). */
  follows: (entry: string) => boolean = () => false,
): TaskFormSeed {
  const stored = taskFormStoredOfRow(row);
  const day = row.dueDay;
  const ahead = !!day && day >= localIsoDate(now);
  const time = ahead && row.dueAt ? row.dueAt : null;
  const assigneeIds =
    row.groupId && groupPeople.length > 0
      ? [...new Set(groupPeople)]
      : row.assigneeId
        ? [row.assigneeId]
        : [];
  const keepsTime = !!time && new Date(time).getTime() > now.getTime();
  return {
    title: row.title,
    description: row.description,
    assigneeIds,
    due: ahead ? day : null,
    dueAt: keepsTime ? time : null,
    pointReward: row.pointReward,
    proofKind: row.proofKind,
    steps: row.subtasks.map((subtask) => subtask.title),
    followedBy:
      stored.followed_by && follows(stored.followed_by)
        ? stored.followed_by
        : null,
    fixedDeadline: ahead && row.fixedDeadline,
  };
}
