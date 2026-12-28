import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  chatHintLine,
  endChatHint,
  isTaskHint,
  useDismissChatHint,
  useOpenChatHint,
  type ChatHintState,
} from "@repo/hooks/chat-hints";
import type { AskCardEnd } from "@repo/hooks/use-ask";
import { useNowDate } from "@repo/hooks/use-now";
import { CHAT_HINT_COPY } from "@repo/validation";
import { AskAnswerCards } from "../ask/ask-card";
import { eventPath } from "../shell/places";
import { space } from "@repo/theme/phone";
import { MessageLine } from "@repo/ui/phone/message-line";

/**
 * The hint under a message its sender just sent (#6299, #7870;
 * `spec/behavior/ai.md` § Hints on your own message), web's `ChatHintLine`
 * on the phone, as today's phone chat draws it: one quiet line under the
 * message with the event's or the task's symbol, one fact, one action and a
 * dismiss. Only the sender's own row draws it, on the phone that sent it.
 * "Make it an event" draws Ask's own card in its place.
 */
export function ChatHintLine({
  messageId,
  state,
  own,
}: {
  messageId: string;
  state: ChatHintState;
  /** Under the viewer's own bubble. */
  own: boolean;
}) {
  const dismiss = useDismissChatHint();
  const open = useOpenChatHint();
  const router = useRouter();
  const now = useNowDate();
  const { hint } = state;

  if (hint.status === "proposed" && state.open) {
    const id = hint.suggestion.id;
    const ended: Record<string, AskCardEnd> = state.end
      ? { [id]: state.end as AskCardEnd }
      : {};
    return (
      <View style={styles.card}>
        <AskAnswerCards
          ids={[id]}
          ended={ended}
          onEnded={(_id, done) => endChatHint(messageId, done)}
        />
      </View>
    );
  }

  const fact = chatHintLine(hint, now);
  if (!fact) return null;
  const task = isTaskHint(hint);
  const make = {
    label: task ? CHAT_HINT_COPY.makeTask : CHAT_HINT_COPY.makeEvent,
    onPress: () => open(messageId),
  };
  const weekly = {
    label: CHAT_HINT_COPY.makeWeekly,
    onPress: () => open(messageId, "weekly"),
  };
  const actions =
    hint.status !== "proposed"
      ? [
          {
            label: CHAT_HINT_COPY.openEvent,
            opens: true,
            onPress: () => router.push(eventPath(hint.event.id)),
          },
        ]
      : hint.weekly
        ? [make, weekly]
        : [make];
  return (
    <MessageLine
      symbol={task ? "task" : "event"}
      says={fact}
      spoken={CHAT_HINT_COPY.onlyYou}
      actions={actions}
      dismiss={{
        label: CHAT_HINT_COPY.dismiss,
        onPress: () => dismiss(messageId),
      }}
      own={own}
    />
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space[2], alignSelf: "stretch" },
});
