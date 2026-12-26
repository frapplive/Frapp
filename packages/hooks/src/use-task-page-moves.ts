"use client";

import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import {
  memberLabel,
  TASK_NUDGE_WORDS,
  taskMarkDoneCheck,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { taskTickBox, type PaperBox } from "./paper-box";
import type { Notice } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import { useNudgeTask } from "./use-task-nudges";
import {
  taskPersonMenuKeys,
  type TaskPersonMenuKey,
  type TaskRowModel,
} from "./task-page";
import { useApproveTaskExtension } from "./use-task-extensions";
import {
  markDoneProblem,
  TASK_PAGE_WORDS,
  useTaskStatusMoves,
  type TaskPage,
  type TaskPagePerson,
  type TaskPageSteps,
} from "./use-task-page";
import {
  useAddSubtask,
  useConfirmTask,
  useRemoveFromTaskGroup,
  useRemoveStepWithUndo,
  useSetSubtaskDone,
} from "./use-tasks";

/**
 * What a task's page does, for web's `tasks/task-page.tsx` and the phone's
 * `tasks/task-screen.tsx`. What it says, and for whom, is `useTaskPage`;
 * here are the writes behind its parts. Each app passes how it says a
 * failure, and draws.
 */

type Failed = (error: unknown) => void;

/** What the page has open over it. */
export type TaskPageOpen =
  | { kind: "sendBack"; taskId: string; name: string }
  | { kind: "decline"; taskId: string; requestId: string; name: string }
  | { kind: "takeOff"; taskId: string; userId: string; name: string }
  | { kind: "askMore" }
  | null;

/**
 * A press of Nudge, on a row's menu, the task's page or its bar: sent once,
 * said in a toast ("Nudged {name}"), and "Already nudged today" when
 * someone else got there first. `notify` is the app's `toast`.
 */
export function useTaskNudge(notify: (notice: Notice) => void): {
  nudge: (task: Pick<TaskRowModel, "id" | "assigneeId">) => void;
  pending: boolean;
} {
  const send = useNudgeTask();
  const { nameFor } = useMemberDisplayNames();
  return {
    pending: send.isPending,
    nudge: ({ id, assigneeId }) =>
      send.mutate(id, {
        onSuccess: () =>
          notify({
            line: assigneeId
              ? TASK_NUDGE_WORDS.sent(
                  memberLabel(nameFor(assigneeId) ?? null, assigneeId),
                )
              : TASK_NUDGE_WORDS.nudged,
          }),
        onError: (error) =>
          notify(
            codeOf(error) === "task.already_nudged"
              ? { line: TASK_NUDGE_WORDS.already }
              : {
                  failed: true,
                  line: failureLine(error, TASK_NUDGE_WORDS.failed),
                },
          ),
      }),
  };
}

/**
 * The task's steps (#7914): ticking, adding and removing one, each refused
 * while a paid write is on `hold`.
 */
export function useTaskStepMoves(
  taskId: string,
  steps: TaskPageSteps,
  {
    hold,
    failed,
    notify,
  }: {
    hold: string | null;
    failed: Failed;
    notify: (notice: Notice) => void;
  },
) {
  const tick = useSetSubtaskDone();
  const add = useAddSubtask();
  const remove = useRemoveStepWithUndo();
  const canEdit = steps.canEdit && hold === null;
  return {
    canTick: steps.canTick && hold === null,
    canEdit,
    /** The last row, which adds one: not once the steps are full. */
    canAdd: canEdit && !steps.full,
    placeholder:
      steps.rows.length > 0
        ? TASK_PAGE_WORDS.stepPlaceholder
        : TASK_PAGE_WORDS.addStep,
    tick: (subtaskId: string, done: boolean) =>
      tick.mutate({ taskId, subtaskId, done }, { onError: failed }),
    /** Whether the typed words made a step, so the field clears. */
    add: (typed: string): boolean => {
      const title = typed.trim();
      if (!title) return false;
      add.mutate({ taskId, title }, { onError: failed });
      return true;
    },
    remove: (step: TaskPageSteps["rows"][number]) =>
      remove.remove(taskId, step, {
        failed,
        removed: (undo) =>
          notify({
            line: TASK_PAGE_WORDS.stepRemoved,
            action: { label: TASK_PAGE_WORDS.undo, onAction: undo },
          }),
      }),
  };
}

/** What the assignee has put together for Mark done, before it sends. */
export interface TaskProofDraft<Photo> {
  link: string;
  note: string;
  photos: Photo[];
}

export const EMPTY_TASK_PROOF: TaskProofDraft<never> = {
  link: "",
  note: "",
  photos: [],
};

/**
 * Mark done with its proof: `unmet` greys it until the proof the task
 * asks for is there, then its photos go up and the task is marked. `upload`
 * is the app's own; it answers `null` when it has already said why the
 * photos didn't go.
 *
 * Mark not done comes from here too, because it must share `moving` with
 * Mark done: the task reads as done the moment Mark done is pressed, so a
 * second tap would otherwise undo it and drop the proof just handed in.
 */
export function useMarkDoneWithProof<Photo>(
  /** `null` while the task is being read: nothing to mark yet. */
  page: Extract<TaskPage, { status: "ready" }> | null,
  draft: TaskProofDraft<Photo>,
  {
    upload,
    onDone,
    failed,
    hold,
    say,
  }: {
    upload: (photos: Photo[]) => Promise<string[] | null>;
    onDone: () => void;
    failed: Failed;
    /** Why the chapter can't change anything now, else `null`. */
    hold: string | null;
    /** Says why the note's box can't be ticked yet. */
    say: (line: string) => void;
  },
) {
  const task = page?.task ?? null;
  const moves = useTaskStatusMoves();
  const [sending, setSending] = useState(false);
  const asks = {
    proofKind: task?.proofKind ?? "none",
    sentBack: page !== null && page.sentBack !== null,
  };
  const proof = {
    link: draft.link,
    note: draft.note,
    photoCount: draft.photos.length,
  };
  /** Why Mark done waits, else `null`. */
  const unmet = hold ?? markDoneProblem(asks, proof);
  const reopen = async () => {
    try {
      if (task) await moves.reopen(task);
    } catch (error) {
      failed(error);
    }
  };
  const markDone = async () => {
    const check = taskMarkDoneCheck(asks, proof);
    if (!task || !check.ok || sending) return;
    setSending(true);
    try {
      const photoPaths =
        draft.photos.length > 0 ? await upload(draft.photos) : [];
      if (photoPaths === null) return;
      await moves.markDone(task, {
        photoPaths,
        link: check.proof.proofLink,
        note: check.proof.completionNote,
      });
      onDone();
    } catch (error) {
      failed(error);
    } finally {
      setSending(false);
    }
  };
  /** The same two moves as the box on the note, for whoever's task it is. */
  const tick = ((): PaperBox | null => {
    if (!page) return null;
    const { task: own, mine, controls } = page;
    const done = mine && controls.reopen;
    if (!done && !controls.markDoneHere) return null;
    const waits = done ? hold : unmet;
    return taskTickBox(own.title, {
      done,
      track: done ? "task-page: untick" : "task-page: tick",
      onPress: () => {
        if (waits !== null) say(waits);
        else if (!sending && !moves.pending)
          void (done ? reopen() : markDone());
      },
    });
  })();
  return {
    sending,
    unmet,
    /** Mark done or Mark not done is on its way. */
    moving: moves.pending,
    reopen,
    markDone,
    tick,
  };
}

/**
 * How the box on a task's note stands: open while it is yours to do, ticked
 * once it is done, and none on one somebody else still has to do.
 */
export const taskNoteBox = ({
  task,
  controls,
}: Extract<TaskPage, { status: "ready" }>): "open" | "done" | null =>
  task.isDone ? "done" : controls.markDoneHere ? "open" : null;

/**
 * The main answer on a People row: Confirm on what was marked done, Approve
 * on a request for more time. One at a time, so `acting` names the button
 * that is on its way (`confirm:<task id>`, `approve:<task id>`).
 */
export function useTaskPeopleAnswers(failed: Failed) {
  const confirm = useConfirmTask();
  const approve = useApproveTaskExtension();
  const [acting, setActing] = useState<string | null>(null);
  const settle = { onError: failed, onSettled: () => setActing(null) };
  return {
    acting,
    confirm: (person: TaskPagePerson) => {
      if (acting !== null) return;
      setActing(`confirm:${person.taskId}`);
      confirm.mutate(person.taskId, settle);
    },
    approve: (person: TaskPagePerson) => {
      const requestId = person.extensionId;
      if (acting !== null || requestId === null) return;
      setActing(`approve:${person.taskId}`);
      approve.mutate({ taskId: person.taskId, requestId }, settle);
    },
  };
}

/** What a row of a person's menu opens over the page. */
function personOpen(
  key: Exclude<TaskPersonMenuKey, "nudge">,
  { taskId, userId, name, extensionId }: TaskPagePerson,
): TaskPageOpen {
  switch (key) {
    case "sendBack":
      return { kind: "sendBack", taskId, name };
    case "decline":
      return { kind: "decline", taskId, requestId: extensionId!, name };
    case "takeOff":
      return { kind: "takeOff", taskId, userId, name };
  }
}

const PERSON_MENU_LABELS = {
  sendBack: TASK_PAGE_WORDS.sendBack,
  decline: TASK_PAGE_WORDS.decline,
  takeOff: TASK_PAGE_WORDS.takeOff,
} as const;

/** A row of a person's menu, with the app's own symbol for its icon. */
export interface TaskPersonMenuEntry<Icon> {
  label: string;
  icon: Icon;
  danger?: boolean;
  disabled: boolean;
  onSelect: () => void;
}

/**
 * A person row's ⋯ (#7897): the rare answers (`taskPersonMenuKeys`), Send
 * back beside a Confirm, Decline beside an Approve, then after a line Take
 * off this task, in red. The main answer is the row's own button. Nudge and
 * Send back are paid writes, held with the rest.
 */
export function taskPersonMenuEntries<Icon>(
  person: TaskPagePerson,
  {
    icons,
    hold,
    disabled = false,
    onOpen,
    onNudge,
  }: {
    icons: Record<TaskPersonMenuKey, Icon>;
    hold: string | null;
    /** Every row waits: another answer is on its way. */
    disabled?: boolean;
    onOpen: (open: TaskPageOpen) => void;
    onNudge: (task: Pick<TaskRowModel, "id" | "assigneeId">) => void;
  },
): (TaskPersonMenuEntry<Icon> | "separator")[] {
  const entries: (TaskPersonMenuEntry<Icon> | "separator")[] = [];
  for (const key of taskPersonMenuKeys(person)) {
    if (key === "nudge") {
      entries.push({
        label: person.nudgeWaits
          ? TASK_NUDGE_WORDS.nudged
          : TASK_NUDGE_WORDS.nudge,
        icon: icons.nudge,
        disabled: disabled || person.nudgeWaits || hold !== null,
        onSelect: () =>
          onNudge({ id: person.taskId, assigneeId: person.userId }),
      });
      continue;
    }
    if (key === "takeOff" && entries.length > 0) entries.push("separator");
    entries.push({
      label: PERSON_MENU_LABELS[key],
      icon: icons[key],
      danger: key === "takeOff",
      disabled: disabled || (key === "sendBack" && hold !== null),
      onSelect: () => onOpen(personOpen(key, person)),
    });
  }
  return entries;
}

/**
 * Take off this task, asked first: the question while `open` is one, and
 * its write. `onOff` runs once they are off, with whether the part on the
 * page was theirs, so nothing is left here.
 */
export function useTakeOffTask({
  taskId,
  open,
  say,
  failed,
  onOff,
}: {
  /** The part the page shows. */
  taskId: string;
  open: TaskPageOpen;
  say: (line: string) => void;
  failed: Failed;
  onOff: (wasThisPart: boolean) => void;
}) {
  const remove = useRemoveFromTaskGroup();
  const asked = open?.kind === "takeOff" ? open : null;
  return {
    open: asked !== null,
    title: TASK_PAGE_WORDS.takeOffTitle(asked?.name ?? ""),
    line: TASK_PAGE_WORDS.takeOffBody,
    commit: TASK_PAGE_WORDS.takeOff,
    pending: remove.isPending,
    onConfirm: () => {
      if (!asked) return;
      remove.mutate(
        { id: asked.taskId, assigneeIds: [asked.userId] },
        {
          onSuccess: () => {
            say(TASK_PAGE_WORDS.takenOff(asked.name));
            onOff(asked.taskId === taskId);
          },
          onError: failed,
        },
      );
    },
  };
}
