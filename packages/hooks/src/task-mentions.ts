import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  taskMentionSuggestions,
  type TaskMentionCandidate,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useChapterScope } from "./chapter-scope";
import { useTasks } from "./use-tasks";

/**
 * Task mentions in chat (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task): the chip's read and the `+` search's list, shared by both apps.
 */

/** One mentioned task as the chip draws it, for the viewer. */
export type TaskMention = components["schemas"]["TaskMentionDto"];

/**
 * Under the task prefix (`["tasks", chapterId, …]`), so `invalidateTask`
 * refreshes a chip when its task changes.
 */
export const taskMentionKeys = {
  one: (chapterId: string | null, taskId: string) =>
    ["tasks", chapterId, "mention", taskId] as const,
  chapter: (chapterId: string | null) =>
    ["tasks", chapterId, "mention"] as const,
};

/**
 * One mentioned task, as the viewer may see it: `ok` with its title, `hidden`
 * with nothing (a reader who can't see the task never learns its title), or
 * `removed`. One read per task, cached, so a channel that mentions a task ten
 * times asks once.
 */
export function useTaskMention(taskId: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const scope = useChapterScope();
  return useQuery({
    queryKey: taskMentionKeys.one(chapterId, taskId),
    queryFn: async ({ signal }): Promise<TaskMention | null> => {
      const { data, error } = await client.GET("/v1/tasks/mentions", {
        params: { query: { ids: taskId } },
        signal,
      });
      if (error) throw error;
      return (data ?? []).find((row) => row.task_id === taskId) ?? null;
    },
    staleTime: 30_000,
    enabled: scope === "chapter" && taskId.length > 0,
  });
}

/** A task the `+` list offers, with who has it. */
export interface TaskMentionOption extends TaskMentionCandidate {
  assignee_id: string | null;
}

interface TaskRow {
  id?: string;
  title?: string;
  status?: string;
  confirmed_at?: string | null;
  due_date?: string | null;
  assignee_id?: string | null;
}

/**
 * The tasks the `+` search offers for `query`: the viewer's task list as the
 * server scopes it (their own and the ones they follow, or every task for a
 * `tasks:manage` holder), so it never offers a task they can't see. Open ones
 * first (`taskMentionSuggestions`). Read only while the search is open.
 */
export function useTaskMentionOptions(
  query: string | null,
): { options: TaskMentionOption[]; isLoading: boolean } {
  const open = query !== null;
  const tasks = useTasks({ enabled: open });
  const options = useMemo(() => {
    if (!open) return [];
    const rows = (Array.isArray(tasks.data) ? tasks.data : []) as TaskRow[];
    const candidates: TaskMentionOption[] = rows
      .filter((row): row is TaskRow & { id: string; title: string } =>
        Boolean(row.id && row.title),
      )
      .map((row) => ({
        id: row.id,
        title: row.title,
        done: row.status === "COMPLETED" || Boolean(row.confirmed_at),
        due_date: row.due_date ?? null,
        assignee_id: row.assignee_id ?? null,
      }));
    return taskMentionSuggestions(candidates, query ?? "");
  }, [open, query, tasks.data]);
  return { options, isLoading: open && tasks.isLoading };
}
