"use client";

import { useCallback, useMemo } from "react";
import { can, taskSeriesBody, TOAST_UNDO_WORD } from "@repo/validation";
import { TASK_VIEW_WORDS } from "./calendar-task-view";
import { failureLine } from "./error-copy";
import {
  readTaskRows,
  taskScreenControls,
  type TaskRowModel,
} from "./task-page";
import {
  taskQuickDueSave,
  taskRowMenuGroups,
  TASK_MENU_WORDS,
  type TaskActionKey,
} from "./task-row-menu";
import { useTaskStatusMoves } from "./use-task-page";
import { useTasks, type useUpdateTask } from "./use-tasks";
import { useMyPermissions, useViewerUserId } from "./use-user";
import type { Notice } from "./use-failure-line";

/** A task row's menu, worked out: the task it acts on and its rows. */
export interface TaskRowMenuModel {
  task: TaskRowModel;
  groups: TaskActionKey[][];
}

/**
 * What a task row's menu holds, by the task's id (#8003): the task as the
 * shared tasks read has it, and `taskRowMenuGroups` from the page's own
 * controls, for the viewer. Read when the menu opens, so a list of rows
 * works none of it out until someone asks. `null` when the task isn't in
 * the read (gone since, or not the viewer's to see).
 */
export function useTaskRowMenuModel(): (
  taskId: string,
  options?: { group?: boolean },
) => TaskRowMenuModel | null {
  const tasksQuery = useTasks();
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions().data?.permissions as
    | readonly string[]
    | undefined;
  const canManage = can("tasks:manage", permissions);
  const byId = useMemo(
    () => new Map(readTaskRows(tasksQuery.data).map((row) => [row.id, row])),
    [tasksQuery.data],
  );
  return useCallback(
    (taskId, { group = false } = {}) => {
      const task = byId.get(taskId);
      if (!task) return null;
      const controls = taskScreenControls({
        row: task,
        viewerId,
        canManage,
        toggleRefused: false,
      });
      return { task, groups: taskRowMenuGroups(controls, { group }) };
    },
    [byId, viewerId, canManage],
  );
}

/**
 * A menu's Mark done on one's own task where no list holds the row in
 * place (Schedule, a row outside the Tasks view): it saves at once and says
 * so with one Undo, as the Tasks view's tick does (`useTaskTicks`), so a
 * stray menu press is as easy to take back as a stray tick. The Tasks view
 * passes its own tick instead, which also keeps the row in place a moment.
 * `notify` is the app's `toast`.
 */
export function useMarkDoneWithUndo(
  notify: (notice: Notice) => void,
): (task: TaskRowModel) => void {
  const moves = useTaskStatusMoves();
  return useCallback(
    (task) => {
      const failed = (error: unknown) =>
        notify({
          failed: true,
          line: failureLine(error, TASK_VIEW_WORDS.failed),
        });
      moves.markDone(task, { photoPaths: [] }).then(() => {
        let undone = false;
        notify({
          line: TASK_VIEW_WORDS.markedDone,
          action: {
            label: TOAST_UNDO_WORD,
            onAction: () => {
              if (undone) return;
              undone = true;
              moves
                .reopen(task)
                .then(
                  () => notify({ line: TASK_VIEW_WORDS.markedNotDone }),
                  failed,
                );
            },
          },
        });
      }, failed);
    },
    [moves, notify],
  );
}

/**
 * Due date's quick days (#8003), on web's submenu and the phone's sheet:
 * the task form's own save (`taskQuickDueSave`), sent at once and said with
 * one Undo that puts the old due back, so a stray Today is one press to
 * take back. Returns `"ask"` when a repeating copy needs This task or All
 * upcoming first; call again with the picked `scope`. Undo is offered on a
 * one-task move only: putting a whole series back is Edit's. `update` is
 * the app's `useUpdateTask()`.
 */
export function useQuickDueMove(
  notify: (notice: Notice) => void,
  update: ReturnType<typeof useUpdateTask>,
): (
  task: TaskRowModel,
  day: string,
  now: Date,
  scope?: "instance" | "series",
) => "ask" | undefined {
  const { mutate } = update;
  return useCallback(
    (task, day, now, scope) => {
      const saved = taskQuickDueSave(task, day, now);
      if (saved.kind === "unchanged") return undefined;
      if (saved.kind === "refused") {
        notify({ failed: true, line: saved.problem });
        return undefined;
      }
      const chosen = scope ?? saved.scope;
      if (chosen === "ask") return "ask";
      type Body = Parameters<typeof update.mutateAsync>[0]["body"];
      const failed = (error: unknown) =>
        notify({
          failed: true,
          line: failureLine(error, TASK_VIEW_WORDS.failed),
        });
      const send = (body: Body, after: () => void) =>
        mutate(
          {
            id: task.id,
            body: (chosen === "series" ? taskSeriesBody(body) : body) as Body,
          },
          { onSuccess: after, onError: failed },
        );
      let undone = false;
      send(saved.body as Body, () =>
        notify({
          line: TASK_MENU_WORDS.dueMoved,
          action:
            chosen === "instance"
              ? {
                  label: TOAST_UNDO_WORD,
                  onAction: () => {
                    if (undone) return;
                    undone = true;
                    send(
                      { due_date: task.dueDay, due_at: task.dueAt } as Body,
                      () => notify({ line: TASK_MENU_WORDS.dueMoved }),
                    );
                  },
                }
              : undefined,
        }),
      );
      return undefined;
    },
    // `update` itself changes every render; its `mutate` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mutate, notify],
  );
}
