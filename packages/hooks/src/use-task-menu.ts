"use client";

import { useState } from "react";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  COMPOSER_CARD_WORDS,
  recordMentionAddress,
  TASK_NUDGE_WORDS,
} from "@repo/validation";
import { sharedTaskCard } from "./composer-form-cards";
import {
  markDoneLabel,
  taskDeleteTarget,
  type TaskRowModel,
} from "./task-page";
import {
  taskQuickDues,
  TASK_MENU_WORDS,
  type TaskActionKey,
} from "./task-row-menu";
import type { Notice } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import { useNow } from "./use-now";
import { useReleaseTask } from "./use-open-tasks";
import { taskNudgeWaits } from "./use-task-nudges";
import { useTaskNudge } from "./use-task-page-moves";
import { TASK_PAGE_WORDS, useTaskStatusMoves } from "./use-task-page";
import { useMarkDoneWithUndo, useQuickDueMove } from "./use-task-row-menu";
import {
  useConfirmTask,
  useDeleteTask,
  useTasks,
  useUpdateTask,
} from "./use-tasks";

/**
 * What each row of a task's menu says and does (#8003), for web's
 * `tasks/task-menu.tsx` and the phone's: a Calendar row's right click or
 * long press and the task page's ⋯ run the same rows. Which rows show is
 * the caller's (`taskRowMenuGroups`, `taskPageMenuKeys`); each app adds its
 * symbols, where a row goes, and how it draws what a row asks.
 */

/**
 * What a row brings to its own menu: the Tasks view's tick, which keeps the
 * row in place with Undo (`useTaskTicks`), in place of the menu's own.
 */
export interface TaskMenuRowOwn {
  markDone?: (task: TaskRowModel) => void;
}

/** A menu row without its symbol, which is the app's. */
export interface TaskMenuRow {
  label: string;
  /** The name its presses are recorded under, where the label is built. */
  track?: string;
  detail?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

type Asked =
  | { kind: "delete"; task: TaskRowModel; everyone: boolean }
  | { kind: "askMore"; task: TaskRowModel }
  | { kind: "sendInChat"; task: TaskRowModel }
  | null;

export function useTaskMenuRows({
  hold,
  toast,
  failed,
  tellDone,
  tellMoved,
  copy,
  go,
  onGone,
}: {
  /** Why a paid write can't be made right now, or null (`paidWriteHold`). */
  hold: string | null;
  toast: (notice: Notice) => void;
  failed: (error: unknown) => void;
  /** Mark done's own notice and Due date's: both may carry an Undo. */
  tellDone: (notice: Notice) => void;
  tellMoved: (notice: Notice) => void;
  /** The app's `copyText`, and the web address links are written on. */
  copy: {
    text: (value: string, done: string, what: string, failed: string) => void;
    origin: () => string;
  };
  /** Where a row goes. */
  go: {
    task: (taskId: string) => void;
    edit: (taskId: string) => void;
    /** Pick a date, where the app has a month to pick one from in place. */
    pickDate?: (task: TaskRowModel) => void;
    reassign: (taskId: string) => void;
    duplicate: (taskId: string) => void;
  };
  /** Runs once the task leaves the viewer (deleted, given back). */
  onGone?: (taskId: string) => void;
}) {
  const nowMs = useNow();
  const moves = useTaskStatusMoves();
  const markDone = useMarkDoneWithUndo(tellDone);
  const confirm = useConfirmTask();
  const release = useReleaseTask();
  const del = useDeleteTask();
  const quickDue = useQuickDueMove(tellMoved, useUpdateTask(), useTasks());
  const { nameFor } = useMemberDisplayNames();
  const { nudge } = useTaskNudge(toast);
  const [asked, setAsked] = useState<Asked>(null);
  const close = () => setAsked(null);
  const held = hold !== null;

  const rowFor = (
    key: TaskActionKey,
    task: TaskRowModel,
    own?: TaskMenuRowOwn,
  ): TaskMenuRow => {
    switch (key) {
      // The viewer's own: the page's Mark done, which waits for proof
      // where the task asks for some, so that one opens the task.
      case "markDone":
        return {
          label: markDoneLabel(TASK_PAGE_WORDS.markDone, task.proofKind),
          track: "task-menu: mark done label",
          disabled: held,
          onSelect: () =>
            task.proofKind === "none"
              ? (own?.markDone ?? markDone)(task)
              : go.task(task.id),
        };
      // An officer's, on someone else's task that owes no proof.
      case "markDoneForThem":
        return {
          label: TASK_PAGE_WORDS.markDoneForThem,
          disabled: held,
          onSelect: () =>
            void moves
              .markDone(task, {
                photoPaths: [],
                link: undefined,
                note: undefined,
              })
              .then(
                () => toast({ line: TASK_PAGE_WORDS.markedDoneForThem }),
                failed,
              ),
        };
      // A completion that asked for no proof, waiting on the viewer.
      case "confirm":
        return {
          label: TASK_PAGE_WORDS.confirm,
          disabled: held,
          onSelect: () => confirm.mutate(task.id, { onError: failed }),
        };
      case "start":
        return {
          label: TASK_PAGE_WORDS.start,
          disabled: held,
          onSelect: () => void moves.start(task).catch(failed),
        };
      case "askForMoreTime":
        return {
          label: TASK_PAGE_WORDS.moreTime,
          disabled: held,
          onSelect: () => setAsked({ kind: "askMore", task }),
        };
      // Someone else's open task (#8003): one push, once a day per task,
      // so inside the day it reads Nudged and waits.
      case "nudge": {
        const waits = taskNudgeWaits(task, nowMs);
        return {
          label: waits ? TASK_NUDGE_WORDS.nudged : TASK_NUDGE_WORDS.nudge,
          disabled: waits || held,
          onSelect: () => nudge(task),
        };
      }
      case "dueDate":
        return {
          label: TASK_MENU_WORDS.dueDate,
          disabled: held,
          // Its days are its submenu (`dueRows`).
          onSelect: () => undefined,
        };
      case "reassign":
        return {
          label: TASK_MENU_WORDS.reassign,
          disabled: held,
          onSelect: () => go.reassign(task.id),
        };
      case "edit":
        return {
          label: TASK_PAGE_WORDS.edit,
          disabled: held,
          onSelect: () => go.edit(task.id),
        };
      case "release":
        return {
          label: TASK_PAGE_WORDS.giveBack,
          disabled: held,
          onSelect: () =>
            release.mutate(task.id, {
              onSuccess: () => {
                toast({ line: TASK_PAGE_WORDS.givenBack });
                onGone?.(task.id);
              },
              onError: failed,
            }),
        };
      case "duplicate":
        return {
          label: TASK_PAGE_WORDS.duplicate,
          disabled: held,
          onSelect: () => go.duplicate(task.id),
        };
      case "copyLink":
        return {
          label: TASK_PAGE_WORDS.copyLink,
          onSelect: () =>
            copy.text(
              // The task mention's address, which chat turns into its chip
              // and the new look sends on to the task's page.
              recordMentionAddress("task", task.id, copy.origin()),
              TASK_PAGE_WORDS.linkCopied,
              "Copy task link",
              TASK_PAGE_WORDS.copyFailed,
            ),
        };
      // Asks which conversation; it opens with the task's card waiting
      // in its box (#8187).
      case "sendInChat":
        return {
          label: COMPOSER_CARD_WORDS.sendInChat,
          onSelect: () => setAsked({ kind: "sendInChat", task }),
        };
      case "delete":
        return {
          label: TASK_PAGE_WORDS.delete,
          disabled: held,
          danger: true,
          onSelect: () => setAsked({ kind: "delete", task, everyone: false }),
        };
      // Every copy of a task given to many, last (`taskDeleteTarget`).
      case "deleteForEveryone":
        return {
          label: TASK_PAGE_WORDS.deleteForEveryone,
          disabled: held,
          danger: true,
          onSelect: () => setAsked({ kind: "delete", task, everyone: true }),
        };
    }
  };

  const deleting = asked?.kind === "delete" ? asked : null;
  return {
    rowFor,
    /**
     * Due date's Today, Tomorrow and Next week, then any other day: the app's
     * own month (`go.pickDate`, saved with `moveDue`), or Edit's day field.
     */
    dueRows: (
      task: TaskRowModel,
    ): { days: TaskMenuRow[]; pick: TaskMenuRow } => ({
      days: taskQuickDues(new Date(nowMs)).map((choice) => ({
        label: choice.label,
        track: `Due: ${choice.key}`,
        detail: choice.detail,
        checked: task.dueDay === choice.day,
        onSelect: () => quickDue(task, choice.day, new Date(nowMs)),
      })),
      pick: {
        label: TASK_MENU_WORDS.pickDate,
        onSelect: () => (go.pickDate ? go.pickDate(task) : go.edit(task.id)),
      },
    }),
    /** Moves the task's due date to this day, with Undo. */
    moveDue: (task: TaskRowModel, day: string) =>
      quickDue(task, day, new Date(nowMs)),
    /** Puts away whichever of these three is open. */
    close,
    /** More time: the task it asks for, or null. */
    askMore:
      asked?.kind === "askMore"
        ? { task: asked.task, now: new Date(nowMs) }
        : null,
    /** Send in chat: the card it leaves in the conversation picked, or null. */
    sendCard:
      asked?.kind === "sendInChat"
        ? (): ComposerCard =>
            sharedTaskCard(
              asked.task,
              asked.task.assigneeId
                ? (nameFor(asked.task.assigneeId) ?? null)
                : null,
              new Date(),
            )
        : null,
    deleteQuestion: {
      open: deleting !== null,
      title: deleting?.everyone
        ? TASK_PAGE_WORDS.deleteForEveryoneTitle
        : TASK_PAGE_WORDS.deleteTitle,
      line: deleting?.everyone
        ? TASK_PAGE_WORDS.deleteForEveryoneBody
        : deleting?.task.groupId
          ? TASK_PAGE_WORDS.deleteOneBody
          : TASK_PAGE_WORDS.deleteBody,
      commit: deleting?.everyone
        ? TASK_PAGE_WORDS.deleteForEveryone
        : TASK_PAGE_WORDS.delete,
      pending: del.isPending,
      onConfirm: () => {
        if (!deleting) return;
        del.mutate(
          taskDeleteTarget(
            deleting.task.id,
            deleting.everyone ? "group" : "instance",
          ),
          {
            onSuccess: () => {
              close();
              toast({ line: TASK_PAGE_WORDS.deleted });
              onGone?.(deleting.task.id);
            },
            onError: failed,
          },
        );
      },
    },
  };
}
