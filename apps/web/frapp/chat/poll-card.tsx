"use client";

import { useId, useRef } from "react";
import { pollCardFacts, pollCardType } from "@repo/chat-core/card-lines";
import {
  castPollVote,
  isMultiChoicePoll,
  pollCardVoting,
  pollOptionPercent,
  POLL_VOTE_ACTION_TYPE,
  type PendingPollPicks,
  type PollPayload,
} from "@repo/chat-core/polls";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS } from "@repo/validation";
import {
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { ChatChoice, ChatChoices } from "@repo/ui/web/chat-choice";
import { LinkButton } from "@repo/ui/web/link-button";
import { useChapterModules } from "./chapter-modules";
import type { RowKit } from "./row-kit";

/**
 * A poll in a conversation (R6Cards): the question, one row per option with
 * its mark, its count and its share as a bar, and under them how
 * many of the conversation voted and when it closes. Pressing an option
 * votes for it, or on a poll that takes more than one, adds or takes it
 * back.
 *
 * As today's card: a vote isn't drawn ahead of the server, which answers
 * with the row (`useChatChannel().act`), and two quick presses on a
 * multi-choice poll build on each other (`castPollVote`). Nobody votes on a
 * closed poll, a message still sending, or while Polls is off for the
 * chapter (or not yet known to be on), which says why under the options.
 * Each option leads with its mark (#8070): round on a poll that takes one
 * pick, square on one that takes any, ticked once picked, and the type line
 * says "Poll · Pick any" on the second while it is open (closed, the facts
 * line says more than one choice was allowed). The options are a radio group or a
 * group of checkboxes named by the question, so a screen reader hears which
 * poll an option belongs to and whether it is picked. Each option stays its
 * own tab stop, with no arrow keys between them, because a press is a vote.
 * Closing one early is a row in the message's menu (#6804), as R6Menu keeps
 * the rest there.
 */
export function PollCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: PollPayload;
  kit: RowKit;
}) {
  const now = useNow();
  const { pollsGate: gate, retry } = useChapterModules();
  // Two quick presses on a multi-choice poll, before the first is answered.
  const pending = useRef<PendingPollPicks | null>(null);
  const reasonId = useId();
  const questionId = useId();

  const act = kit.act;
  const { tally, canVote, reason } = pollCardVoting({
    message,
    payload,
    viewerId: kit.viewerId,
    gate,
    now,
    canAnswer: act !== null,
  });
  const mine = new Set(tally.myVotes);
  const pick = isMultiChoicePoll(payload) ? "any" : "one";

  return (
    <ChatCard>
      <CardType>{pollCardType(payload, now)}</CardType>
      <CardTitle id={questionId} text={payload.question} />
      <ChatChoices pick={pick} titledBy={questionId}>
        {payload.options.map((option) => {
          const count = tally.byOption[option.id] ?? 0;
          const share = pollOptionPercent(payload, tally, option.id);
          return (
            <ChatChoice
              key={option.id}
              pick={pick}
              label={option.label}
              count={CHAT_CARD_WORDS.tally(count, share)}
              share={share / 100}
              held={mine.has(option.id)}
              off={!canVote}
              says={CHAT_CARD_WORDS.option(option.label, count, share)}
              toldBy={reason ? reasonId : undefined}
              onClick={() =>
                act?.(
                  message,
                  POLL_VOTE_ACTION_TYPE,
                  castPollVote(payload, tally.myVotes, pending, option.id),
                )
              }
            />
          );
        })}
      </ChatChoices>
      <CardLine>
        {pollCardFacts(payload, tally, kit.readerIds?.length ?? null, now)}
      </CardLine>
      {reason ? (
        <CardLine over="near">
          <span id={reasonId}>{reason}</span>
          {gate === "error" ? (
            <>
              {" "}
              <LinkButton
                label={CHAT_CARD_WORDS.retry}
                size="meta"
                onClick={retry}
              />
            </>
          ) : null}
        </CardLine>
      ) : null}
    </ChatCard>
  );
}
