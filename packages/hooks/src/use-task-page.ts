"use client";

import { useCallback, useMemo } from "react";
import { statusOf } from "@repo/api-sdk";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import {
  formatActedLabel,
  formatDueLabel,
  formatDueOn,
  formatPoints,
  formatRelativeDayTime,
} from "@repo/formatting";
import {
  can,
  linkHost,
  memberLabel,
  midSentence,
  nudgedRecently,
  proofLinkOpens,
  remindedTimesLabel,
  TASK_EXTENSION_COPY,
  TASK_SUBTASKS_MAX,
  TOAST_UNDO_WORD,
  taskFirstDue,
  taskMarkDoneCheck,
  taskSeriesLine,
  type TaskMarkDoneDraft,
  type TaskProofKind,
  type TaskSeriesLine,
  DEFAULT_POINT_WORDS,
  type PointWords,
  type StatusSymbolName,
} from "@repo/validation";
import { extensionDueWords } from "./activity-rows";
import { EVENT_MENU_WORDS } from "./event-menu";
import { useMemberDisplayNames } from "./use-members";
import { useMeeting } from "./use-meetings";
import { useNow } from "./use-now";
import {
  nextTapSequence,
  TASK_ACTION_LABELS,
  taskStatusLabel,
  taskStatusTone,
} from "./task-card";
import type { LiveTaskPhoto, TaskStatusTone } from "./task-card";
import {
  copyRemovable,
  groupCopies,
  rowGroupLabel,
  rowIsOverdue,
  rowIsSentBack,
  rowStatus,
  sortCopies,
  taskHistory,
  taskScreenControls,
  toTaskRow,
  type TaskHistoryLine,
  type TaskRowModel,
  type TaskRowSubtask,
  type TaskScreenControls,
} from "./task-page";
import { extensionLines, type ExtensionLine } from "./task-more-time";
import { taskHandedInLine } from "./task-review";
import { taskKeys, useTask, useTasks, useUpdateTaskStatus } from "./use-tasks";
import { plainLabels, type PaperLabel } from "./paper-label";
import { useOverHeldRow, type HeldRowFailure } from "./held-row";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { usePointWords } from "./use-point-words";

/**
 * A task's page in the new look (cutover 3A8, #7007; boards R3Task,
 * R3Phones, R15Calendar's "off a task"): one page per task with every
 * action on it, on web (`apps/web/frapp/tasks/`) and the phone
 * (`apps/mobile/frapp/tasks/`). Both apps draw what {@link useTaskPage}
 * answers, in the same order and the same words ({@link TASK_PAGE_WORDS}).
 *
 * Who may do what is `taskScreenControls` (`./task-page`), the rules the
 * phone's task screen has kept since #5492, which follow the API's guards.
 * A group task's people are its copies, read off the officer's
 * `GET /v1/tasks` (the whole chapter's tasks for a `tasks:manage` holder,
 * `groupCopies`); a member's read holds only their own, so a member sees
 * no People list. No new endpoint.
 */

export const TASK_PAGE_WORDS = {
  back: "Calendar",
  title: "Task",
  edit: "Edit",
  /** The side panel's expand (#8003): the task on its own page. */
  fullPage: "Full page",
  loading: "Loading the task",
  cantLoad: "Couldn't load this task",
  gone: "This task isn't available. It may have been deleted, or it isn't for you.",
  noDue: "No due date",
  from: (meeting: string) => `From ${meeting}`,
  givenByYou: "Given by you",
  givenBy: (name: string) => `Given by ${name}`,
  /** Whose it is too, for an officer: "Given by you to Sam Lee". */
  givenTo: (givenBy: string, name: string) => `${givenBy} to ${name}`,
  needs: {
    photo: "A photo is needed",
    link: "A link is needed",
  } satisfies Partial<Record<TaskProofKind, string>>,
  sentBackToYou: "Sent back to you",
  proof: "Proof",
  linkLabel: "Link",
  linkPlaceholder: "Paste the link",
  addPhotos: "Add photos",
  removePhoto: "Remove photo",
  /**
   * A handed-in photo, which opens it full size (#6770), and its name in the
   * viewer: "Proof photo", "Proof photo 2 of 3".
   */
  proofPhoto: (place: number, total: number) =>
    total === 1 ? "Proof photo" : `Proof photo ${place} of ${total}`,
  /** Web's Download, when neither the file nor a tab of the photo could open. */
  downloadFailed: "Couldn't download this photo.",
  replyLabel: "Reply to the officer",
  replyPlaceholder: "What you changed",
  people: "People",
  alsoOnThisTask: "Also on this task",
  peopleCount: (people: number, done: number, waiting: number) =>
    [
      people === 1 ? "1 person" : `${people} people`,
      done > 0 ? `${done} done` : null,
      waiting > 0 ? `${waiting} waiting on you` : null,
    ]
      .filter((part): part is string => !!part)
      .join(" · "),
  you: "You",
  history: "History",
  /** A task's steps (#4003, #7914): the New task form's own words. */
  addStep: TASK_FORM_LABELS.addStep,
  stepPlaceholder: TASK_FORM_LABELS.stepPlaceholder,
  removeStep: TASK_FORM_LABELS.removeStep,
  /** The hover word on a step's ×. */
  removeStepWord: "Remove step",
  stepFailed: "Couldn't save that step.",
  stepRemoved: "Step removed",
  undo: TOAST_UNDO_WORD,
  /** Said once an officer marks someone's task done for them. */
  markedDoneForThem: "Marked done for them",
  markDone: TASK_ACTION_LABELS.complete,
  /** An officer's Mark done on someone else's task, in the page's ⋯. */
  markDoneForThem: "Mark done for them",
  start: TASK_ACTION_LABELS.start,
  reopen: TASK_ACTION_LABELS.reopen,
  confirm: TASK_ACTION_LABELS.confirm,
  sendBack: TASK_ACTION_LABELS.reject,
  moreTime: "More time",
  approve: TASK_EXTENSION_COPY.approve,
  decline: TASK_EXTENSION_COPY.decline,
  giveBack: "Give it back",
  takeOff: "Take off this task",
  takeOffTitle: (name: string) => `Take ${name} off this task?`,
  takeOffBody: "The task stays with everyone else.",
  delete: "Delete task",
  deleteTitle: "Delete this task?",
  deleteBody: "This can't be undone.",
  /** On one person's part of a task given to many. */
  deleteOneBody: "Only this person's part goes. This can't be undone.",
  deleteForEveryone: "Delete for everyone",
  deleteForEveryoneTitle: "Delete this task for everyone?",
  deleteForEveryoneBody: "This deletes it for everyone. This can't be undone.",
  cancel: "Cancel",
  sendBackTitle: "Send it back",
  sendBackLabel: "What needs to change?",
  sendBackPlaceholder: "The photo shows the wrong room",
  sendBackUnmet: "Reason needed",
  declineTitle: TASK_EXTENSION_COPY.declineTitle,
  declineLabel: TASK_EXTENSION_COPY.declineReasonLabel,
  declinePlaceholder: TASK_EXTENSION_COPY.declineReasonPlaceholder,
  declineUnmet: "Reason needed",
  askTitle: TASK_EXTENSION_COPY.title,
  askNewDue: TASK_EXTENSION_COPY.newDue,
  askTime: "Time",
  askReasonLabel: TASK_EXTENSION_COPY.reasonLabel,
  /** Ask's hover word while the reason is blank. */
  askReasonUnmet: "Reason needed",
  askReasonPlaceholder: TASK_EXTENSION_COPY.reasonPlaceholder,
  send: TASK_EXTENSION_COPY.send,
  failed: "Couldn't save that.",
  takenOff: (name: string) => `${name} is off this task`,
  deleted: "Task deleted",
  givenBack: "Given back",
  /** The ⋯'s rows (#7897), in the event's ⋯ words (`EVENT_MENU_WORDS`). */
  duplicate: EVENT_MENU_WORDS.duplicate,
  copyLink: EVENT_MENU_WORDS.copyLink,
  linkCopied: EVENT_MENU_WORDS.linkCopied,
  copyFailed: EVENT_MENU_WORDS.copyFailed,
  /** What it is, in a word each on its card. */
  labels: {
    repeats: (pattern: string) => `Repeats ${midSentence(pattern)}`,
    photo: "Photo needed",
    link: "Link needed",
    fixedDeadline: "Fixed deadline",
  },
  /** A person's state on People (#7897), as their symbol's word. */
  personStatus: {
    confirmed: "Confirmed",
    markedDone: "Marked it done",
    sentBack: "Sent back",
    overdue: "Overdue",
    askedForTime: "Asked for more time",
  },
} as const;

/** One person on a task (R3Task's People): a copy, with what it waits on. */
export interface TaskPagePerson {
  /** The copy's own task id: an action on this person acts on it. */
  taskId: string;
  userId: string;
  name: string;
  /**
   * Where their part stands, as a status symbol and its word (#7897), or
   * `null` for a part not yet done (To do, In progress), which `line` says.
   */
  mark: { status: StatusSymbolName; word: string } | null;
  /**
   * The quiet line: when and why ("Today at 12:05 AM · “…”") under a mark,
   * or where the part stands ("To do") when it has none.
   */
  line: string;
  tone: TaskStatusTone;
  /** The viewer's own copy. */
  isViewer: boolean;
  /** Waits on the viewer's Confirm or Send back. */
  review: boolean;
  /** A request for more time the viewer can approve or decline. */
  extensionId: string | null;
  /** The viewer may take this person off the task (a group's copy). */
  removable: boolean;
  /**
   * The viewer may nudge this person about their part (#8003): the giver's or
   * an officer's, on someone else's open part.
   */
  nudge: boolean;
  /** Their part was nudged in the last day, so Nudge waits. */
  nudgeWaits: boolean;
  /** The first proof photo, drawn small beside a review. */
  photo: LiveTaskPhoto | null;
}

/** What was handed in: the line, and the proof that came with it. */
export interface TaskPageHandedIn {
  line: string;
  photos: LiveTaskPhoto[];
  /**
   * The proof link: its domain and the address to open, or, for a link
   * stored before the API checked them (#5882) that won't open, its own
   * text with `opens: null`, said as not a working link
   * (`spec/behavior/tasks.md` § Photos).
   */
  link: { text: string; opens: string | null } | null;
  note: string | null;
}

/** A stored proof link as the page draws it (`proofLinkOpens`). */
export function proofLinkShown(link: string | null): TaskPageHandedIn["link"] {
  const trimmed = link?.trim();
  if (!trimmed) return null;
  return proofLinkOpens(trimmed)
    ? { text: linkHost(trimmed), opens: trimmed }
    : { text: trimmed, opens: null };
}

export type TaskPage =
  | { status: "loading" }
  | { status: "gone" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | {
      status: "ready";
      /** The task's own read failed and the list's row is still up: said as an error toast. */
      unread: HeldRowFailure | null;
      task: TaskRowModel;
      viewerId: string | null;
      canManage: boolean;
      /** The viewer's own copy: they mark it done. */
      mine: boolean;
      /** "Due Sunday, December 6", or "No due date". */
      due: string;
      /** Past its due day, and not done. */
      late: boolean;
      /** The due reads in red: late, or a fixed deadline of theirs. */
      dueUrgent: boolean;
      /** "From Cabinet Meeting · Given by you · Reminded 2 times". */
      meta: string | null;
      /** Repeats, proof needed, points, fixed deadline, in a word each. */
      labels: PaperLabel[];
      /** Where it stands, for one person's task read by its assignee. */
      statusLabel: string;
      statusTone: TaskStatusTone;
      /** The officer's reason, on the assignee's sent-back task. */
      sentBack: { reason: string | null; meta: string | null } | null;
      /** What was handed in, once it is marked done. */
      handedIn: TaskPageHandedIn | null;
      /** What more time is doing: answered, waiting, can't ask. */
      moreTimeLines: ExtensionLine[];
      controls: TaskScreenControls;
      /**
       * The task's request for more time the viewer may decide, on a task
       * that isn't theirs.
       */
      extensionToDecide: { id: string; line: string } | null;
      /**
       * The group's copies are still being read (an officer's view of a
       * group task): `people` stands for nobody yet, not for nobody.
       */
      peopleReading: boolean;
      /** Everyone the task went to, for an officer; `null` for a member. */
      people: {
        rows: TaskPagePerson[];
        count: string;
      } | null;
      history: TaskHistoryLine[];
      /** The task's steps, or `null` when it has none and none can be added. */
      steps: TaskPageSteps | null;
    };

type Ready = Extract<TaskPage, { status: "ready" }>;

/** What a person's row says: what waits, else where their copy stands. */
export function personLine(copy: TaskRowModel, now: Date): string {
  const extension = copy.extension;
  if (extension?.status === "pending") {
    const asked = `Asked for until ${extensionDueWords(extension, now)}`;
    return extension.reason ? `${asked} · “${extension.reason}”` : asked;
  }
  if (copy.isDone && copy.completedAt && !copy.pointsAwarded) {
    return (
      formatActedLabel("Marked it done", copy.completedAt, now) ??
      taskStatusLabel(rowStatus(copy, now))
    );
  }
  if (rowIsSentBack(copy) && copy.sentBackAt) {
    const sent = formatActedLabel("Sent back", copy.sentBackAt, now);
    if (sent) {
      return copy.sentBackReason ? `${sent} · “${copy.sentBackReason}”` : sent;
    }
  }
  return taskStatusLabel(rowStatus(copy, now));
}

/** "Today at 12:05 AM", or `null` for no time. */
function whenWords(value: string | null, now: Date): string | null {
  const when = formatRelativeDayTime(value, now);
  if (!when) return null;
  const [day = when, clock] = when.split(" · ");
  return clock ? `${day} at ${clock}` : day;
}

/** Joins the parts that are there with " · ". */
function joined(parts: readonly (string | null | undefined)[]): string | null {
  const line = parts.filter((part): part is string => !!part).join(" · ");
  return line || null;
}

/**
 * A person's part on People (#7897): where it stands as a status symbol and
 * its word, with when and why as the quiet line; a part not yet done (To do,
 * In progress) has no symbol, and the line says where it stands.
 */
export function taskPersonMark(
  copy: TaskRowModel,
  now: Date,
): Pick<TaskPagePerson, "mark" | "line"> {
  const words = TASK_PAGE_WORDS.personStatus;
  const extension = copy.extension;
  if (extension?.status === "pending") {
    const until = `Until ${extensionDueWords(extension, now)}`;
    return {
      mark: { status: "waiting", word: words.askedForTime },
      line: joined([until, extension.reason ? `“${extension.reason}”` : null])!,
    };
  }
  const status = rowStatus(copy, now);
  if (copy.isDone && copy.pointsAwarded) {
    return {
      mark: { status: "done", word: taskStatusLabel(status) },
      line: whenWords(copy.confirmedAt ?? copy.completedAt, now) ?? "",
    };
  }
  if (copy.isDone) {
    return {
      mark: { status: "waiting", word: words.markedDone },
      line: whenWords(copy.completedAt, now) ?? "",
    };
  }
  if (rowIsSentBack(copy)) {
    return {
      mark: { status: "waiting", word: words.sentBack },
      line:
        joined([
          whenWords(copy.sentBackAt, now),
          copy.sentBackReason ? `“${copy.sentBackReason}”` : null,
        ]) ?? "",
    };
  }
  if (status.status === "OVERDUE") {
    return { mark: { status: "late", word: words.overdue }, line: "" };
  }
  return { mark: null, line: taskStatusLabel(status) };
}

/** One copy as a People row, read for this viewer. */
export function taskPagePerson(
  copy: TaskRowModel,
  {
    viewerId,
    canManage,
    nameOf,
    now,
  }: {
    viewerId: string | null;
    canManage: boolean;
    nameOf: (userId: string) => string;
    now: Date;
  },
): TaskPagePerson | null {
  if (!copy.assigneeId) return null;
  const isViewer = copy.assigneeId === viewerId;
  const controls = taskScreenControls({
    row: copy,
    viewerId,
    canManage,
    toggleRefused: false,
  });
  const extension = copy.extension;
  return {
    taskId: copy.id,
    userId: copy.assigneeId,
    name: isViewer ? TASK_PAGE_WORDS.you : nameOf(copy.assigneeId),
    ...taskPersonMark(copy, now),
    tone: taskStatusTone(rowStatus(copy, now)),
    isViewer,
    review: !isViewer && controls.confirm && controls.sendBack,
    extensionId:
      canManage && !isViewer && extension?.status === "pending"
        ? extension.id
        : null,
    removable: canManage && copy.groupId !== null && copyRemovable(copy),
    nudge: controls.nudge,
    nudgeWaits: nudgedRecently(copy.lastNudgedAt, now.getTime()),
    photo: copy.photos.find((photo) => photo.kind === "proof") ?? null,
  };
}

/**
 * Who gave it, and to whom where that is one other person: not the viewer,
 * who knows, nor the giver again.
 */
export function taskGivenBy(
  { createdBy, assigneeId, groupId }: TaskRowModel,
  viewerId: string | null,
  nameOf: (userId: string) => string,
): string | null {
  if (!createdBy) return null;
  const giver =
    createdBy === viewerId
      ? TASK_PAGE_WORDS.givenByYou
      : TASK_PAGE_WORDS.givenBy(nameOf(createdBy));
  return !groupId &&
    assigneeId &&
    assigneeId !== viewerId &&
    assigneeId !== createdBy
    ? TASK_PAGE_WORDS.givenTo(giver, nameOf(assigneeId))
    : giver;
}

/** The head's quiet line, in the board's order: where it came from. */
export function taskPageMeta(parts: {
  meeting: string | null;
  givenBy: string | null;
  /** "6 people", for a member's copy of a group task. */
  group: string | null;
  /**
   * How many times it was reminded from chat or nudged (#8020): "Reminded 2
   * times" to everyone who may see the task, nothing at 0
   * (`spec/behavior/tasks.md` § The count).
   */
  reminded?: number;
}): string | null {
  return joined([
    parts.meeting ? TASK_PAGE_WORDS.from(parts.meeting) : null,
    parts.givenBy,
    parts.group,
    remindedTimesLabel(parts.reminded),
  ]);
}

/** What the task is, in a word each on its card, in the order printed. */
export function taskPageLabels(
  parts: {
    series: TaskSeriesLine | null;
    /**
     * The copy's own due day (`YYYY-MM-DD`), which a by-date monthly rule's
     * day falls back to.
     */
    due: string | null;
    proofKind: TaskProofKind;
    points: number | null;
    fixedDeadline: boolean;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): PaperLabel[] {
  const said = TASK_PAGE_WORDS.labels;
  const first = (parts.due ? taskFirstDue(parts.due) : null) ?? new Date();
  const pattern = taskSeriesLine(parts.series, first);
  return plainLabels([
    pattern && said.repeats(pattern),
    (parts.proofKind === "photo" || parts.proofKind === "link") &&
      said[parts.proofKind],
    parts.points && parts.points > 0 && formatPoints(parts.points, words),
    parts.fixedDeadline && parts.due && said.fixedDeadline,
  ]);
}

/**
 * Why Mark done stays greyed (R3Phones: "Mark done stays greyed out until
 * the link is added"), or `null` once it can go. The proof rule is the
 * server's own (`taskMarkDoneCheck`, which `PATCH /status` enforces).
 */
export function markDoneProblem(
  task: Pick<TaskRowModel, "proofKind"> & { sentBack: boolean },
  draft: TaskMarkDoneDraft,
): string | null {
  const check = taskMarkDoneCheck(
    { proofKind: task.proofKind, sentBack: task.sentBack },
    draft,
  );
  return check.ok ? null : check.word;
}

/**
 * A task's steps on its page (#7914), as today's task screen has them
 * (`spec/behavior/tasks.md`, "A task can carry subtasks"): the assignee, or
 * a `tasks:manage` holder, ticks each; only the holder adds and removes.
 * Once confirmed (its points paid) the steps are a record and nothing moves,
 * as the API refuses then.
 */
export interface TaskPageSteps {
  rows: TaskRowSubtask[];
  canTick: boolean;
  canEdit: boolean;
  /** At `TASK_SUBTASKS_MAX`: no Add a step field. */
  full: boolean;
}

export function taskPageSteps(
  task: Pick<TaskRowModel, "subtasks" | "pointsAwarded">,
  { mine, canManage }: { mine: boolean; canManage: boolean },
): TaskPageSteps | null {
  const open = !task.pointsAwarded;
  const canEdit = canManage && open;
  // A task with no steps shows the section only to whoever may add the
  // first: Edit sets steps on a new task alone, so this row is the way in.
  if (task.subtasks.length === 0 && !canEdit) return null;
  return {
    rows: task.subtasks,
    canTick: open && (mine || canManage),
    canEdit,
    full: task.subtasks.length >= TASK_SUBTASKS_MAX,
  };
}

export function useTaskPage(
  taskId: string,
  options?: {
    /** Start from the task list's row for it (`useTask`): the task's own page. */
    fromList?: boolean;
  },
): TaskPage {
  const words = usePointWords();
  const now = new Date(useNow());
  const read = useTask(taskId, options);
  const { data: row, failed: unread } = useOverHeldRow(read, {
    listKey: taskKeys.lists,
    id: taskId,
    fromList: options?.fromList,
  });
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("tasks:manage", permissions);
  const { nameFor } = useMemberDisplayNames();
  const task = useMemo(
    () =>
      row && typeof row === "object"
        ? toTaskRow(row as Record<string, unknown>)
        : null,
    [row],
  );
  // The chapter's tasks, for an officer's People: the copies of a group
  // task, or the one person a task went to.
  const all = useTasks({ enabled: canManage && !!task?.groupId });
  const meeting = useMeeting(task?.meetingId ?? null);

  if (!task) {
    // Deleted (404), not the viewer's to read (403), or no task id at all
    // (400): nothing a retry would change.
    const status = statusOf(read.error);
    if (status === 404 || status === 403 || status === 400) {
      return { status: "gone" };
    }
    if (read.isError) {
      return {
        status: "error",
        error: read.error,
        retrying: read.isFetching,
        retry: () => void read.refetch(),
      };
    }
    return { status: "loading" };
  }

  const nameOf = (userId: string) =>
    memberLabel(nameFor(userId) ?? null, userId);
  const inLine = (userId: string) =>
    userId === viewerId ? TASK_PAGE_WORDS.you.toLowerCase() : nameOf(userId);
  const mine = viewerId !== null && task.assigneeId === viewerId;
  const controls = taskScreenControls({
    row: task,
    viewerId,
    canManage,
    toggleRefused: false,
  });

  const copies = task.groupId
    ? sortCopies(groupCopies(all.data, task.groupId), nameOf, now)
    : [task];
  const showPeople = canManage && (task.groupId !== null || !mine);
  const rows = showPeople
    ? copies
        .map((copy) =>
          taskPagePerson(copy, { viewerId, canManage, nameOf, now }),
        )
        .filter((row): row is TaskPagePerson => row !== null)
    : [];

  const givenBy = taskGivenBy(task, viewerId, nameOf);
  const status = rowStatus(task, now);
  const sentBack = mine && rowIsSentBack(task);
  const handedLine = task.isDone
    ? taskHandedInLine(
        {
          stored_status: task.storedStatus,
          status: task.displayStatus,
          completed_at: task.completedAt,
          completed_by: task.completedBy,
          assignee_id: task.assigneeId,
          sent_back_at: task.sentBackAt,
        },
        inLine,
        now,
      )
    : null;
  const extension = task.extension;
  const extensionToDecide =
    canManage && !mine && extension?.status === "pending"
      ? {
          id: extension.id,
          line: personLine(task, now),
        }
      : null;

  const late = !task.isDone && rowIsOverdue(task, now);
  const overdue = late ? formatDueLabel(task.dueAt ?? task.dueDay, now) : null;
  const ready: Ready = {
    status: "ready",
    unread,
    task,
    viewerId,
    canManage,
    mine,
    due: formatDueOn(task.dueAt ?? task.dueDay, now) ?? TASK_PAGE_WORDS.noDue,
    late,
    dueUrgent:
      late || (!task.isDone && mine && task.fixedDeadline && !!task.dueDay),
    meta: taskPageMeta({
      meeting: meeting.data?.event_name ?? null,
      givenBy,
      group: canManage ? null : rowGroupLabel(task),
      reminded: task.reminderCount,
    }),
    labels: [
      // Said in a word, so the peach and the rust never say it alone.
      ...(overdue ? [{ word: overdue, ink: "bad" as const }] : []),
      ...taskPageLabels(
        {
          series: task.series,
          due: task.dueDay,
          proofKind: task.proofKind,
          points: task.pointReward,
          fixedDeadline: task.fixedDeadline,
        },
        words,
      ),
    ],
    statusLabel: taskStatusLabel(status),
    statusTone: taskStatusTone(status),
    sentBack: sentBack
      ? {
          reason: task.sentBackReason,
          meta: task.sentBackAt
            ? formatActedLabel("Sent back", task.sentBackAt, now)
            : null,
        }
      : null,
    handedIn: handedLine
      ? {
          line: handedLine,
          photos: task.photos.filter((photo) => photo.kind === "proof"),
          link: proofLinkShown(task.proofLink),
          note: task.completionNote,
        }
      : null,
    moreTimeLines: extensionLines(task, { viewerId, canManage, now }),
    controls,
    extensionToDecide,
    peopleReading:
      canManage && !!task.groupId && all.data === undefined && !all.isError,
    people:
      rows.length > 0
        ? {
            rows,
            count: TASK_PAGE_WORDS.peopleCount(
              rows.length,
              copies.filter((copy) => copy.isDone).length,
              rows.filter((row) => row.review || row.extensionId).length,
            ),
          }
        : null,
    history: taskHistory(task, inLine, now),
    steps: taskPageSteps(task, { mine, canManage }),
  };
  return ready;
}

/** The proof a Mark done carries, already checked and uploaded. */
export interface TaskDoneProof {
  photoPaths: string[];
  link?: string;
  note?: string;
}

/**
 * Mark done as the page sends it: the server takes `TODO → IN_PROGRESS →
 * COMPLETED` one rung at a time (`nextTapSequence`), and the proof rides
 * with the last. Start and Mark not done are one write each.
 */
export function useTaskStatusMoves() {
  const update = useUpdateTaskStatus();
  const { mutateAsync } = update;
  const markDone = useCallback(
    async (task: TaskRowModel, proof: TaskDoneProof) => {
      for (const status of nextTapSequence(
        task.storedStatus,
        task.displayStatus,
      )) {
        await mutateAsync({
          id: task.id,
          body:
            status === "COMPLETED"
              ? {
                  status,
                  ...(proof.photoPaths.length > 0
                    ? { proof_photo_paths: proof.photoPaths }
                    : {}),
                  ...(proof.link ? { proof_link: proof.link } : {}),
                  ...(proof.note ? { completion_note: proof.note } : {}),
                }
              : { status },
        });
      }
    },
    [mutateAsync],
  );
  const toInProgress = useCallback(
    (task: TaskRowModel) =>
      mutateAsync({ id: task.id, body: { status: "IN_PROGRESS" } }),
    [mutateAsync],
  );
  return {
    markDone,
    start: toInProgress,
    reopen: toInProgress,
    pending: update.isPending,
  };
}
