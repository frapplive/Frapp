"use client";

import { useCallback, useMemo } from "react";
import { can, TOAST_UNDO_WORD } from "@repo/validation";
import { TASK_VIEW_WORDS } from "./calendar-task-view";
import { errorCopy } from "./error-copy";
import {
  readTaskRows,
  taskScreenControls,
  type TaskRowModel,
} from "./task-page";
import { taskRowMenuGroups, type TaskActionKey } from "./task-row-menu";
import type { TaskTickNotice } from "./task-ticks";
import { useTaskStatusMoves } from "./use-task-page";
import { useTasks } from "./use-tasks";
import { useMyPermissions, useViewerUserId } from "./use-user";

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
  notify: (notice: TaskTickNotice) => void,
): (task: TaskRowModel) => void {
  const moves = useTaskStatusMoves();
  return useCallback(
    (task) => {
      const failed = (error: unknown) =>
        notify({ line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}` });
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
