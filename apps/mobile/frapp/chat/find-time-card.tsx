import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  FIND_TIME_CARD_WORDS,
  findTimeCardView,
  findTimeNames,
  type FindTimeAsk,
  type FindTimeRow,
} from "@repo/chat-core/find-time-card";
import {
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  type FindTimeAnswer,
  type FindTimePayload,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import {
  can,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  MORE_CARD_WORDS,
  recordMentionToken,
} from "@repo/validation";
import { AnswerMark } from "@repo/ui/phone/answer-mark";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { selectionHaptic } from "@/lib/haptics";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { pressTag } from "../ui/press-name";
import { ProgressBar } from "../ui/progress";
import { LinkButton } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { openBodyLink } from "./open-link";
import type { RowKit } from "./row-kit";

/**
 * A Find a time card in a conversation (`kind: "find_time"`, #6335, #9181),
 * web's `FindTimeCard` on the phone: a row per proposed time, each with Yes,
 * If needed and No beside it, how many said each as a line and a bar, and
 * who said what when the time is tapped. A second tap on an answer takes it
 * back, and an answer isn't drawn ahead of the server (`kit.act`).
 *
 * Once answers are in (everyone here has answered, or it closed) the card
 * becomes its event, or asks whoever posted it to make one: the time that
 * won, or a pick between the times that tied. Everything it says is
 * `findTimeCardView`, one with web's; making the event by hand pushes New
 * event filled in (`kit.scheduleFindTime`). Closing it early is the
 * press-and-hold sheet's Close Find a time (`closableCardKind`).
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
  const { act, viewerId, readerIds } = kit;
  const permissions = useMyPermissions().data?.permissions;
  // The last tap, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const schedule = kit.scheduleFindTime ?? null;
  const view = findTimeCardView({
    message,
    payload,
    viewerId,
    readerIds,
    canAct: act !== null,
    canManageChannels: can("channels:manage", permissions),
    canCreateEvents:
      schedule !== null && canAll(EVENT_CREATE_PERMISSIONS, permissions),
    now,
  });
  const make = (optionId: string) => schedule?.(message, optionId);

  if (view.made) {
    const { eventId, when, counts } = view.made;
    return (
      <ChatCard>
        <CardType>{view.type}</CardType>
        <CardTitle text={payload.title} />
        <CardLine style={styles.when}>{when}</CardLine>
        {counts ? <CardLine>{counts}</CardLine> : null}
        <View style={styles.link}>
          <CardLink
            label={FIND_TIME_CARD_WORDS.viewEvent}
            onPress={() => openBodyLink(recordMentionToken("event", eventId))}
          />
        </View>
      </ChatCard>
    );
  }

  return (
    <ChatCard>
      <CardType>{view.type}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine>{emojiText(payload.note, "meta")}</CardLine>
      ) : null}
      <View style={styles.head}>
        <CardLine style={styles.facts}>{view.facts}</CardLine>
        {/* Each button says its own answer to a screen reader. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.answers}
        >
          {FIND_TIME_ANSWERS.map((answer) => (
            <View key={answer} style={styles.heading}>
              <View style={styles.headingSpill}>
                <Text
                  numberOfLines={1}
                  // Past this the three headings would run into each other.
                  maxFontSizeMultiplier={HEADING_MAX_SCALE}
                  style={styles.headingWords}
                >
                  {FIND_TIME_ANSWER_LABELS[answer]}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.rows}>
        {view.rows.map((row, index) => (
          <TimeRow
            key={row.id}
            row={row}
            first={index === 0}
            canAnswer={view.canAnswer}
            onAnswer={(answer) =>
              act?.(
                message,
                FIND_TIME_ACTION_TYPE,
                castAvailability(view.tally, pending, row.id, answer),
              )
            }
            names={() =>
              findTimeNames(
                view,
                row.id,
                readerIds,
                viewerId,
                (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
              )
            }
            makeLabel={view.makeLabel}
            onMake={() => make(row.id)}
          />
        ))}
      </View>
      <CardLine style={styles.footer}>{view.footer}</CardLine>
      {view.ask ? <Ask ask={view.ask} onMake={make} /> : null}
    </ChatCard>
  );
}

/** One proposed time: what was said to it, and the viewer's own answer. */
function TimeRow({
  row,
  first,
  canAnswer,
  onAnswer,
  names,
  makeLabel,
  onMake,
}: {
  row: FindTimeRow;
  first: boolean;
  canAnswer: boolean;
  onAnswer: (answer: FindTimeAnswer) => void;
  /** Read once the row is open. */
  names: () => ReturnType<typeof findTimeNames>;
  makeLabel: string | null;
  onMake: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View testID="find-time-option" style={[styles.row, !first && styles.rule]}>
      <View style={styles.rowLine}>
        <Pressable
          {...pressTag("find-time-card: time")}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}, ${row.counts}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [styles.time, pressed && styles.pressed]}
        >
          <Text style={styles.day}>{row.day}</Text>
          {/* The chevron is on this line, so "Wednesday, December 30" fits. */}
          <View style={styles.countsLine}>
            <CardLine style={styles.counts}>
              <Text style={styles.clock}>{row.time}</Text> · {row.counts}
            </CardLine>
            <Symbol
              name={open ? "collapse" : "expand"}
              size="small"
              tint={color.textFaint}
            />
          </View>
          <View style={styles.bar}>
            <ProgressBar
              share={row.yesShare}
              fill={color.ok}
              then={{ share: row.maybeShare, fill: color.warn }}
            />
          </View>
        </Pressable>
        <View style={styles.answers}>
          {FIND_TIME_ANSWERS.map((answer) => {
            const mine = row.mine === answer;
            return (
              <Pressable
                key={answer}
                {...pressTag("find-time-card: answer")}
                accessibilityRole="button"
                accessibilityLabel={FIND_TIME_CARD_WORDS.answerFor(
                  answer,
                  row.label,
                )}
                accessibilityState={{ selected: mine, disabled: !canAnswer }}
                disabled={!canAnswer}
                hitSlop={ANSWER_REACH}
                onPress={() => {
                  selectionHaptic();
                  onAnswer(answer);
                }}
                style={({ pressed }) => [
                  styles.answer,
                  pressed && styles.pressed,
                ]}
              >
                <AnswerMark answer={answer} held={mine} off={!canAnswer} />
              </Pressable>
            );
          })}
        </View>
      </View>
      {open ? (
        <View style={styles.said}>
          {names().map(({ label, names: who }) => (
            <CardLine key={label}>
              <Text style={styles.saidLead}>{label}:</Text>{" "}
              {emojiText(who, "meta")}
            </CardLine>
          ))}
          {makeLabel ? (
            <View style={styles.make}>
              <LinkButton
                size="meta"
                track="find-time-card: make"
                label={makeLabel}
                onPress={onMake}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** What whoever posted it is asked once answers are in. */
function Ask({
  ask,
  onMake,
}: {
  ask: FindTimeAsk;
  onMake: (optionId: string) => void;
}) {
  return (
    <View style={styles.ask}>
      {ask.kind === "make" ? (
        <Button
          variant="main"
          size="small"
          label={FIND_TIME_CARD_WORDS.make}
          onPress={() => onMake(ask.optionId)}
        />
      ) : (
        ask.times.map(({ optionId, label }) => (
          <Button
            key={optionId}
            size="small"
            track="find-time-card: pick"
            label={label}
            accessibilityLabel={FIND_TIME_CARD_WORDS.makeAt(label)}
            onPress={() => onMake(optionId)}
          />
        ))
      )}
    </View>
  );
}

const HEADING_MAX_SCALE = 1.2;

/** The gap between two answers, shared out as reach so none is dead. */
const ANSWER_GAP = space[2];
const ANSWER_REACH = touchReach(size.controlSmall, {
  sideways: ANSWER_GAP / 2,
});

const styles = StyleSheet.create({
  when: { color: color.text, marginTop: space[1] },
  link: { flexDirection: "row", marginTop: space[2] },
  head: { flexDirection: "row", alignItems: "flex-end", gap: space[2.5] },
  facts: { flex: 1, minWidth: 0 },
  answers: { flexDirection: "row", gap: ANSWER_GAP },
  // Centred over its button; "If needed" is wider than one.
  heading: { width: size.controlSmall },
  headingSpill: { marginHorizontal: -space[3], alignItems: "center" },
  headingWords: { ...text("caption", "regular"), color: color.textMuted },
  rows: { marginTop: space[1.5] },
  row: { paddingVertical: space[1] },
  rule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  rowLine: { flexDirection: "row", alignItems: "center", gap: space[1] },
  // Pulled out by its own padding, so the day lines up with the title while
  // a press has room to show, as a poll's options are.
  time: {
    flex: 1,
    minWidth: 0,
    marginLeft: -space[2],
    paddingLeft: space[2],
    paddingRight: space[1],
    paddingVertical: space[1],
    borderRadius: radius.chip,
  },
  pressed: { backgroundColor: color.fillActive },
  day: { ...text("label", "semibold"), color: color.text },
  countsLine: { flexDirection: "row", alignItems: "center", gap: space[1] },
  counts: { flexShrink: 1 },
  clock: { color: color.text },
  bar: { marginTop: space[1] },
  answer: { borderRadius: radius.full },
  said: { gap: space[1], paddingTop: space[1], paddingBottom: space[1.5] },
  saidLead: text("meta", "semibold"),
  make: { flexDirection: "row", marginTop: space[1] },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    paddingTop: space[2],
  },
  ask: { alignItems: "flex-start", gap: space[2], marginTop: space[2.5] },
});
