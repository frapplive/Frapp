import { StyleSheet, Text, View } from "react-native";
import { taskCardFacts } from "@repo/chat-core/card-lines";
import type { TaskPayload } from "@repo/chat-core/cards";
import {
  canEditCardTask,
  canReadCardTask,
  cardTaskDue,
  isSentBack,
  readLiveTask,
  subtaskProgress,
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
  type LiveTask,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  can,
  CHAT_CARD_WORDS,
  isModuleEnabled,
  recordMentionToken,
} from "@repo/validation";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import {
  CardLine,
  CardLink,
  CardShell,
  CardTitle,
  CardType,
} from "../ui/message-card";
import { toast } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import type { RowKit } from "./row-kit";
import { openBodyLink } from "./open-link";

/**
 * A task posted in a conversation (R6Cards), web's `TaskCard` on the phone:
 * its title, its status once it can be read, whose it is, due when, what
 * marking it done asks for, its points, and the one step the viewer can
 * take from here.
 *
 * The same rules as web's (`taskCardControls`): only the assignee and a
 * `tasks:manage` holder read the task, and nothing is offered until that
 * read is in. The assignee starts it and marks it done; an officer confirms
 * someone else's completion when it came with no proof. What takes more
 * than a tap (proof to add or to look at, a reason to send it back) opens
 * the task's page: the dashboard's, in the in-app browser (`openBodyLink`,
 * as `TaskPill` opens a task), since tasks have no screen in the new look
 * yet. Nothing is offered while Tasks is off for the chapter, and the
 * buttons wait for a sent message, the chapter, its subscription (task
 * changes are a paid feature, #841) and a connection.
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
    { enabled_modules?: Record<string, boolean> } | undefined;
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
  // is confirmed on the task's page, where the proof is.
  const confirm = controls.includes("confirm") && live?.proof_kind === "none";
  const onPage =
    controls.includes("reject") ||
    (controls.includes("complete") && !atOnce) ||
    (!tasksOff &&
      canEditCardTask({ live, canManage }) &&
      !start &&
      !complete &&
      !confirm);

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
  const status = (next: "IN_PROGRESS" | "COMPLETED", failed: string) =>
    updateStatus.mutate(
      { id: payload.task_id, body: { status: next } },
      { onError: (error) => toast({ line: errorCopy(error, failed) }) },
    );

  return (
    <CardShell>
      <CardType>
        {word
          ? CHAT_CARD_WORDS.typed(CHAT_CARD_WORDS.task, word)
          : CHAT_CARD_WORDS.task}
      </CardType>
      <CardTitle text={payload.title} />
      <View style={styles.foot}>
        <CardLine style={styles.facts}>
          {emojiText(
            CHAT_CARD_WORDS.assignedTo(
              assigneeNow
                ? null
                : live?.assignee_id &&
                    live.assignee_id !== payload.assignee_user_id
                  ? kit.nameOf(live.assignee_id)
                  : payload.assignee_name,
            ),
            "meta",
          )}
          {due ? (
            <>
              {" · "}
              <Text style={due.overdue ? styles.overdue : null}>
                {due.text}
              </Text>
            </>
          ) : null}
          {rest ? ` · ${rest}` : null}
        </CardLine>
        {start ? (
          <Button
            size="base"
            label={TASK_ACTION_LABELS.start}
            unmet={unmet}
            pending={busy}
            onPress={() => status("IN_PROGRESS", CHAT_CARD_WORDS.startFailed)}
          />
        ) : null}
        {complete ? (
          <Button
            size="base"
            label={TASK_ACTION_LABELS.complete}
            unmet={unmet}
            pending={busy}
            onPress={() => status("COMPLETED", CHAT_CARD_WORDS.doneFailed)}
          />
        ) : null}
        {confirm ? (
          <Button
            size="base"
            label={TASK_ACTION_LABELS.confirm}
            unmet={unmet}
            pending={busy}
            onPress={() =>
              confirmTask.mutate(payload.task_id, {
                onError: (error) =>
                  toast({
                    line: errorCopy(error, CHAT_CARD_WORDS.confirmFailed),
                  }),
              })
            }
          />
        ) : null}
        {onPage ? (
          <CardLink
            label={CHAT_CARD_WORDS.openTask}
            onPress={() =>
              openBodyLink(recordMentionToken("task", payload.task_id))
            }
          />
        ) : null}
      </View>
    </CardShell>
  );
}

/**
 * Whether Mark done is one tap: the task asks for no proof, and it wasn't
 * sent back (the assignee then answers the officer). Otherwise the task's
 * page takes the proof or the reply.
 */
function completesAtOnce(live: LiveTask): boolean {
  return live.proof_kind === "none" && !isSentBack(live);
}

const styles = StyleSheet.create({
  foot: {
    marginTop: space[1],
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  facts: { flex: 1, minWidth: 0 },
  overdue: { color: color.bad },
});
