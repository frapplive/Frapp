import { StyleSheet, View } from "react-native";
import type { TaskPayload } from "@repo/chat-core/cards";
import { TASK_ACTION_LABELS, useMemberDisplayNames } from "@repo/hooks";
import { useChatTaskCard } from "@repo/hooks/use-chat-task-card";
import { recordMentionToken } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { usePaidWriteHold } from "./chapter-modules";
import type { RowKit } from "./row-kit";
import { openBodyLink } from "./open-link";
import { PressedTask } from "@repo/ui/phone/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/phone/face";

const notify = tellNoticeAs("task-card: line");

/**
 * A task posted in a conversation, web's `TaskCard` on the phone: the card a
 * task has everywhere, and the one step the viewer can take from here
 * (`useChatTaskCard`, the rules both share). What takes more than a tap is on
 * the task's screen, which a press opens (`/task`, #7007, through
 * `openBodyLink`, as `TaskPill` opens a task).
 */
export function TaskCard({
  payload,
  confirmed,
  kit,
  onHold,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  kit: RowKit;
  /** Press and hold on the message, which the card covers. */
  onHold?: () => void;
}) {
  const names = useMemberDisplayNames();
  const { lead, line, late, opens, confirm } = useChatTaskCard({
    payload,
    confirmed,
    viewerId: kit.viewerId,
    nameOf: kit.nameOf,
    hold: usePaidWriteHold(),
    notify,
  });
  return (
    <View style={styles.card}>
      <PressedTask
        track="Chat task"
        title={payload.title}
        line={line}
        late={late}
        box={
          lead.kind === "box"
            ? (lead.box ?? (lead.done ? "done" : "open"))
            : null
        }
        lead={
          lead.kind === "face" ? (
            <Face
              size="medium"
              {...memberFace(names, lead.userId, lead.name)}
            />
          ) : undefined
        }
        take={
          confirm && {
            ...confirm,
            word: TASK_ACTION_LABELS.confirm,
            label: `${TASK_ACTION_LABELS.confirm} ${payload.title}`,
            track: "Confirm",
          }
        }
        onHold={onHold}
        onOpen={
          opens
            ? () => openBodyLink(recordMentionToken("task", payload.task_id))
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // As a `ChatCard` stands under its sender.
  card: { marginTop: space[1.5], width: "100%", maxWidth: size.dialog },
});
