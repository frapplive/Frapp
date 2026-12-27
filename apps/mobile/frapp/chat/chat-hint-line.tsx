import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  chatHintLine,
  endChatHint,
  isTaskHint,
  useChatHint,
  useDismissChatHint,
  useOpenChatHint,
  type ChatHintState,
} from "@repo/hooks/chat-hints";
import type { AskCardEnd } from "@repo/hooks/use-ask";
import { useNowDate } from "@repo/hooks/use-now";
import { CHAT_HINT_COPY } from "@repo/validation";
import { AskAnswerCards } from "../ask/ask-card";
import { eventPath } from "../shell/places";
import { color, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * The hint under a message its sender just sent (#6299, #7870;
 * `spec/behavior/ai.md` § Hints on your own message), web's `ChatHintLine`
 * on the phone, as today's phone chat draws it: one quiet line under the
 * message with the event's or the task's symbol, one fact, one action and a
 * dismiss. Only the sender's own row draws it, on the phone that sent it,
 * and it goes once the message is deleted or edited. "Make it an event"
 * draws Ask's own card in its place.
 */
export function ChatHintLine({
  messageId,
  stale,
  end = false,
}: {
  messageId: string;
  /** Deleted or edited since it was sent: what the hint read is gone. */
  stale: boolean;
  /** Under a bubble of the viewer's own, at the right edge. */
  end?: boolean;
}) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest.
  const state = useChatHint(messageId);
  return state && !stale ? (
    <HintLine messageId={messageId} state={state} end={end} />
  ) : null;
}

function HintLine({
  messageId,
  state,
  end,
}: {
  messageId: string;
  state: ChatHintState;
  end: boolean;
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
  return (
    <View style={[styles.row, end && styles.rowEnd]} testID="chat-hint">
      <Symbol
        name={task ? "task" : "event"}
        size="small"
        tint={color.textMuted}
      />
      <Text
        style={styles.fact}
        accessibilityLabel={`${fact}. ${CHAT_HINT_COPY.onlyYou}`}
      >
        {fact}
      </Text>
      {hint.status === "proposed" ? (
        <>
          <Action
            label={task ? CHAT_HINT_COPY.makeTask : CHAT_HINT_COPY.makeEvent}
            onPress={() => open(messageId)}
          />
          {hint.weekly ? (
            <Action
              label={CHAT_HINT_COPY.makeWeekly}
              onPress={() => open(messageId, "weekly")}
            />
          ) : null}
        </>
      ) : (
        <Action
          label={CHAT_HINT_COPY.openEvent}
          link
          onPress={() => router.push(eventPath(hint.event.id))}
        />
      )}
      <IconButton
        size="small"
        symbol="close"
        label={CHAT_HINT_COPY.dismiss}
        onPress={() => dismiss(messageId)}
      />
    </View>
  );
}

/** A word action on the line: the text's own colour, bold. */
function Action({
  label,
  onPress,
  link = false,
}: {
  label: string;
  onPress: () => void;
  link?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={label}
      hitSlop={{
        top: space[3],
        bottom: space[3],
        left: space[2],
        right: space[2],
      }}
      onPress={onPress}
    >
      <Text style={styles.action}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: space[2],
  },
  rowEnd: { justifyContent: "flex-end" },
  fact: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  action: { ...text("meta", "semibold"), color: color.text },
  card: { marginTop: space[2], alignSelf: "stretch" },
});
