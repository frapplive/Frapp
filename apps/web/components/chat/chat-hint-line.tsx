"use client";

import Link from "next/link";
import { CalendarDays, ListChecks, X } from "lucide-react";
import {
  chatHintLine,
  endChatHint,
  isTaskHint,
  useChatHint,
  useDismissChatHint,
  useOpenChatHint,
  useNowDate,
  type AskCardEnd,
  type ChatHintState,
} from "@repo/hooks";
import { CHAT_HINT_COPY } from "@repo/validation";
import {
  AskAnswerCards,
  AskCardEditsContext,
  type AskCardEditsStore,
} from "@/components/ask/ask-proposal";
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
export function ChatHintLine({
  messageId,
  stale,
}: {
  messageId: string;
  /** Deleted or edited since it was sent: what the hint read is gone. */
  stale: boolean;
}) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest (the client, the card).
  const state = useChatHint(messageId);
  return state && !stale ? (
    <HintLine messageId={messageId} state={state} />
  ) : null;
}

/**
 * What a hint's card changed before its row scrolled away, so it comes back
 * as it was left (#4593), as Ask's own surfaces keep theirs.
 */
const HINT_CARD_EDITS: AskCardEditsStore = new Map();

/** A text action on the line: neutral, bold, underlined on hover. */
const ACTION =
  "ml-1.5 font-semibold text-foreground hover:underline focus-visible:underline pointer-coarse:min-h-11";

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
    const ended = state.end
      ? { [id]: state.end as AskCardEnd }
      : ({} as Record<string, AskCardEnd>);
    return (
      <div className="mt-1.5 w-full max-w-md text-left">
        <AskCardEditsContext.Provider value={HINT_CARD_EDITS}>
          <AskAnswerCards
            ids={[id]}
            ended={ended}
            onEnded={(_id, end) => endChatHint(messageId, end)}
          />
        </AskCardEditsContext.Provider>
      </div>
    );
  }

  const fact = chatHintLine(hint, now);
  if (!fact) return null;
  const task = isTaskHint(hint);
  const Glyph = task ? ListChecks : CalendarDays;
  return (
    <p
      className="mt-0.5 text-caption text-muted-foreground"
      data-testid="chat-hint"
    >
      {/* One run of text, so a narrow row wraps the words, not the parts:
          the glyph stays on the fact's first line and the actions follow it. */}
      <Glyph
        className="mr-1.5 inline-block h-3 w-3 align-[-2px]"
        aria-hidden="true"
      />
      <span>{fact}</span>
      <span className="sr-only">{CHAT_HINT_COPY.onlyYou}</span>
      {hint.status === "proposed" ? (
        <>
          <button
            type="button"
            className={ACTION}
            onClick={() => open(messageId)}
          >
            {task ? CHAT_HINT_COPY.makeTask : CHAT_HINT_COPY.makeEvent}
          </button>
          {hint.weekly ? (
            <button
              type="button"
              className={ACTION}
              onClick={() => open(messageId, "weekly")}
            >
              {CHAT_HINT_COPY.makeWeekly}
            </button>
          ) : null}
        </>
      ) : (
        <Link href={eventDeepLink(hint.event.id)} className={ACTION}>
          {CHAT_HINT_COPY.openEvent}
        </Link>
      )}
      <button
        type="button"
        aria-label={CHAT_HINT_COPY.dismiss}
        className={cn(
          "ml-0.5 inline-flex h-control-chip items-center justify-center rounded-sm px-1 align-middle hover:text-foreground",
          CHIP_HIT_AREA,
        )}
        onClick={() => dismiss(messageId)}
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </p>
  );
}
