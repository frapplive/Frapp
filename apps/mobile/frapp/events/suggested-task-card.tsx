import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMemberDisplayNames, useMyPermissions } from "@repo/hooks";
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
  toastLine,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, space, text } from "@repo/theme/phone";
import { TickBox } from "@repo/ui/phone/box";
import { PressedTask, WrittenTask } from "@repo/ui/phone/task-card";
import { Offer } from "@repo/ui/phone/turn";
import { asRoute } from "@/lib/href";
import { ReportAnswerSheet } from "../ask/report-answer-sheet";
import { eventPath, suggestionEventPath, taskPath } from "../shell/places";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Chip } from "@repo/ui/phone/chip";
import { DateField } from "@repo/ui/phone/date-field";
import { TimeField } from "@repo/ui/phone/time-field";
import { AtInset } from "@repo/ui/phone/edge";
import { HoverWord } from "@repo/ui/phone/hover-word";
import { MoreMenu } from "@repo/ui/phone/menu";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Choice } from "@repo/ui/phone/segments";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { ActionItemWhoChip } from "./action-item-who";
import {
  handSuggestionEvent,
  type SuggestionChange,
} from "./suggestion-change";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/phone/face";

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
 * What Frapp would make of posted minutes, over them (#7289;
 * `spec/behavior/meetings.md` § Suggested tasks), web's
 * `suggested-task-card.tsx`: one at a time, as the task card it would be, in
 * Frapp's gold, as Frapp Intelligence offers one (`../ask/ask-card.tsx`).
 * Its buttons are under it, with a Task / Event switch (#8159), which starts
 * on Event for a line the minutes wrote as an event.
 *
 * - **Task:** who and when, Create task, and ⋯ with Change before creating,
 *   Add to next meeting's agenda, Already done and Dismiss. Who and when are
 *   `useSuggestedTaskCard`'s (`@repo/hooks/suggested-task-card`): several
 *   members by name, "Everyone invited", and Frapp's guess dashed only where
 *   the minutes named nobody. Each pill opens its own picker under itself
 *   (#7976); ⋯ Change before creating opens the task form (`onChange`).
 * - **Event:** Day, Time and Who's coming, and Create event, which pushes New
 *   event filled in (`handSuggestionEvent`); once it is made the suggestion
 *   is that event.
 * - **A look-alike** is a card under it: the open task, or that day's event,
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
    <View style={styles.section}>
      <SectionHeader
        title={AI_SUGGESTION_COPY.heading}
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
                disabled={!card.previous}
                onPress={() => card.previous?.()}
              />
              <IconButton
                symbol="open"
                size="small"
                label={AI_SUGGESTION_COPY.next}
                disabled={!card.next}
                onPress={() => card.next?.()}
              />
            </View>
          ) : undefined
        }
      />
      <AtInset style={styles.card}>
        <Offer>
          <WrittenTask
            lead={
              event ? (
                <Symbol name="calendar" size="large" tint={paper.ink} />
              ) : (
                <SuggestedWho card={card} />
              )
            }
            title={event ? card.eventName : card.title}
            line={card.context}
          >
            {event ? <EventPills card={card} /> : <TaskPills card={card} />}
          </WrittenTask>
        </Offer>
        {card.flagged && !event ? (
          <Text accessibilityRole="alert" style={styles.warn}>
            {AI_SUGGESTION_COPY.missingWho}
          </Text>
        ) : null}
        {card.match ? <Match card={card} open={open} /> : null}
        <View style={styles.actions}>
          {event ? (
            <Button
              variant="accent"
              label={KIND.createEvent}
              pending={card.busy}
              onPress={createEvent}
            />
          ) : (
            <Button
              variant="accent"
              label={
                card.creating
                  ? AI_SUGGESTION_COPY.accepting
                  : AI_SUGGESTION_COPY.accept
              }
              pending={card.busy}
              onPress={() => void card.create().then((o) => say(o))}
            />
          )}
          <View style={styles.fill} />
          {/* Its own box, so the row centres it. */}
          <View>
            <KindSwitch card={card} />
          </View>
          <CardMenu card={card} onChange={onChange} />
        </View>
      </AtInset>
    </View>
  );
}

/** Whose it would be: a face for one named member, else a box of nobody's. */
function SuggestedWho({ card: { who } }: { card: Card }) {
  const names = useMemberDisplayNames();
  const first = who?.kind === "people" ? who.userIds[0] : undefined;
  return first ? (
    <Face size="medium" {...memberFace(names, first)} />
  ) : (
    <TickBox state="free" />
  );
}

/**
 * Each pill edits only itself, right where it is (#7976; Paul, 2026-12-14:
 * "if somebody goes to click on Who, they want to edit Who, not edit the
 * whole task"). Only ⋯ Change before creating opens the whole form.
 */
function TaskPills({ card }: { card: Card }) {
  return (
    <>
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
    </>
  );
}

function EventPills({ card }: { card: Card }) {
  return (
    <>
      <DateField
        size="small"
        label={card.eventDayGuessed ? KIND.suggestedDay : KIND.day}
        placeholder={KIND.day}
        value={card.eventDay}
        dashed={card.eventDayGuessed}
        onChange={card.pickEventDay}
      />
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
    </>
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
 * The look-alike (#5562, #8159) as a card of its own: the task or the event,
 * which opens it, where it stands, and Same task or Same event.
 */
function Match({
  card,
  open,
}: {
  card: Card;
  open: (target: OpenTarget) => void;
}) {
  const match = card.match!;
  const [target, title, line, same]: [
    OpenTarget,
    string,
    string | null,
    string,
  ] =
    match.kind === "task"
      ? [
          { kind: "task", id: match.task.id },
          match.task.title,
          existingTaskLine(match.task),
          SIMILAR_TASK_COPY.sameTask,
        ]
      : [
          { kind: "event", id: match.event.id },
          match.event.name,
          meetingDayLabel(match.event.start_time),
          SIMILAR_TASK_COPY.sameEvent,
        ];
  return (
    <View style={styles.match}>
      <Text style={styles.position}>{SIMILAR_TASK_COPY.possibleMatch}</Text>
      <PressedTask
        track="suggested-task-card: look-alike"
        title={title}
        line={line ?? undefined}
        symbol={match.kind === "task" ? "task" : "calendar"}
        onOpen={() => open(target)}
      />
      <View style={styles.actions}>
        <Button
          size="small"
          track="suggested-task-card: same"
          label={same}
          pending={card.busy}
          onPress={() => void card.sameAsMatch().then((o) => say(o, open))}
        />
      </View>
    </View>
  );
}

/**
 * ⋯: Change before creating (Task side only), Add to next meeting's agenda,
 * Already done, Dismiss, Report this.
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
                  disabled: card.busy,
                  onSelect: onChange,
                },
              ]
            : []),
          ...(card.canAgenda
            ? [
                {
                  label: AI_SUGGESTION_COPY.toAgenda,
                  icon: "addToAgenda" as const,
                  disabled: card.busy,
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
            label: AI_SUGGESTION_COPY.alreadyDone,
            icon: "done",
            disabled: card.busy,
            onSelect: () => void card.alreadyDone().then((o) => say(o)),
          },
          {
            label: AI_SUGGESTION_COPY.dismiss,
            icon: "close",
            disabled: card.busy,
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
  section: { gap: space[2] },
  pager: { flexDirection: "row", alignItems: "center", gap: space[1] },
  position: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  card: { gap: space[2.5] },
  warn: { ...text("label"), color: color.warn },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fill: { flex: 1 },
  match: { gap: space[2] },
});
