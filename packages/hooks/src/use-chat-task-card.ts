"use client";

import { cardFacts, taskCardFacts } from "@repo/chat-core/card-lines";
import type { TaskPayload } from "@repo/chat-core/cards";
import { can, CHAT_CARD_WORDS, isModuleEnabled } from "@repo/validation";
import { tickOf, untickOf } from "./calendar-task-view";
import { failureLine } from "./error-copy";
import { type PaperBox, taskTickBox } from "./paper-box";
import {
  actionStatus,
  canConfirmOnCard,
  canReadCardTask,
  cardTaskDue,
  isSentBack,
  readLiveTask,
  taskDueLine,
  taskStatusLabel,
  viewerIsCardAssignee,
} from "./task-card";
import { toTaskRow } from "./task-page";
import { useHeldTicks } from "./task-ticks";
import { useCurrentChapter } from "./use-chapters";
import type { Notice } from "./use-failure-line";
import { useNow } from "./use-now";
import { usePointWords } from "./use-point-words";
import { subtaskProgress, useConfirmTask, useTask } from "./use-tasks";
import { useMyPermissions } from "./use-user";

/** What is on the card's cream end. */
type ChatTaskLead =
  /** One's own, once it is read: a box, with its press if it can be ticked from here. */
  | { kind: "box"; done: boolean; box: PaperBox | null }
  /** Somebody else's, or not read yet: whose. */
  | { kind: "face"; userId: string; name: string };

/**
 * A task posted in a conversation, on web and the phone: the card a task has
 * everywhere, and the one step the viewer can take from it.
 *
 * Only the assignee and a `tasks:manage` holder can read the task. Until that
 * read is in, and for anyone it refuses (it isn't theirs, or no longer is, or
 * it was deleted), the card is as it was posted: whose, when and for how many
 * points, with no box, because how it stands isn't known, and it opens
 * nothing. The assignee ticks it, with Undo, as on the
 * Tasks page (`useHeldTicks`); an officer confirms someone else's completion
 * when it came with no proof. What takes more than a press (proof to add or
 * to look at, a reason to send it back) is on the task's page, which the card
 * opens. Nothing is offered while Tasks is off for the chapter, and a press
 * waits for a sent message, the chapter (while it loads), its subscription
 * (task changes are paid, even from chat, which is free, #841) and a
 * connection.
 */
export function useChatTaskCard({
  payload,
  confirmed,
  viewerId,
  nameOf,
  hold,
  notify,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  viewerId: string | null | undefined;
  nameOf: (userId: string) => string;
  /** The app's `usePaidWriteHold`: why a task can't be changed right now. */
  hold: { hold: string | null; loading: boolean };
  /** Says a tick, with its Undo, or what failed. */
  notify: (notice: Notice) => void;
}) {
  const words = usePointWords();
  const now = useNow();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("tasks:manage", permissions);
  const readable = canReadCardTask({
    isAssignee: !!viewerId && viewerId === payload.assignee_user_id,
    canManage,
  });
  const { data } = useTask(readable ? payload.task_id : "");
  const live = readLiveTask(data);
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean> } | undefined;
  const tasksOff =
    chapter !== undefined && !isModuleEnabled(chapter.enabled_modules, "tasks");
  const confirmTask = useConfirmTask();
  const ticks = useHeldTicks<null>(notify);

  const mine = viewerIsCardAssignee(viewerId, payload.assignee_user_id, live);
  const assigneeId = live?.assignee_id ?? payload.assignee_user_id;
  const assignee =
    assigneeId === payload.assignee_user_id
      ? payload.assignee_name
      : nameOf(assigneeId);
  const waits = !confirmed || hold.loading;

  // One just ticked reads as done from the press, not from the last write.
  const ticked = ticks.held[payload.task_id];
  const row =
    live && !tasksOff
      ? toTaskRow(data as unknown as Record<string, unknown>)
      : null;
  const done =
    ticked !== undefined ||
    (live !== null && actionStatus(live) === "COMPLETED");
  const step = ticked?.task ?? (row && (done ? untickOf(row) : tickOf(row)));
  const lead: ChatTaskLead =
    mine && live
      ? {
          kind: "box",
          done,
          box: step
            ? taskTickBox(payload.title, {
                done,
                held: waits,
                track: done
                  ? "task-card: mark not done"
                  : "task-card: mark done",
                onPress: () => {
                  if (hold.hold !== null) notify({ line: hold.hold });
                  else if (done) ticks.untickRow(payload.task_id, step);
                  else void ticks.tick(step, payload.task_id, null);
                },
              })
            : null,
        }
      : { kind: "face", userId: assigneeId, name: assignee };

  const due = done
    ? null
    : taskDueLine(
        cardTaskDue(live, payload),
        live?.status ?? null,
        new Date(now),
      );
  const line = cardFacts(
    // The box and the day say the rest of how it stands.
    live && !ticked && (done || isSentBack(live)) && taskStatusLabel(live),
    due?.text,
    !mine && assignee,
    taskCardFacts({
      due: null,
      subtasks: subtaskProgress(live?.subtasks)?.label ?? null,
      // What marking it done asks for, only while it isn't done yet.
      proofKind: live && !done ? live.proof_kind : undefined,
      // Points as they are now: an officer can change them until paid (#4512).
      points: live?.point_reward ?? payload.point_reward ?? 0,
      words,
    }),
  );
  return {
    lead,
    line,
    late: due?.overdue ?? false,
    /** Whether its page can be opened: once the task is read. */
    opens: live !== null && !tasksOff,
    /** Confirm, for an officer, or `null`. */
    confirm:
      !tasksOff && canConfirmOnCard({ live, isAssignee: mine, canManage })
        ? {
            unmet: hold.hold,
            pending: waits || confirmTask.isPending,
            onPress: () =>
              confirmTask.mutate(payload.task_id, {
                onError: (error) =>
                  notify({
                    failed: true,
                    line: failureLine(error, CHAT_CARD_WORDS.confirmFailed),
                  }),
              }),
          }
        : null,
  };
}
