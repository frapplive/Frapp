"use client";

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
import { CHAT_HINT_COPY, eventWebHref } from "@repo/validation";
import { AskAnswerCards } from "../ask/ask-card";
import { MessageLine } from "@repo/ui/web/message-line";

/**
 * The hint under a message its sender just sent (#6299, #7870;
 * `spec/behavior/ai.md` § Hints on your own message), as today's chat draws
 * it: one quiet line under the message with the event's or the task's
 * symbol, one fact, one action and a dismiss. Only the sender's own row
 * draws it, on the device that sent it, and it goes once the message is
 * deleted or edited. "Make it an event" draws Ask's own card in its place,
 * so making the event is Ask's Create event.
 *
 * Comparable: Gmail's "Add to calendar" on a date it found, iMessage's
 * underlined dates, Slack's "Only visible to you" lines.
 */
export function ChatHintLine({
  messageId,
  stale,
  own,
}: {
  messageId: string;
  /** Deleted or edited since it was sent: what the hint read is gone. */
  stale: boolean;
  /** Under the viewer's own bubble. */
  own: boolean;
}) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest.
  const state = useChatHint(messageId);
  return state && !stale ? (
    <HintLine messageId={messageId} state={state} own={own} />
  ) : null;
}

function HintLine({
  messageId,
  state,
  own,
}: {
  messageId: string;
  state: ChatHintState;
  own: boolean;
}) {
  const dismiss = useDismissChatHint();
  const open = useOpenChatHint();
  const now = useNowDate();
  const { hint } = state;

  if (hint.status === "proposed" && state.open) {
    const id = hint.suggestion.id;
    const ended: Record<string, AskCardEnd> = state.end
      ? { [id]: state.end as AskCardEnd }
      : {};
    return (
      <div className="fr:mt-1.5 fr:w-full fr:max-w-pane-narrow">
        <AskAnswerCards
          ids={[id]}
          ended={ended}
          onEnded={(_id, end) => endChatHint(messageId, end)}
        />
      </div>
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
      ? [{ label: CHAT_HINT_COPY.openEvent, href: eventWebHref(hint.event.id) }]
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
