/**
 * Delete's question on the phone (#5492, #5119): the platform alert the task
 * screen's More and a row's long-press menu ask. The task page's pure rules
 * (its controls, menu, bar, History and copies) are `@repo/hooks/task-page`.
 */

import { Alert } from "react-native";

import {
  TASK_SERIES_SCOPE_COPY,
  taskSeriesLive,
  type TaskSeriesLine,
} from "@repo/validation";
import type { TaskDeleteScope } from "@repo/hooks/task-page";
import { askSeriesScope } from "@/lib/series-scope";

/**
 * Delete's question, the platform alert, for the task screen's More and a
 * row's long-press menu alike. One copy's Delete, or, `everyone`, every copy
 * of a group task. On a copy of a live repeating series (#5119) it asks as
 * web does, "This task only" or "All upcoming tasks", the second stopping
 * the repeat. `onConfirm` runs on the red button, with what to delete
 * (`taskDeleteTarget`).
 */
export function confirmTaskDelete(
  task: { title: string; series: TaskSeriesLine | null },
  everyone: boolean,
  onConfirm: (scope: TaskDeleteScope) => void,
): void {
  const { title } = task;
  if (!everyone && taskSeriesLive(task.series)) {
    void askSeriesScope({
      title: TASK_SERIES_SCOPE_COPY.deleteTitle,
      message: TASK_SERIES_SCOPE_COPY.deleteMessage,
      thisOne: TASK_SERIES_SCOPE_COPY.thisTask,
      allUpcoming: TASK_SERIES_SCOPE_COPY.allUpcoming,
      destructive: true,
    }).then((scope) => {
      if (scope) onConfirm(scope);
    });
    return;
  }
  Alert.alert(
    everyone ? `Delete "${title}" for everyone?` : `Delete "${title}"?`,
    everyone
      ? "Every member's copy goes, including ones already marked done. This can't be undone."
      : "This can't be undone.",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: everyone ? "Delete for everyone" : "Delete task",
        style: "destructive",
        onPress: () => onConfirm(everyone ? "group" : "instance"),
      },
    ],
  );
}
