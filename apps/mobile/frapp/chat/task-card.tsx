import { StyleSheet, Text, View } from "react-native";
import type { TaskPayload } from "@repo/chat-core/cards";
import { TASK_ACTION_LABELS } from "@repo/hooks";
import { useChatTaskCard } from "@repo/hooks/use-chat-task-card";
import { CHAT_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { errorToast } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import type { RowKit } from "./row-kit";
import { openBodyLink } from "./open-link";

/**
 * A task posted in a conversation (R6Cards), web's `TaskCard` on the phone,
 * and the one step the viewer can take from here (`useChatTaskCard`, the
 * rules both share). What takes more than a tap opens the task's screen
 * (`/task`, #7007, through `openBodyLink`, as `TaskPill` opens a task).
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
  const card = useChatTaskCard({
    payload,
    confirmed,
    viewerId: kit.viewerId,
    nameOf: kit.nameOf,
    hold: usePaidWriteHold(),
    onFailed: (line, step) =>
      errorToast(
        step === "status" ? { line, track: "task-card: error copy" } : { line },
      ),
  });

  return (
    <ChatCard>
      <CardType>{card.type}</CardType>
      <CardTitle text={payload.title} />
      <View style={styles.foot}>
        <CardLine style={styles.facts}>
          {emojiText(card.assignedTo, "meta")}
          {card.due ? (
            <>
              {" · "}
              <Text style={card.due.overdue ? styles.overdue : null}>
                {card.due.text}
              </Text>
            </>
          ) : null}
          {card.facts ? ` · ${card.facts}` : null}
        </CardLine>
        {card.start ? (
          <Button
            size="small"
            label={TASK_ACTION_LABELS.start}
            unmet={card.unmet}
            pending={card.pending}
            onPress={card.start}
          />
        ) : null}
        {card.complete ? (
          <Button
            size="small"
            label={TASK_ACTION_LABELS.complete}
            unmet={card.unmet}
            pending={card.pending}
            onPress={card.complete}
          />
        ) : null}
        {card.confirm ? (
          <Button
            size="small"
            label={TASK_ACTION_LABELS.confirm}
            unmet={card.unmet}
            pending={card.pending}
            onPress={card.confirm}
          />
        ) : null}
        {card.onPage ? (
          <CardLink
            label={CHAT_CARD_WORDS.openTask}
            onPress={() =>
              openBodyLink(recordMentionToken("task", payload.task_id))
            }
          />
        ) : null}
      </View>
    </ChatCard>
  );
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
