import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  hasTaskMention,
  isModuleEnabled,
  remindedTimesLabel,
  TASK_MENTION_HIDDEN_LABEL,
  TASK_MENTION_RESOLVE_MAX,
  taskMentionSuggestions,
  taskPickLabel,
  type TaskMentionCandidate,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useChapterScope } from "./chapter-scope";
import { useCurrentChapter } from "./use-chapters";
import { taskDueLine } from "./task-card";
import { useMemberDisplayNames } from "./use-members";
import { taskKeys, useTasks, type TaskStatus } from "./use-tasks";

/**
 * Task mentions in chat (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task): the chip's read and the `+` search's list, shared by both apps.
 */

/** One mentioned task as the chip draws it, for the viewer. */
export type TaskMention = components["schemas"]["TaskMentionDto"];

/**
 * The chip's cache keys, under the task prefix (`taskKeys.mention`), so
 * `invalidateTask` refreshes a chip when its task changes.
 */
export const taskMentionKeys = {
  one: taskKeys.mention,
  chapter: taskKeys.mentions,
};

type Client = ReturnType<typeof useFrappClient>;

/**
 * Chips that mount together ask together: every id asked for in the same tick
 * goes out in one `GET /v1/tasks/mentions` per client (chunked at
 * {@link TASK_MENTION_RESOLVE_MAX}), so a channel that mentions fifteen tasks
 * sends one read, not fifteen. Each chip still caches under its own key.
 */
interface Waiter {
  resolve: (row: TaskMention | null) => void;
  reject: (error: unknown) => void;
  signal: AbortSignal | undefined;
}

const pending = new Map<Client, Map<string, Waiter[]>>();

/**
 * One chip's read, joined to the tick's batch. Its `signal` (TanStack's)
 * takes this chip out: the chip's promise rejects at once, and the shared
 * request is aborted only once every chip waiting on it has gone, so one
 * unmounting chip never cancels the others' read.
 */
function readBatched(
  client: Client,
  taskId: string,
  signal: AbortSignal | undefined,
): Promise<TaskMention | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    let batch = pending.get(client);
    if (!batch) {
      batch = new Map();
      pending.set(client, batch);
      setTimeout(() => void flush(client), 0);
    }
    const waiters = batch.get(taskId) ?? [];
    waiters.push({ resolve, reject, signal });
    batch.set(taskId, waiters);
  });
}

async function flush(client: Client): Promise<void> {
  const batch = pending.get(client);
  pending.delete(client);
  if (!batch) return;
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += TASK_MENTION_RESOLVE_MAX) {
    const chunk = ids.slice(i, i + TASK_MENTION_RESOLVE_MAX);
    const waiters = chunk.flatMap((id) => batch.get(id) ?? []);
    const controller = new AbortController();
    let live = waiters.length;
    for (const waiter of waiters) {
      waiter.signal?.addEventListener(
        "abort",
        () => {
          waiter.reject(waiter.signal?.reason);
          live -= 1;
          if (live === 0) controller.abort();
        },
        { once: true },
      );
    }
    try {
      const { data, error } = await client.GET("/v1/tasks/mentions", {
        params: { query: { ids: chunk.join(",") } },
        signal: controller.signal,
      });
      if (error) throw error;
      const rows = new Map((data ?? []).map((row) => [row.task_id, row]));
      for (const id of chunk) {
        for (const waiter of batch.get(id) ?? [])
          waiter.resolve(rows.get(id) ?? null);
      }
    } catch (error) {
      for (const waiter of waiters) waiter.reject(error);
    }
  }
}

/**
 * One mentioned task, as the viewer may see it: `ok` with its title, `hidden`
 * with nothing (a reader who can't see the task never learns its title), or
 * `removed`. Batched with every other chip mounting at once, and cached per
 * task, so a channel that mentions a task ten times asks once. `undefined`
 * while loading or after a failed read, which a chip draws as neither a task
 * nor a removed one.
 */
export function useTaskMention(taskId: string) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const scope = useChapterScope();
  return useQuery({
    queryKey: taskMentionKeys.one(chapterId, taskId),
    queryFn: ({ signal }): Promise<TaskMention | null> =>
      readBatched(client, taskId, signal),
    staleTime: 30_000,
    enabled: scope === "chapter" && taskId.length > 0,
  });
}

/**
 * How long after a send its reminders are read again. The API counts a
 * reminder as the send returns, and no realtime carries a task's count, so a
 * sender's own chip asks again once the send has had time to land.
 */
export const TASK_MENTION_REFRESH_AFTER_SEND_MS = 2_500;

/**
 * Call with a body just sent: when it mentions a task, the chapter's chips and
 * task reads are refreshed shortly after, so the sender sees the "Reminded N
 * times" their own message just added.
 */
export function useRefreshTaskMentionsAfterSend(): (content: string) => void {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (content: string) => {
      if (!hasTaskMention(content)) return;
      setTimeout(() => {
        void queryClient.invalidateQueries({
          queryKey: taskMentionKeys.chapter(chapterId),
        });
        void queryClient.invalidateQueries({
          queryKey: taskKeys.lists(chapterId),
        });
      }, TASK_MENTION_REFRESH_AFTER_SEND_MS);
    },
    [queryClient, chapterId],
  );
}

/** A task the `+` list offers, with who has it. */
export interface TaskMentionOption extends TaskMentionCandidate {
  assignee_id: string | null;
  /** Who has it, from the roster, or `null` when nobody does or it isn't read. */
  assignee_name: string | null;
  /** The due time, when the task has one; read before `due_date`. */
  due_at: string | null;
  status: TaskStatus | null;
}

/**
 * The quiet facts a task mention says after its title, on the chip and the
 * `+` list's row, on both apps (#6509): who has it, then "Done" or its due
 * ("Due Friday", red once overdue, `taskDueLine` as the board reads it). One
 * helper, so a row and the chip it becomes never disagree on a due or the red.
 * Who has it is what tells two copies of a group task apart, since they share
 * a title. The chip's "Reminded N times" is the chip's own.
 */
export function taskMentionFacts(
  task: {
    assignee_name?: string | null;
    done?: boolean | null;
    due_at?: string | null;
    due_date?: string | null;
    status?: string | null;
  },
  now: Date,
): { text: string; overdue: boolean }[] {
  const facts: { text: string; overdue: boolean }[] = [];
  if (task.assignee_name) {
    facts.push({ text: task.assignee_name, overdue: false });
  }
  if (task.done) {
    facts.push({ text: "Done", overdue: false });
  } else {
    const due = taskDueLine(
      task.due_at ?? task.due_date,
      (task.status as TaskStatus | null | undefined) ?? "TODO",
      now,
    );
    if (due) facts.push(due);
  }
  return facts;
}

interface TaskRow {
  id?: string;
  title?: string;
  status?: string;
  confirmed_at?: string | null;
  due_date?: string | null;
  due_at?: string | null;
  assignee_id?: string | null;
}

/**
 * The tasks the `+` search offers for `query`: the viewer's task list as the
 * server scopes it (their own and the ones they follow, or every task for a
 * `tasks:manage` holder), so it never offers a task they can't see. Open ones
 * first (`taskMentionSuggestions`). Read only while the search is open.
 */
export function useTaskMentionOptions(query: string | null): {
  options: TaskMentionOption[];
  isLoading: boolean;
} {
  const open = query !== null;
  const tasks = useTasks({ enabled: open });
  const { nameFor } = useMemberDisplayNames();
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
        due_at: row.due_at ?? null,
        status: (row.status as TaskStatus | undefined) ?? null,
        assignee_id: row.assignee_id ?? null,
        assignee_name: row.assignee_id ? nameFor(row.assignee_id) : null,
      }));
    return taskMentionSuggestions(candidates, query ?? "");
  }, [open, query, tasks.data, nameFor]);
  return { options, isLoading: open && tasks.isLoading };
}

/**
 * Whether the composer's `+` offers tasks: the chapter has Tasks on. Off
 * until the chapter is read, so `+` never opens a list that then vanishes.
 * Both apps.
 */
export function useTaskMentionsOn(): boolean {
  const chapter = useCurrentChapter();
  return (
    chapter.data !== undefined &&
    isModuleEnabled(chapter.data?.enabled_modules, "tasks")
  );
}

/** What a task mention's chip says for one read of its task, on both apps. */
export interface TaskMentionShown {
  title: string;
  facts: { text: string; overdue: boolean }[];
  /** Hidden, removed or still loading: muted, with no facts. */
  muted: boolean;
  done: boolean;
  /** Only a task the reader may see opens. */
  opens: boolean;
}

/** The chip's words for a read: `undefined` while it is out, `null` when the API had no row. */
export function taskMentionShown(
  mention: TaskMention | null | undefined,
  now: Date,
): TaskMentionShown {
  if (mention === undefined) {
    return { title: "Task", facts: [], muted: true, done: false, opens: false };
  }
  if (mention === null || mention.state === "removed") {
    return {
      title: "Removed task",
      facts: [],
      muted: true,
      done: false,
      opens: false,
    };
  }
  if (mention.state !== "ok" || !mention.title) {
    return {
      title: TASK_MENTION_HIDDEN_LABEL,
      facts: [],
      muted: true,
      done: false,
      opens: false,
    };
  }
  const done = mention.done === true;
  // The row's facts (`taskMentionFacts`), so a chip and the `+` list's row
  // turn red on the same day on both clients.
  const facts: TaskMentionShown["facts"] = taskMentionFacts(mention, now);
  const reminded = remindedTimesLabel(mention.reminder_count);
  if (reminded) facts.push({ text: reminded, overdue: false });
  return { title: mention.title, facts, muted: false, done, opens: true };
}

/**
 * The label an edit shows in place of a task's token (#6509), both apps: the
 * `+` pick's label of what this reader's chip says, read from the chip's
 * cache, so the box says "+Book the venue" where the message showed that
 * chip. A task this reader can't see reads "+a task", and one not read yet
 * "+Task"; each still saves as its own token (`taskTokensAsLabels`).
 */
export function useTaskMentionLabelFor(): (taskId: string) => string {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (taskId: string) =>
      taskPickLabel(
        taskMentionShown(
          queryClient.getQueryData<TaskMention | null>(
            taskMentionKeys.one(chapterId, taskId),
          ),
          new Date(),
        ).title,
      ),
    [queryClient, chapterId],
  );
}
