"use client";

import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import { nudgedRecently, TASK_NUDGE_WORDS } from "@repo/validation";
import { errorCopy } from "./error-copy";
import type { TaskRowModel } from "./task-page";
import type { TaskTickNotice } from "./task-ticks";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { invalidateTask, taskKeys } from "./use-tasks";

/**
 * Nudge one task's assignee (#8003, `POST /v1/tasks/:id/nudge`): one push,
 * at most once a day per task by anyone. No retry: a lost answer retried
 * would be refused as already nudged.
 */
export function useNudgeTask() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["tasks", "nudge"],
    retry: false,
    mutationFn: async (taskId: string) => {
      const { data, error } = await client.POST("/v1/tasks/{id}/nudge", {
        params: { path: { id: taskId } },
      });
      if (error) throw error;
      return data;
    },
    onSettled: (_data, _error, taskId) => {
      invalidateTask(queryClient, chapterId, taskId);
    },
  });
}

/**
 * Nudge all on the Overdue heading (#8003, `POST /v1/tasks/nudges`), an
 * officer's: each person named gets one push, and what may not be nudged
 * is skipped by the server.
 */
export function useNudgeTasks() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["tasks", "nudge-many"],
    retry: false,
    mutationFn: async (taskIds: string[]) => {
      const { data, error } = await client.POST("/v1/tasks/nudges", {
        body: { task_ids: taskIds },
      });
      if (error) throw error;
      return data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.lists(chapterId) });
    },
  });
}

/** Whether a task's Nudge shows as Nudged and waits, read now. */
export function taskNudgeWaits(task: TaskRowModel, nowMs: number): boolean {
  return nudgedRecently(task.lastNudgedAt, nowMs);
}

/**
 * A press of Nudge, on a row's menu, the task's page or its bar: sent once,
 * said in a toast ("Nudged {name}"), and "Already nudged today" when
 * someone else got there first. `nudge` is the app's `useNudgeTask()`,
 * `notify` its `toast`, `nameOf` the assignee's name.
 */
export function useNudgePress(
  nudge: ReturnType<typeof useNudgeTask>,
  notify: (notice: TaskTickNotice) => void,
  nameOf: (userId: string) => string,
): (task: TaskRowModel) => void {
  return useCallback(
    (task) => {
      nudge.mutate(task.id, {
        onSuccess: () =>
          notify({
            line: task.assigneeId
              ? TASK_NUDGE_WORDS.sent(nameOf(task.assigneeId))
              : TASK_NUDGE_WORDS.nudged,
          }),
        onError: (error) =>
          notify({
            line:
              codeOf(error) === "task.already_nudged"
                ? TASK_NUDGE_WORDS.already
                : `${TASK_NUDGE_WORDS.failed} ${errorCopy(error)}`,
          }),
      });
    },
    [nudge, notify, nameOf],
  );
}
