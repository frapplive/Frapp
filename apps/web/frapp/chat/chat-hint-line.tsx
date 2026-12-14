"use client";

import Link from "next/link";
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
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";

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
}: {
  messageId: string;
  /** Deleted or edited since it was sent: what the hint read is gone. */
  stale: boolean;
}) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest.
  const state = useChatHint(messageId);
  return state && !stale ? (
    <HintLine messageId={messageId} state={state} />
  ) : null;
}

/** A word action on the line: the text's own colour, bold. */
const ACTION_CLASS = cn(
  "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-semibold fr:text-text fr:no-underline fr:hover:underline",
  FOCUS_CLASS,
);

function HintLine({
  messageId,
  state,
}: {
  messageId: string;
  state: ChatHintState;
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
  const Glyph = task ? S.task : S.event;
  return (
    <div
      data-testid="chat-hint"
      className="fr:mt-0.5 fr:flex fr:flex-wrap fr:items-center fr:gap-x-2 fr:text-meta fr:text-text-muted"
    >
      <Glyph aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
      <span>{fact}</span>
      <span className="fr:sr-only">{CHAT_HINT_COPY.onlyYou}</span>
      {hint.status === "proposed" ? (
        <>
          <button
            type="button"
            className={ACTION_CLASS}
            onClick={() => open(messageId)}
          >
            {task ? CHAT_HINT_COPY.makeTask : CHAT_HINT_COPY.makeEvent}
          </button>
          {hint.weekly ? (
            <button
              type="button"
              className={ACTION_CLASS}
              onClick={() => open(messageId, "weekly")}
            >
              {CHAT_HINT_COPY.makeWeekly}
            </button>
          ) : null}
        </>
      ) : (
        <Link href={eventWebHref(hint.event.id)} className={ACTION_CLASS}>
          {CHAT_HINT_COPY.openEvent}
        </Link>
      )}
      <IconButton
        size="small"
        label={CHAT_HINT_COPY.dismiss}
        onClick={() => dismiss(messageId)}
      >
        <S.close aria-hidden="true" />
      </IconButton>
    </div>
  );
}
