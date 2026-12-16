import { useRef } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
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
import { color, radius, space, text } from "../theme";
import { ChoiceMark } from "../ui/choice-mark";
import { emojiText } from "../ui/emoji";
import { LinkButton } from "../ui/section-header";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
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
 * press-and-hold sheet (step 4b; web's menu row is #6804).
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
  // The label's line grows with the system's text size, so the slot that
  // centres each mark on that line grows with it (web's `h-lh` follows it).
  const { fontScale } = useWindowDimensions();
  const markSlot = { height: LABEL_LINE * fontScale };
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
  const multi = isMultiChoicePoll(payload);

  return (
    <CardShell>
      <CardType>{pollCardType(payload, now)}</CardType>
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
              accessibilityRole={multi ? "checkbox" : "radio"}
              accessibilityLabel={CHAT_CARD_WORDS.option(
                option.label,
                count,
                share,
              )}
              accessibilityHint={payload.question}
              accessibilityState={{ checked: picked, disabled: !canVote }}
              disabled={!canVote}
              onPress={() =>
                act?.(
                  message,
                  POLL_VOTE_ACTION_TYPE,
                  castPollVote(payload, tally.myVotes, pending, option.id),
                )
              }
              style={({ pressed }) => [
                styles.option,
                pressed && styles.optionPressed,
              ]}
            >
              <View style={styles.optionLine}>
                {/* The mark sits on the label's first line, however it wraps. */}
                <View style={[styles.markSlot, markSlot]}>
                  <ChoiceMark
                    shape={multi ? "square" : "round"}
                    checked={picked}
                    disabled={!canVote}
                  />
                </View>
                <Text style={[styles.label, picked && styles.labelPicked]}>
                  {emojiText(option.label, "label")}
                </Text>
                <Text style={styles.count}>
                  {CHAT_CARD_WORDS.tally(count, share)}
                </Text>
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

// One line of an option's label at the default text size.
const LABEL_LINE = text("label").lineHeight ?? 0;

const styles = StyleSheet.create({
  // Each option is a padded row pulled out by a margin as wide as its
  // padding, so its text lines up with the question while a press has room
  // to show. The rows touch and this margin gives back the padding, so
  // nothing on the card moves. Web's rows are the same.
  options: { marginVertical: space[1.5] },
  option: {
    gap: space[1],
    marginHorizontal: -space[2],
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: radius.chip,
  },
  // A press fills the row faintly, as web's hover and press do (Paul,
  // 2026-12-07); the fill is see-through, so the bar's track still shows.
  optionPressed: { backgroundColor: color.fillActive },
  optionLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2.5],
  },
  // As tall as one line of the label (its height is set from the text
  // size above), so the mark centres on the label's first line.
  markSlot: { justifyContent: "center" },
  label: { ...text("label"), color: color.text, flex: 1, minWidth: 0 },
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
