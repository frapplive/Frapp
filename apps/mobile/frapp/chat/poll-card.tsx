import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isCardClosed } from "@repo/chat-core/card-closing";
import { pollCardFacts } from "@repo/chat-core/card-lines";
import {
  castPollVote,
  pollOptionPercent,
  pollsGateReason,
  POLL_VOTE_ACTION_TYPE,
  tallyPollVotes,
  type PendingPollPicks,
  type PollPayload,
} from "@repo/chat-core/polls";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { color, radius, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { LinkButton } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { usePollsGate } from "./chapter-modules";
import type { RowKit } from "./row-kit";

/**
 * A poll in a conversation (R6Cards), web's `PollCard` on the phone: the
 * question, one row per option with its count and its share as a bar, your
 * pick checked, and under them how many of the conversation voted and when
 * it closes. A tap on an option votes for it, or on a poll that takes more
 * than one, adds or takes it back.
 *
 * As web's: a vote isn't drawn ahead of the server, which answers with the
 * row (`useChatChannel().act`), and two quick taps on a multi-choice poll
 * build on each other (`castPollVote`). Nobody votes on a closed poll, a
 * message still sending, or while Polls is off for the chapter (or not yet
 * known to be on), which says why under the options. Each option's label
 * names its poll's question, so a screen reader hears which poll it is in.
 * Closing one early is a row in the message's menu (#6804).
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

  const tally = tallyPollVotes(message, payload.options, kit.viewerId);
  const closed = isCardClosed(payload, now);
  const confirmed = message._status === "confirmed";
  const act = kit.act;
  const canVote =
    confirmed && !closed && !!kit.viewerId && gate === "on" && act !== null;
  const reason = pollsGateReason(gate, {
    isClosed: closed,
    isConfirmed: confirmed,
  });
  const mine = new Set(tally.myVotes);

  return (
    <CardShell>
      <CardType>{CHAT_CARD_WORDS.poll}</CardType>
      <CardTitle text={payload.question} />
      <View style={styles.options}>
        {payload.options.map((option) => {
          const count = tally.byOption[option.id] ?? 0;
          const picked = mine.has(option.id);
          const share = pollOptionPercent(payload, tally, option.id);
          return (
            <Pressable
              key={option.id}
              testID="poll-option"
              accessibilityRole="button"
              accessibilityLabel={CHAT_CARD_WORDS.option(option.label, count)}
              accessibilityHint={reason ?? payload.question}
              accessibilityState={{ selected: picked, disabled: !canVote }}
              disabled={!canVote}
              onPress={() =>
                act?.(
                  message,
                  POLL_VOTE_ACTION_TYPE,
                  castPollVote(payload, tally.myVotes, pending, option.id),
                )
              }
              style={styles.option}
            >
              <View style={styles.optionLine}>
                <View style={styles.optionLabel}>
                  <Text style={[styles.label, picked && styles.labelPicked]}>
                    {emojiText(option.label, "label")}
                  </Text>
                  {picked ? <Symbol name="check" size="small" /> : null}
                </View>
                <Text style={styles.count}>{count}</Text>
              </View>
              <View style={styles.track}>
                <View
                  testID={picked ? "poll-bar-mine" : "poll-bar"}
                  style={[
                    styles.fill,
                    picked ? styles.fillMine : styles.fillOther,
                    { width: `${share}%` },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
      <CardLine>{pollCardFacts(payload, tally, kit.memberCount, now)}</CardLine>
      {reason ? (
        <View style={styles.reason}>
          <CardLine style={styles.reasonLine}>{reason}</CardLine>
          {gate === "error" ? (
            <LinkButton
              size="meta"
              label={CHAT_CARD_WORDS.retry}
              onPress={retry}
            />
          ) : null}
        </View>
      ) : null}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  options: { marginVertical: space[2.5], gap: space[2] },
  option: { gap: space[1] },
  optionLine: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  optionLabel: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  label: { ...text("label"), color: color.text, flexShrink: 1 },
  labelPicked: text("label", "semibold"),
  count: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: space[1],
    overflow: "hidden",
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  fill: { height: "100%", borderRadius: radius.bar },
  // Your pick fills solid, the rest at half strength (R6Cards).
  fillMine: { backgroundColor: color.text },
  fillOther: { backgroundColor: color.controlMark },
  reason: {
    marginTop: space[1],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: space[1.5],
  },
  reasonLine: { flexShrink: 1 },
});
