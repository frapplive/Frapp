import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  canAnswerFindTime,
  canScheduleFindTime,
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
  SCHEDULE_FIND_TIME_LABEL,
  scheduleFindTimeSpoken,
  scheduledFindTimeOption,
  tallyFindTime,
  VIEW_SCHEDULED_EVENT_LABEL,
  type FindTimeAnswer,
  type FindTimePayload,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import {
  can,
  canAll,
  CHAT_CARD_WORDS,
  EVENT_CREATE_PERMISSIONS,
  recordMentionToken,
  MORE_CARD_WORDS,
} from "@repo/validation";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, space, text } from "@repo/theme/phone";
import { emojiText } from "../ui/emoji";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { LinkButton } from "../ui/section-header";
import { Choice, type SegmentOption } from "../ui/segments";
import { useOpenFindTimeSchedule } from "./find-time-schedule";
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
 * Its organizer (its creator, or a `channels:manage` holder) whose role can
 * make events finds **Schedule** on each time until one is scheduled, open
 * or closed (`canScheduleFindTime`, today's rule): it pushes New event
 * filled in from the card and that time (`useOpenFindTimeSchedule`), and
 * once the event is made the card is linked to it, as web's does. Closing
 * it early is the press-and-hold sheet's Close Find a time
 * (`closableCardKind`).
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
  const permissions = useMyPermissions().data?.permissions;
  const openSchedule = useOpenFindTimeSchedule();
  const tally = tallyFindTime(message, payload, viewerId);
  const canAnswer =
    !!viewerId && act !== null && canAnswerFindTime(message, payload, now);
  // Linking the event is a Close-level write, which a conversation that
  // takes no answers refuses after the event is made (#5388).
  const showSchedule =
    act !== null &&
    canScheduleFindTime(
      message,
      payload,
      viewerId,
      can("channels:manage", permissions),
      canAll(EVENT_CREATE_PERMISSIONS, permissions),
    );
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
    <ChatCard>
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
              <View style={styles.timeRow}>
                <Text style={styles.time}>{label}</Text>
                {showSchedule ? (
                  <LinkButton
                    size="meta"
                    label={SCHEDULE_FIND_TIME_LABEL}
                    hint={scheduleFindTimeSpoken(label)}
                    onPress={() => openSchedule(message, option.id)}
                  />
                ) : null}
              </View>
              <CardLine>
                {isScheduled
                  ? CHAT_CARD_WORDS.typed(
                      MORE_CARD_WORDS.scheduled,
                      findTimeCountsLine(counts),
                    )
                  : findTimeCountsLine(counts)}
              </CardLine>
              <Choice
                track="find-time-card: label"
                size="small"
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
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  lead: { ...text("meta"), color: color.text, marginTop: space[1] },
  options: { marginVertical: space[2], gap: space[3] },
  option: { gap: space[1.5] },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  time: { ...text("label", "semibold"), color: color.text, flexShrink: 1 },
  names: { ...text("meta"), color: color.textMuted },
  namesLead: { ...text("meta", "semibold"), color: color.textMuted },
  link: { flexDirection: "row" },
});
