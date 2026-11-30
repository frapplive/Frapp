"use client";

import Link from "next/link";
import { CalendarDays, X } from "lucide-react";
import {
  chatHintLine,
  endChatHint,
  openChatHint,
  useChatHint,
  useDismissChatHint,
  type AskCardEnd,
  type ChatHintState,
} from "@repo/hooks";
import { CHAT_HINT_COPY } from "@repo/validation";
import { AskAnswerCards } from "@/components/ask/ask-proposal";
import { eventDeepLink } from "@/lib/events/event-links";
import { cn } from "@/lib/utils";
import { CHIP_HIT_AREA } from "./chip";

/**
 * The hint under a message its sender just sent (#6299, `spec/behavior/ai.md`
 * § Hints on your own message): one caption line in the delivery line's
 * place, with the event's glyph, one fact, one action and a dismiss. Only the
 * sender's own row draws it, and only on the device that sent it. "Make it an
 * event" draws Ask's own event card in its place, so creating the event is
 * Ask's Create event, with Edit and the ··· menu beside it.
 *
 * Comparable: Gmail and Apple Mail's "Add to calendar" on an event found in a
 * message, iMessage's underlined dates, Slack's "Only visible to you" lines.
 */
export function ChatHintLine({ messageId }: { messageId: string }) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest (the client, the card).
  const state = useChatHint(messageId);
  return state ? <HintLine messageId={messageId} state={state} /> : null;
}

function HintLine({
  messageId,
  state,
}: {
  messageId: string;
  state: ChatHintState;
}) {
  const dismiss = useDismissChatHint();
  const { hint } = state;

  if (hint.status === "proposed" && state.open) {
    const id = hint.suggestion.id;
    const ended = state.end
      ? { [id]: state.end as AskCardEnd }
      : ({} as Record<string, AskCardEnd>);
    return (
      <div className="mt-1.5 w-full max-w-md text-left">
        <AskAnswerCards
          ids={[id]}
          ended={ended}
          onEnded={(_id, end) => endChatHint(messageId, end)}
        />
      </div>
    );
  }

  const fact = chatHintLine(hint);
  if (!fact) return null;
  return (
    <p
      className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-muted-foreground"
      data-testid="chat-hint"
    >
      <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{fact}</span>
      <span className="sr-only">{CHAT_HINT_COPY.onlyYou}</span>
      {hint.status === "proposed" ? (
        <button
          type="button"
          className="font-semibold text-foreground hover:underline focus-visible:underline"
          onClick={() => openChatHint(messageId)}
        >
          {CHAT_HINT_COPY.makeEvent}
        </button>
      ) : (
        <Link
          href={eventDeepLink(hint.event.id)}
          className="font-semibold text-foreground hover:underline focus-visible:underline"
        >
          {CHAT_HINT_COPY.openEvent}
        </Link>
      )}
      <button
        type="button"
        aria-label={CHAT_HINT_COPY.dismiss}
        className={cn(
          "inline-flex h-control-chip items-center justify-center rounded-sm px-1 hover:text-foreground",
          CHIP_HIT_AREA,
        )}
        onClick={() => dismiss(messageId)}
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </p>
  );
}
