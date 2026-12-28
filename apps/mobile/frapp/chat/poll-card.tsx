import { useRef } from "react";
import { StyleSheet, View } from "react-native";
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
} from "@repo/ui/phone/chat-card";
import { ChatChoice, ChatChoices } from "@repo/ui/phone/chat-choice";
import { space } from "@repo/theme/phone";
import { LinkButton } from "@repo/ui/phone/link-button";
import { usePollsGate } from "./chapter-modules";
import type { RowKit } from "./row-kit";

/**
 * A poll in a conversation (R6Cards), web's `PollCard` on the phone: the
 * question, one row per option with its mark, its count and its share as a
 * bar, and under them how many of the conversation voted and when
 * it closes. A tap on an option votes for it, or on a poll that takes more
 * than one, adds or takes it back.
 *
 * As web's: a vote isn't drawn ahead of the server, which answers with the
 * row (`useChatChannel().act`), and two quick taps on a multi-choice poll
 * build on each other (`castPollVote`). Nobody votes on a closed poll, a
 * message still sending, or while Polls is off for the chapter (or not yet
 * known to be on), which says why under the options (`pollCardVoting`,
 * one rule with web's). Each option leads with its mark (#8070): round on a
 * poll that takes one pick, square on one that takes any, ticked once
 * picked, and the type line says "Poll · Pick any" on the second while it
 * is open (closed, the facts line says more than one choice was allowed). Each
 * option is a radio or a checkbox to a screen reader, its hint the poll's
 * question so it hears which poll it is in; the reason is the line read
 * after the options. Closing one early comes with the message's
 * press-and-hold menu (step 4b; web's menu row is #6804).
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
  const { gate, retry } = usePollsGate();
  // Two quick taps on a multi-choice poll, before the first is answered.
  const pending = useRef<PendingPollPicks | null>(null);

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
      <CardTitle text={payload.question} />
      <ChatChoices pick={pick}>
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
              hint={payload.question}
              onPress={() =>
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
        <View style={styles.reason}>
          <CardLine place="gives">{reason}</CardLine>
          {gate === "error" ? (
            <LinkButton
              size="meta"
              label={CHAT_CARD_WORDS.retry}
              onPress={retry}
            />
          ) : null}
        </View>
      ) : null}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  reason: {
    marginTop: space[1],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: space[1.5],
  },
});
