import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  canAnswerFindTime,
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  findTimeCountsLine,
  findTimeEyebrow,
  findTimeFooter,
  findTimeLeadLine,
  findTimeNamesLine,
  findTimeOptionLabel,
  findTimeZoneLine,
  scheduledFindTimeOption,
  tallyFindTime,
  VIEW_SCHEDULED_EVENT_LABEL,
  type FindTimeAnswer,
  type FindTimePayload,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { color, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import {
  CardLine,
  CardLink,
  CardShell,
  CardTitle,
  CardType,
} from "../ui/message-card";
import { Choice, type SegmentOption } from "../ui/segments";
import { MORE_CARD_WORDS } from "./card-words";
import { openBodyLink } from "./open-link";
import type { RowKit } from "./row-kit";

/** What holding each answer means, as a `Choice` tints it. */
const ANSWER_TONE = {
  yes: "ok",
  maybe: "warn",
  no: "plain",
} as const satisfies Record<FindTimeAnswer, SegmentOption<string>["tone"]>;

/**
 * A Find a time card in a conversation (`kind: "find_time"`, #6335), today's
 * phone card in the new look (R6Cards): an officer proposes a few start times
 * for one event and every member answers Yes, If needed or No for each, as a
 * Doodle or a Calendly meeting poll asks, with who answered what named under
 * each time. Each time is a row: its label in the viewer's own time zone,
 * its counts, and the three answers as a `Choice`, the viewer's own held. A
 * second tap on the held answer takes it back.
 *
 * Reading, counting, the words and the answers a tap sends are
 * `@repo/chat-core/find-times`, today's cards' own rules. An answer isn't
 * drawn ahead of the server (`kit.act`, `action_type: "availability"`, the
 * viewer's whole map each time, `castAvailability`). A scheduled card names
 * its time and opens its event (View event).
 *
 * Not here yet: Schedule, which opens New event filled in from a time and
 * links the event it makes (it waits for the new tree's event form to take
 * a template), and Close, which waits for its row in the press-and-hold
 * sheet (`message-menu.ts`).
 */
export function FindTimeCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: FindTimePayload;
  kit: RowKit;
}) {
  const now = useNow();
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const { viewerId, act } = kit;
  const tally = tallyFindTime(message, payload, viewerId);
  const canAnswer =
    !!viewerId && act !== null && canAnswerFindTime(message, payload, now);
  const scheduled = scheduledFindTimeOption(payload);
  const lead = findTimeLeadLine(payload, tally);
  const nameOf = (userId: string) =>
    kit.nameOf(userId) || MORE_CARD_WORDS.aMember;

  const answer = (optionId: string, value: FindTimeAnswer) => {
    if (!canAnswer) return;
    act(
      message,
      FIND_TIME_ACTION_TYPE,
      castAvailability(tally, pending, optionId, value),
    );
  };

  return (
    <CardShell>
      <CardType>{findTimeEyebrow(payload, now)}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine>{emojiText(payload.note, "meta")}</CardLine>
      ) : null}
      {lead ? <Text style={styles.lead}>{lead}</Text> : null}
      <CardLine>{findTimeZoneLine(now)}</CardLine>
      <View style={styles.options}>
        {payload.options.map((option) => {
          const label = findTimeOptionLabel(option, payload, now);
          const counts = tally.byOption[option.id];
          const isScheduled = scheduled?.id === option.id;
          return (
            <View
              key={option.id}
              testID="find-time-option"
              style={styles.option}
            >
              <Text style={styles.time}>{label}</Text>
              <CardLine>
                {isScheduled
                  ? CHAT_CARD_WORDS.typed(
                      MORE_CARD_WORDS.scheduled,
                      findTimeCountsLine(counts),
                    )
                  : findTimeCountsLine(counts)}
              </CardLine>
              <Choice
                label={label}
                clearable
                value={tally.mine[option.id] ?? null}
                onChange={(value) => answer(option.id, value)}
                options={FIND_TIME_ANSWERS.map((value) => ({
                  value,
                  label: FIND_TIME_ANSWER_LABELS[value],
                  tone: ANSWER_TONE[value],
                  disabled: !canAnswer,
                }))}
              />
              {FIND_TIME_ANSWERS.map((value) => {
                const who = counts?.[value] ?? [];
                if (who.length === 0) return null;
                return (
                  <Text key={value} numberOfLines={2} style={styles.names}>
                    <Text style={styles.namesLead}>
                      {FIND_TIME_ANSWER_LABELS[value]}:{" "}
                    </Text>
                    {findTimeNamesLine(who, viewerId, nameOf)}
                  </Text>
                );
              })}
            </View>
          );
        })}
      </View>
      <CardLine>{findTimeFooter(payload, tally, now)}</CardLine>
      {scheduled && payload.event_id ? (
        <View style={styles.link}>
          <CardLink
            label={VIEW_SCHEDULED_EVENT_LABEL}
            onPress={() =>
              openBodyLink(recordMentionToken("event", payload.event_id!))
            }
          />
        </View>
      ) : null}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  lead: { ...text("meta"), color: color.text, marginTop: space[1] },
  options: { marginVertical: space[2], gap: space[3] },
  option: { gap: space[1.5] },
  time: { ...text("label", "semibold"), color: color.text },
  names: { ...text("meta"), color: color.textMuted },
  namesLead: { ...text("meta", "semibold"), color: color.textMuted },
  link: { flexDirection: "row" },
});
