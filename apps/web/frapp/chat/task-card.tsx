"use client";

import { taskCardFacts } from "@repo/chat-core/card-lines";
import type { TaskPayload } from "@repo/chat-core/cards";
import {
  canEditCardTask,
  canReadCardTask,
  cardTaskDue,
  isSentBack,
  readLiveTask,
  TASK_ACTION_LABELS,
  taskCardControls,
  taskDueLine,
  taskStatusLabel,
  useConfirmTask,
  useCurrentChapter,
  useMyPermissions,
  useNow,
  useTask,
  useUpdateTaskStatus,
  viewerIsCardAssignee,
  subtaskProgress,
  type LiveTask,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { can, CHAT_CARD_WORDS, isModuleEnabled } from "@repo/validation";
import { tasksTaskLink } from "@/lib/tasks/task-links";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { toast } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import {
  CardLine,
  CardLink,
  CardShell,
  CardTitle,
  CardType,
} from "../ui/message-card";
import type { RowKit } from "./row-kit";

/**
 * A task posted in a conversation (R6Cards): its title, its status once it
 * can be read, due when, what marking it done asks for, its points, and the
 * one step the viewer can take from here.
 *
 * As today's card (`taskCardControls`): only the assignee and a
 * `tasks:manage` holder can read the task (anyone else would be refused, so
 * they see the card as it was posted), and nothing is offered until that
 * read is in, because the posted status is the one it had then. The
 * assignee starts it and marks it done; an officer confirms someone else's
 * completion when it came with no proof. What takes more than a press
 * (proof to add or to look at, a reason to send it back) opens the task's
 * page. Nothing is offered while Tasks is off for the chapter, and the
 * buttons wait for a sent message, the chapter (while it loads), its
 * subscription (task changes are a paid feature) and a connection.
 *
 * A posted task always has its assignee, so there is nothing to claim: the
 * board's Claim is the assignee's Start here.
 */
export function TaskCard({
  payload,
  confirmed,
  kit,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  kit: RowKit;
}) {
  const now = useNow();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("tasks:manage", permissions);
  const isAssignee =
    !!kit.viewerId && kit.viewerId === payload.assignee_user_id;
  const read = useTask(
    canReadCardTask({ isAssignee, canManage }) ? payload.task_id : "",
  );
  const live = readLiveTask(read.data);
  const chapter = useCurrentChapter();
  const chapterData = chapter.data as
    | {
        enabled_modules?: Record<string, boolean>;
      }
    | undefined;
  const tasksOff =
    chapterData !== undefined &&
    !isModuleEnabled(chapterData.enabled_modules, "tasks");
  const updateStatus = useUpdateTaskStatus();
  const confirmTask = useConfirmTask();

  const assigneeNow = viewerIsCardAssignee(
    kit.viewerId,
    payload.assignee_user_id,
    live,
  );
  const controls = tasksOff
    ? []
    : taskCardControls({ live, isAssignee: assigneeNow, canManage });
  const atOnce = live !== null && completesAtOnce(live);
  const start = controls.includes("start");
  const complete = controls.includes("complete") && atOnce;
  // The card draws no photo or link, so a completion with proof to look at
  // is confirmed on the task's page, where the proof is (Open task: the
  // controls then include Send back).
  const confirm = controls.includes("confirm") && live?.proof_kind === "none";
  // An officer can reach a task the card offers them nothing on (to edit
  // it, as today's card's pencil does) until its points are paid; the card
  // itself edits nothing. Beside a press it would be a second action.
  const onPage =
    controls.includes("reject") ||
    (controls.includes("complete") && !atOnce) ||
    (!tasksOff &&
      canEditCardTask({ live, canManage }) &&
      !start &&
      !complete &&
      !confirm);

  // Task changes are paid, even from chat, which is free (#841): held while
  // the chapter loads, refused with the reason on a lapsed chapter or
  // offline (`usePaidWriteHold`, shared with the plus's forms).
  const { hold: unmet, loading: chapterLoading } = usePaidWriteHold();
  const busy =
    !confirmed ||
    chapterLoading ||
    updateStatus.isPending ||
    confirmTask.isPending;

  const due = taskDueLine(
    cardTaskDue(live, payload),
    live?.status ?? null,
    new Date(now),
  );
  const rest = taskCardFacts({
    due: null,
    subtasks: subtaskProgress(live?.subtasks)?.label ?? null,
    // What marking it done asks for, only while it isn't done yet.
    proofKind: live && !live.completed_at ? live.proof_kind : undefined,
    // Points as they are now: an officer can change them until paid (#4512).
    points: live?.point_reward ?? payload.point_reward ?? 0,
  });
  const word = live ? taskStatusLabel(live) : null;

  return (
    <CardShell>
      <CardType>
        {word
          ? CHAT_CARD_WORDS.typed(CHAT_CARD_WORDS.task, word)
          : CHAT_CARD_WORDS.task}
      </CardType>
      <CardTitle text={payload.title} />
      <div className="fr:mt-1 fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          <EmojiText
            text={CHAT_CARD_WORDS.assignedTo(
              assigneeNow
                ? null
                : live?.assignee_id &&
                    live.assignee_id !== payload.assignee_user_id
                  ? kit.nameOf(live.assignee_id)
                  : payload.assignee_name,
            )}
          />
          {due ? (
            <>
              {" · "}
              <span className={cn(due.overdue && "fr:text-bad")}>
                {due.text}
              </span>
            </>
          ) : null}
          {rest ? ` · ${rest}` : null}
        </CardLine>
        {start ? (
          <Button
            size="small"
            unmet={unmet}
            pending={busy}
            onClick={() =>
              updateStatus.mutate(
                { id: payload.task_id, body: { status: "IN_PROGRESS" } },
                {
                  onError: (error) =>
                    toast({
                      line: errorCopy(error, CHAT_CARD_WORDS.startFailed),
                    }),
                },
              )
            }
          >
            {TASK_ACTION_LABELS.start}
          </Button>
        ) : null}
        {complete ? (
          <Button
            size="small"
            unmet={unmet}
            pending={busy}
            onClick={() =>
              updateStatus.mutate(
                { id: payload.task_id, body: { status: "COMPLETED" } },
                {
                  onError: (error) =>
                    toast({
                      line: errorCopy(error, CHAT_CARD_WORDS.doneFailed),
                    }),
                },
              )
            }
          >
            {TASK_ACTION_LABELS.complete}
          </Button>
        ) : null}
        {confirm ? (
          <Button
            size="small"
            unmet={unmet}
            pending={busy}
            onClick={() =>
              confirmTask.mutate(payload.task_id, {
                onError: (error) =>
                  toast({
                    line: errorCopy(error, CHAT_CARD_WORDS.confirmFailed),
                  }),
              })
            }
          >
            {TASK_ACTION_LABELS.confirm}
          </Button>
        ) : null}
        {onPage ? (
          <CardLink href={tasksTaskLink(payload.task_id)}>
            {CHAT_CARD_WORDS.openTask}
          </CardLink>
        ) : null}
      </div>
    </CardShell>
  );
}

/**
 * Whether Mark done is one press: the task asks for no proof, and it wasn't
 * sent back (the assignee then answers the officer). Otherwise the task's
 * page takes the proof or the reply.
 */
function completesAtOnce(live: LiveTask): boolean {
  return live.proof_kind === "none" && !isSentBack(live);
}
