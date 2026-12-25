import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMyPermissions } from "@repo/hooks";
import { existingTaskLine } from "@repo/hooks/similar-tasks";
import {
  suggestedTaskFormWho,
  useSuggestedTaskCard,
  type SuggestedTaskCard as Card,
  type SuggestedTaskOutcome,
  type SuggestionKind,
} from "@repo/hooks/suggested-task-card";
import {
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  MINUTES_DRAFT_COPY,
  SIMILAR_TASK_COPY,
  SUGGESTION_KIND_COPY,
  can,
  meetingDayLabel,
} from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { MoreMenu } from "../ui/menu";
import { DateField, TimeField } from "../ui/date-field";
import { HoverWord } from "../ui/hover-word";
import { SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { Symbol } from "../ui/symbol";
import { errorToast, toast, toastLine } from "../ui/toast";
import { asRoute } from "@/lib/href";
import { eventPath, suggestionEventPath, taskPath } from "../shell/places";
import { ReportAnswerSheet } from "../ask/report-answer-sheet";
import { ActionItemWhoChip } from "./action-item-who";
import {
  handSuggestionEvent,
  type SuggestionChange,
} from "./suggestion-change";

export type { SuggestionChange } from "./suggestion-change";

const KIND = SUGGESTION_KIND_COPY;
type OpenTarget = { kind: "task" | "event"; id: string };

/** Says what a press on the card came to, with Open when it made or named something. */
function say(
  outcome: SuggestedTaskOutcome | null,
  open?: (target: OpenTarget) => void,
) {
  if (!outcome) return;
  if (!outcome.ok) {
    errorToast({
      line: toastLine(outcome.line, outcome.detail),
      track: "suggested-task-card: toast line",
    });
    return;
  }
  const target = outcome.open;
  toast({
    line: outcome.line,
    track: "suggested-task-card: outcome line",
    ...(target && open
      ? { action: { label: KIND.open, onAction: () => open(target) } }
      : {}),
  });
}

/**
 * A suggested task at the top of posted minutes on the phone (cutover 3B7,
 * #7289; `spec/behavior/meetings.md` § Suggested tasks; R7Phones), web's
 * `suggested-task-card.tsx` with its words in its order: one at a time,
 * "1 of 3" with previous and next, the title and the item's context with a
 * Task / Event switch beside them (#8159), which starts on Event for a line
 * the minutes wrote as an event.
 *
 * - **Task:** who and when, Create task, and ⋯ with Change before creating,
 *   Add to next meeting's agenda and Dismiss. Who and when are
 *   `useSuggestedTaskCard`'s (`@repo/hooks/suggested-task-card`): several
 *   members by name, "Everyone invited", and Frapp's guess dashed only where
 *   the minutes named nobody. Each chip opens its own picker under itself
 *   (#7976); ⋯ Change before creating opens the task form (`onChange`).
 * - **Event:** a calendar glyph before the event's name, Day, Time and
 *   Who's coming, and Create event, which pushes New event filled in
 *   (`handSuggestionEvent`); once it is made the suggestion is that event.
 * - **A look-alike** is one quiet row: the open task, or that day's event,
 *   with Same task or Same event.
 *
 * Report this opens `../ask/report-answer-sheet.tsx` for a member who may use
 * Frapp Intelligence, and goes from the menu once sent.
 */
export function SuggestedTaskCard({
  meeting,
  onChangeFirst,
}: {
  meeting: { id: string; event_start_time: string };
  /** Change before creating: the screen opens the task form on it. */
  onChangeFirst: (change: SuggestionChange) => void;
}) {
  const card = useSuggestedTaskCard(meeting);
  // With nothing waiting, or for someone who can't create them: nothing.
  if (!card) return null;
  return (
    <CardView
      card={card}
      onChange={() =>
        onChangeFirst({
          seed: {
            title: card.title,
            description: card.item.task.description ?? null,
            // Everyone invited or a set opens kept, until a pick replaces it.
            ...suggestedTaskFormWho(card.who),
            due: card.due,
          },
          create: card.createWith,
        })
      }
    />
  );
}

function CardView({ card, onChange }: { card: Card; onChange: () => void }) {
  const router = useRouter();
  const position = AI_SUGGESTION_COPY.position(card.at + 1, card.count);
  const open = (target: OpenTarget) =>
    router.push(
      asRoute(
        target.kind === "task" ? taskPath(target.id) : eventPath(target.id),
      ),
    );
  const createEvent = () => {
    // No link back: the phone's New event is pushed over these minutes,
    // and Back comes to them.
    handSuggestionEvent({
      seed: card.eventSeed(null),
      onCreated: (eventId, name) =>
        void card
          .madeEvent(eventId, name)
          .then((outcome) => say(outcome, open)),
    });
    router.push(asRoute(suggestionEventPath()));
  };
  const event = card.kind === "event";
  return (
    <View>
      <SectionHeader
        title={AI_SUGGESTION_COPY.heading}
        count={card.count}
        action={
          card.count > 1 ? (
            <View style={styles.pager}>
              <Text accessibilityLiveRegion="polite" style={styles.position}>
                {position}
              </Text>
              <IconButton
                symbol="back"
                size="small"
                label={AI_SUGGESTION_COPY.previous}
                onPress={() => card.previous?.()}
              />
              <IconButton
                symbol="open"
                size="small"
                label={AI_SUGGESTION_COPY.next}
                onPress={() => card.next?.()}
              />
            </View>
          ) : undefined
        }
      />
      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.words}>
            <View style={styles.titleLine}>
              {event ? (
                <Symbol name="calendar" size="small" tint={color.textMuted} />
              ) : null}
              <Text style={styles.title}>
                {event ? card.eventName : card.title}
              </Text>
            </View>
            {card.context ? (
              <Text numberOfLines={3} style={styles.context}>
                {card.context}
              </Text>
            ) : null}
          </View>
          <KindSwitch card={card} />
        </View>
        {card.match ? <MatchRow card={card} open={open} /> : null}
        {event ? (
          <>
            <View style={styles.chips}>
              <DateField
                size="small"
                label={card.eventDayGuessed ? KIND.suggestedDay : KIND.day}
                placeholder={KIND.day}
                value={card.eventDay}
                dashed={card.eventDayGuessed}
                onChange={card.pickEventDay}
              />
              {/* Each picks in place, as the Task side's chips do (#7976). */}
              <TimeField
                size="small"
                label={KIND.time}
                placeholder={KIND.time}
                value={card.eventTime}
                onChange={card.pickEventTime}
              />
              {/* Who's coming is the form's own to set: its default, said here. */}
              <HoverWord
                word={KIND.whoComing}
                name={`${KIND.whoComing}: ${KIND.everyone}`}
              >
                <Chip
                  label={KIND.everyone}
                  lead={<Symbol name="people" size="small" />}
                />
              </HoverWord>
            </View>
            <View style={styles.actions}>
              <Button
                variant="main"
                label={KIND.createEvent}
                pending={card.busy}
                onPress={createEvent}
              />
              <View style={styles.fill} />
              <CardMenu card={card} onChange={onChange} />
            </View>
          </>
        ) : (
          <>
            {/*
              Each chip edits only itself, right where it is (#7976; Paul,
              2026-12-14: "if somebody goes to click on Who, they want to
              edit Who, not edit the whole task"), as web's card does. Only
              ⋯ Change before creating opens the whole form.
            */}
            <View style={styles.chips}>
              <ActionItemWhoChip
                label={
                  card.whoGuessed
                    ? `${AI_SUGGESTION_COPY.who} ${AI_SUGGESTION_COPY.suggestedWho}`
                    : MINUTES_DRAFT_COPY.who(card.title)
                }
                placeholder={AI_SUGGESTION_COPY.who}
                who={card.who ?? { kind: "nobody" }}
                offerInvited={!!card.item.task.meeting_invited}
                offerSets
                dashed={card.whoGuessed}
                warn={card.flagged}
                onChange={card.pickWho}
              />
              <DateField
                size="small"
                label={
                  card.dueGuessed
                    ? `${AI_SUGGESTION_COPY.when} ${AI_SUGGESTION_COPY.suggestedDue}`
                    : MINUTES_DRAFT_COPY.due(card.title)
                }
                placeholder={AI_SUGGESTION_COPY.when}
                value={card.due}
                dashed={card.dueGuessed}
                onChange={card.pickDue}
              />
            </View>
            {card.flagged ? (
              <Text accessibilityRole="alert" style={styles.warn}>
                {AI_SUGGESTION_COPY.missingWho}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button
                variant="main"
                label={
                  card.creating
                    ? AI_SUGGESTION_COPY.accepting
                    : AI_SUGGESTION_COPY.accept
                }
                pending={card.busy}
                onPress={() => void card.create().then((o) => say(o))}
              />
              <View style={styles.fill} />
              <CardMenu card={card} onChange={onChange} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

/**
 * Task / Event: the held segment is the held surface with the text colour,
 * never the accent. Event is greyed, and a tap says why, for an officer who
 * can't make events.
 */
function KindSwitch({ card }: { card: Card }) {
  const choice = (
    <Choice<SuggestionKind>
      track="suggested-task-card: switch label"
      size="small"
      label={KIND.switchLabel(card.title)}
      value={card.kind}
      onChange={card.setKind}
      options={[
        { value: "task", label: KIND.task },
        { value: "event", label: KIND.event, disabled: !card.canEvent },
      ]}
    />
  );
  return card.canEvent ? (
    choice
  ) : (
    <HoverWord word={KIND.eventNotAllowed}>{choice}</HoverWord>
  );
}

/**
 * The look-alike (#5562, #8159) as one recessed row: a duplicate glyph, the
 * task's or event's title, which opens it, where it stands, and Same task
 * or Same event.
 */
function MatchRow({
  card,
  open,
}: {
  card: Card;
  open: (target: OpenTarget) => void;
}) {
  const match = card.match!;
  const target: OpenTarget =
    match.kind === "task"
      ? { kind: "task", id: match.task.id }
      : { kind: "event", id: match.event.id };
  const title = match.kind === "task" ? match.task.title : match.event.name;
  const meta =
    match.kind === "task"
      ? existingTaskLine(match.task)
      : meetingDayLabel(match.event.start_time);
  return (
    <View style={styles.match}>
      <HoverWord word={SIMILAR_TASK_COPY.possibleMatch}>
        <Symbol name="duplicate" size="small" tint={color.textMuted} />
      </HoverWord>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={title}
        onPress={() => open(target)}
        style={styles.matchWords}
      >
        <Text numberOfLines={1} style={styles.matchTitle}>
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.context}>
            {meta}
          </Text>
        ) : null}
      </Pressable>
      <Button
        size="small"
        label={
          match.kind === "task"
            ? SIMILAR_TASK_COPY.sameTask
            : SIMILAR_TASK_COPY.sameEvent
        }
        pending={card.busy}
        onPress={() => void card.sameAsMatch().then((o) => say(o, open))}
      />
    </View>
  );
}

/**
 * ⋯: Change before creating (Task side only), Add to next meeting's agenda,
 * Dismiss, Report this.
 */
function CardMenu({ card, onChange }: { card: Card; onChange: () => void }) {
  const permissions = useMyPermissions().data?.permissions;
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const mayReport = can("ai:use", permissions) && !reported.has(card.item.id);
  return (
    <>
      <MoreMenu
        label={`${AI_SUGGESTION_COPY.more}: ${card.title}`}
        entries={[
          ...(card.kind === "task"
            ? [
                {
                  label: AI_SUGGESTION_COPY.change,
                  icon: "edit" as const,
                  onSelect: onChange,
                },
              ]
            : []),
          ...(card.canAgenda
            ? [
                {
                  label: AI_SUGGESTION_COPY.toAgenda,
                  icon: "addToAgenda" as const,
                  onSelect: () =>
                    void card.toAgenda().then((outcome) => {
                      if (!outcome.ok) {
                        say(outcome);
                        return;
                      }
                      toast({
                        line: outcome.detail
                          ? `${outcome.line}. ${outcome.detail}`
                          : outcome.line,
                        track: "suggested-task-card: outcome line",
                        action: {
                          label: AI_SUGGESTION_COPY.undo,
                          onAction: () =>
                            void outcome.undo().then((o) => say(o)),
                        },
                      });
                    }),
                },
              ]
            : []),
          "separator" as const,
          {
            label: AI_SUGGESTION_COPY.dismiss,
            icon: "close",
            onSelect: () => void card.dismiss().then((o) => say(o)),
          },
          ...(mayReport
            ? [
                {
                  label: AI_REPORT_COPY.action,
                  icon: "report" as const,
                  onSelect: () => setReporting(card.item.id),
                },
              ]
            : []),
        ]}
      />
      {reporting ? (
        <ReportAnswerSheet
          askId={reporting}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => setReporting(null)}
          onReported={() => setReported((now) => new Set(now).add(reporting))}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: "row", alignItems: "center", gap: space[1] },
  position: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[2],
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  words: { flex: 1, minWidth: 0, gap: space[0.5] },
  titleLine: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  title: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  context: { ...text("meta"), color: color.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  warn: { ...text("meta"), color: color.warn },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fill: { flex: 1 },
  match: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.held,
    paddingHorizontal: space[2.5],
    paddingVertical: space[2],
  },
  matchWords: { flex: 1, minWidth: 0 },
  matchTitle: { ...text("label"), color: color.text },
});
