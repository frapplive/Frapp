"use client";

import { taskCardFacts } from "@repo/chat-core/card-lines";
import type { TaskPayload } from "@repo/chat-core/cards";
import { can, CHAT_CARD_WORDS, isModuleEnabled } from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  canReadCardTask,
  cardTaskDue,
  readLiveTask,
  taskCardPresses,
  taskDueLine,
  taskStatusLabel,
  viewerIsCardAssignee,
} from "./task-card";
import { useCurrentChapter } from "./use-chapters";
import { useNow } from "./use-now";
import { usePointWords } from "./use-point-words";
import {
  subtaskProgress,
  useConfirmTask,
  useTask,
  useUpdateTaskStatus,
} from "./use-tasks";
import { useMyPermissions } from "./use-user";

/**
 * A task posted in a conversation (R6Cards), on web and the phone: its
 * title, its status once it can be read, whose it is, due when, what marking
 * it done asks for, its points, and the one step the viewer can take.
 *
 * Only the assignee and a `tasks:manage` holder can read the task (anyone
 * else would be refused, so they see the card as it was posted), and nothing
 * is offered until that read is in, because the posted status is the one it
 * had then. The assignee starts it and marks it done; an officer confirms
 * someone else's completion when it came with no proof. What takes more than
 * a press (proof to add or to look at, a reason to send it back) opens the
 * task's page. Nothing is offered while Tasks is off for the chapter, and
 * the buttons wait for a sent message, the chapter (while it loads), its
 * subscription (task changes are paid, even from chat, which is free, #841)
 * and a connection.
 *
 * A posted task always has its assignee, so there is nothing to claim: the
 * board's Claim is the assignee's Start here.
 */
export function useChatTaskCard({
  payload,
  confirmed,
  viewerId,
  nameOf,
  hold,
  onFailed,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  viewerId: string | null | undefined;
  nameOf: (userId: string) => string;
  /** The app's `usePaidWriteHold`: why a task can't be changed right now. */
  hold: { hold: string | null; loading: boolean };
  /** Says a step that failed: a move of its status, or an officer's confirm. */
  onFailed: (line: string, step: "status" | "confirm") => void;
}) {
  const words = usePointWords();
  const now = useNow();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("tasks:manage", permissions);
  const isAssignee = !!viewerId && viewerId === payload.assignee_user_id;
  const read = useTask(
    canReadCardTask({ isAssignee, canManage }) ? payload.task_id : "",
  );
  const live = readLiveTask(read.data);
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean> } | undefined;
  const tasksOff =
    chapter !== undefined && !isModuleEnabled(chapter.enabled_modules, "tasks");
  const updateStatus = useUpdateTaskStatus();
  const confirmTask = useConfirmTask();

  const assigneeNow = viewerIsCardAssignee(
    viewerId,
    payload.assignee_user_id,
    live,
  );
  const presses = taskCardPresses({
    live,
    isAssignee: assigneeNow,
    canManage,
    tasksOff,
  });
  const word = live ? taskStatusLabel(live) : null;
  const move = (status: "IN_PROGRESS" | "COMPLETED", failed: string) => () =>
    updateStatus.mutate(
      { id: payload.task_id, body: { status } },
      { onError: (error) => onFailed(failureLine(error, failed), "status") },
    );

  return {
    /** "Task", and its status once it can be read. */
    type: word
      ? CHAT_CARD_WORDS.typed(CHAT_CARD_WORDS.task, word)
      : CHAT_CARD_WORDS.task,
    assignedTo: CHAT_CARD_WORDS.assignedTo(
      assigneeNow
        ? null
        : live?.assignee_id && live.assignee_id !== payload.assignee_user_id
          ? nameOf(live.assignee_id)
          : payload.assignee_name,
    ),
    due: taskDueLine(
      cardTaskDue(live, payload),
      live?.status ?? null,
      new Date(now),
    ),
    facts: taskCardFacts({
      due: null,
      subtasks: subtaskProgress(live?.subtasks)?.label ?? null,
      // What marking it done asks for, only while it isn't done yet.
      proofKind: live && !live.completed_at ? live.proof_kind : undefined,
      // Points as they are now: an officer can change them until paid (#4512).
      points: live?.point_reward ?? payload.point_reward ?? 0,
      words,
    }),
    unmet: hold.hold,
    pending:
      !confirmed ||
      hold.loading ||
      updateStatus.isPending ||
      confirmTask.isPending,
    /** Each step the viewer can take from here, or `null`. */
    start: presses.start
      ? move("IN_PROGRESS", CHAT_CARD_WORDS.startFailed)
      : null,
    complete: presses.complete
      ? move("COMPLETED", CHAT_CARD_WORDS.doneFailed)
      : null,
    confirm: presses.confirm
      ? () =>
          confirmTask.mutate(payload.task_id, {
            onError: (error) =>
              onFailed(
                failureLine(error, CHAT_CARD_WORDS.confirmFailed),
                "confirm",
              ),
          })
      : null,
    /** The next step is on the task's page, so the card links to it. */
    onPage: presses.onPage,
  };
}
