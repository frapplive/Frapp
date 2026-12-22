"use client";

import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  nudgedRecently,
  TASK_NUDGE_MAX_TASKS,
  TASK_NUDGE_WORDS,
} from "@repo/validation";
import { taskNudgeBatches } from "./calendar-task-view";
import { failureLine } from "./error-copy";
import type { TaskRowModel } from "./task-page";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { activityKeys } from "./use-activity";
import { invalidateTask, taskKeys } from "./use-tasks";
import type { Notice } from "./use-failure-line";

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
    mutationFn: async (byPerson: string[][]) => {
      // In requests of up to the server's limit, a person never split, so a
      // long Overdue list still goes out and each person gets one push.
      const nudged: string[] = [];
      let people = 0;
      for (const batch of taskNudgeBatches(byPerson, TASK_NUDGE_MAX_TASKS)) {
        const { data, error } = await client.POST("/v1/tasks/nudges", {
          body: { task_ids: batch },
        });
        if (error) {
          // A later batch failing keeps what went out before it.
          if (nudged.length > 0) break;
          throw error;
        }
        nudged.push(...data.nudged_task_ids);
        people += data.people;
      }
      return { nudged_task_ids: nudged, people };
    },
    onSettled: () => {
      // Every task read: lists, an open task's page or panel, chat chips.
      queryClient.invalidateQueries({ queryKey: [...taskKeys.all, chapterId] });
      queryClient.invalidateQueries({
        queryKey: chapterId
          ? activityKeys.chapter(chapterId)
          : activityKeys.all,
      });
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
  notify: (notice: Notice) => void,
  nameOf: (userId: string) => string,
): (task: Pick<TaskRowModel, "id" | "assigneeId">) => void {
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
          notify(
            codeOf(error) === "task.already_nudged"
              ? { line: TASK_NUDGE_WORDS.already }
              : {
                  failed: true,
                  line: failureLine(error, TASK_NUDGE_WORDS.failed),
                },
          ),
      });
    },
    [nudge, notify, nameOf],
  );
}
