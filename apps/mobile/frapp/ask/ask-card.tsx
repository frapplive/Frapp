import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  type ActResponse,
  type AiSuggestion,
  type AskCardEnd,
  type AskCardRoutes,
  type AskProposalResolution,
  askCardHeadline,
  useMemberDisplayNames,
} from "@repo/hooks";
import { type AskCardDetail, useAskCardFace } from "@repo/hooks/ask-card-face";
import { askDrawnDetails } from "@repo/hooks/ask-symbols";
import { useEventAsPosted } from "@repo/hooks/shared-event";
import {
  askCardRetry,
  type AskCardState,
  type AskWaitingCard,
  useAskAgendaCard,
  useAskAnswerCards,
  useAskCardReport,
  useAskEndedCard,
  useAskEventCard,
  useAskEventChangeCard,
  useAskPointsCard,
  useAskTaskCard,
  useAskTurnCard,
  useAskWaitingCard,
} from "@repo/hooks/use-ask-card-views";
import {
  ACT_COPY,
  AI_REPORT_COPY,
  actWhenLine,
  ASK_CARDS_COPY,
  moreLabel,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { TaskCard } from "@repo/ui/phone/task-card";
import { Ticket } from "@repo/ui/phone/ticket";
import { Done, Offer, Source } from "@repo/ui/phone/turn";
import { PostedEvent } from "../chat/event-card";
import { NewEventScreen } from "../events/event-form-screen";
import { eventPath, PLACE_PATHS, postingPath, taskPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { SuggestionTaskScreen } from "../tasks/task-form-screen";
import { Button } from "@repo/ui/phone/button";
import { Chip } from "@repo/ui/phone/chip";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { MoreMenu } from "@repo/ui/phone/menu";
import { Picker } from "@repo/ui/phone/picker";
import { useAccent } from "@repo/ui/phone/around";
import { Choice } from "@repo/ui/phone/segments";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { useAskCardForms } from "./ask-card-forms";
import { ReportAnswerSheet } from "./report-answer-sheet";
import { memberFace } from "@repo/hooks/member-face";
import { AnswerPills } from "@repo/ui/phone/answer-pills";

/**
 * What Frapp Intelligence offers to make, on the phone: the thing itself, as
 * it is drawn everywhere else. A task is a task card and an event is its
 * ticket (`useAskCardFace`), in Frapp's gold until someone says yes; then it
 * stays, with what was done said under it. Web's
 * `apps/web/frapp/ask/ask-card.tsx` mirrored: what a card says, asks and
 * keeps is `@repo/hooks`' `use-ask-card-views`, which both draw.
 *
 * What a card still needs is asked in words over it. Edit opens New event's
 * or New task's own screen over the conversation (`AskCardForms`), filled in
 * from the card, and Cancel brings the conversation back with the card as it
 * was.
 */

/** Where a finished change opens. The phone has no ledger and no standings. */
const ROUTES: AskCardRoutes = {
  ledger: null,
  standings: null,
  task: taskPath,
  posting: postingPath,
  events: PLACE_PATHS.calendar,
  event: eventPath,
};

/**
 * A turn's own card: the proposal, the choice of event a points request
 * waits on, or what was left unsaid. Web's `AskProposalCard`.
 */
export function AskProposalCard({
  proposal,
  resolution,
  onProposal,
  onResolved,
}: {
  proposal: ActResponse;
  resolution: AskProposalResolution | null;
  onProposal: (proposal: ActResponse) => void;
  onResolved: (resolution: AskProposalResolution) => void;
}) {
  const { view, pickFailure, retryPick } = useAskTurnCard({
    proposal,
    resolution,
    onProposal,
    onResolved,
  });
  useFailureToast(pickFailure, {
    track: "Ask card: event pick failed",
    retry: retryPick,
  });
  switch (view.kind) {
    case "fold":
      return <AskEndedCard {...view.end} />;
    case "card":
      return <LiveCard {...view.card} />;
    case "pickEvent":
      return view.events.length === 0 ? (
        <Said>{ACT_COPY.no_recent_events}</Said>
      ) : (
        <View style={styles.stack}>
          <Said>{ACT_COPY.pick_event}</Said>
          {view.events.map((event) => {
            const when = actWhenLine(event.start_time);
            return (
              <Pressable
                key={event.id}
                accessibilityRole="button"
                accessibilityLabel={`${event.name}, ${when}`}
                accessibilityState={{ disabled: view.busy }}
                disabled={view.busy}
                onPress={() => view.pick(event.id)}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Source
                  icon={<Symbol name="calendar" tint={color.textMuted} />}
                  name={event.name}
                  kind={when}
                />
              </Pressable>
            );
          })}
        </View>
      );
    case "noAction":
      return (
        <View style={styles.stack}>
          <Said>{ACT_COPY.no_action}</Said>
          {view.labels.length > 0 ? (
            <Text style={styles.note}>
              {[ACT_COPY.no_action_can, ...view.labels].join("\n")}
            </Text>
          ) : null}
        </View>
      );
    case "missing":
      return <Said>{view.line}</Said>;
  }
}

/** The cards an answer came with (#4904). Web's `AskAnswerCards`. */
export function AskAnswerCards(
  answer: Parameters<typeof useAskAnswerCards>[0],
) {
  const { cards, retry } = useAskAnswerCards(answer);
  return (
    <View style={styles.cards} testID="ask-answer-cards">
      {cards.map((card) => {
        switch (card.kind) {
          case "fold":
            return <AskEndedCard key={card.id} {...card.end} />;
          case "card":
            return <LiveCard key={card.id} {...card.card} />;
          case "unread":
            return (
              <View key={card.id} style={styles.stack}>
                <View accessibilityRole="alert">
                  <Said>{ASK_CARDS_COPY.unread}</Said>
                </View>
                <View style={styles.row}>
                  <Button label={ASK_CARDS_COPY.retry} onPress={retry} />
                </View>
              </View>
            );
          case "reading":
            return (
              <View
                key={card.id}
                testID="ask-card-waiting"
                accessibilityState={{ busy: true }}
                style={styles.holding}
              />
            );
        }
      })}
    </View>
  );
}

const ENDED_SYMBOLS = {
  done: "done",
  cancelled: "close",
  gone: "waiting",
} as const satisfies Record<AskProposalResolution["kind"], SymbolName>;

/** A card that ended: what it made, or one line. Web's `AskEndedCard`. */
export function AskEndedCard(end: AskCardEnd) {
  const ended = useAskEndedCard(end, ROUTES);
  const { line, link } = ended;
  if (ended.kind === "line") {
    return (
      <View testID="ask-card-ended" style={styles.ended}>
        <Symbol
          name={ENDED_SYMBOLS[ended.ended]}
          size="small"
          tint={ended.ended === "done" ? color.ok : color.textMuted}
        />
        <Text style={styles.endedWords}>
          {[ended.name, line].filter(Boolean).join(" · ")}
        </Text>
        {link ? <EndLink {...link} /> : null}
      </View>
    );
  }
  return (
    <View testID="ask-card-ended" style={styles.stack}>
      {ended.kind === "event" ? (
        <MadeEvent eventId={ended.eventId} name={ended.name} />
      ) : (
        <CardFace suggestion={ended.shown} />
      )}
      <Done icon={<Symbol name="done" tint={color.ok} />}>{line}</Done>
      {link ? <EndLink {...link} /> : null}
    </View>
  );
}

function EndLink({ href, label }: { href: string; label: string }) {
  const accent = useAccent();
  const navigate = useShellNav();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => navigate(href)}
      style={[styles.link, { color: accent.text }]}
    >
      {label}
    </Text>
  );
}

/** The event a form made, as it is on the calendar now. */
function MadeEvent({
  eventId,
  name,
}: {
  eventId: string;
  name: string | null;
}) {
  const { event } = useEventAsPosted(eventId);
  if (event) return <PostedEvent payload={event} />;
  return name ? <Text style={styles.said}>{name}</Text> : null;
}

/** One line Frapp says about a card, in its answer's own words. */
function Said({ children }: { children: string }) {
  return <Text style={styles.said}>{children}</Text>;
}

const drawn = (details: readonly AskCardDetail[]) =>
  askDrawnDetails(details, (name) => (
    <Symbol name={name} size="small" tint={paper.inkLightMuted} />
  ));

/** The task's card or the event's ticket. */
function CardFace({ suggestion }: { suggestion: AiSuggestion }) {
  const names = useMemberDisplayNames();
  const face = useAskCardFace(suggestion);
  if (!face) return null;
  const details = drawn(face.details);
  if (face.shape === "event") {
    return <Ticket {...face.ticket} details={details} />;
  }
  return (
    <TaskCard
      title={emojiText(face.title, "title")}
      line={face.line}
      lead={
        face.userId ? (
          <Face size="medium" {...memberFace(names, face.userId)} />
        ) : (
          <Symbol name={face.symbol} size="large" tint={paper.ink} />
        )
      }
      details={details}
    />
  );
}

function LiveCard(waiting: AskWaitingCard) {
  const state = useAskWaitingCard(waiting);
  const { suggestion } = state;
  if (suggestion.points) return <PointsCard {...state} />;
  if (suggestion.task) return <GiveCard {...state} />;
  if (suggestion.new_event) return <EventCard {...state} />;
  if (suggestion.agenda_items) return <AgendaCard {...state} />;
  if (suggestion.event_change) return <EventChangeCard {...state} />;
  return null;
}

/**
 * A card while it waits: what Frapp has to say or ask about it, the card in
 * its gold, what can be changed on it here, and its two buttons, with
 * Dismiss and Report in the ⋯ at the end.
 */
function WaitingCard({
  shown,
  card,
  notes,
  asks,
  children,
  action,
  unmet = null,
  onConfirm,
  onEdit,
}: Pick<AskCardState, "card" | "notes"> & {
  /** The card as it stands, with what was changed on it. */
  shown: AiSuggestion;
  /** What it still needs, asked over it. */
  asks?: ReactNode;
  /** What can be changed on it here, under it. */
  children?: ReactNode;
  action: string;
  unmet?: string | null;
  onConfirm: () => void;
  onEdit?: () => void;
}) {
  const { busy, failure } = card;
  const dismiss = () => void card.dismiss();
  const report = useAskCardReport();
  useFailureToast(failure, {
    track: "Ask card: failed",
    retry: askCardRetry(failure, dismiss, onConfirm),
  });
  return (
    <View style={styles.waiting}>
      {notes.map((line) => (
        <Text key={line} style={styles.note}>
          {line}
        </Text>
      ))}
      {asks}
      <Offer>
        <CardFace suggestion={shown} />
      </Offer>
      {children}
      <View style={styles.row}>
        <Button
          track="ask-card: action"
          variant="accent"
          label={action}
          unmet={unmet}
          pending={busy}
          onPress={onConfirm}
        />
        {onEdit ? (
          <Button label={ACT_COPY.edit} pending={busy} onPress={onEdit} />
        ) : null}
        <View style={styles.grow} />
        {busy ? null : (
          <MoreMenu
            label={moreLabel(askCardHeadline(shown) ?? action)}
            entries={[
              { label: ACT_COPY.dismiss, icon: "close", onSelect: dismiss },
              ...(report.offered
                ? [
                    {
                      label: report.reported
                        ? AI_REPORT_COPY.reported
                        : AI_REPORT_COPY.action,
                      icon: "report" as const,
                      disabled: report.reported,
                      onSelect: () => report.setOpen(true),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </View>
      {report.open ? (
        <ReportAnswerSheet
          askId={shown.id}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => report.setOpen(false)}
          onReported={report.onReported}
        />
      ) : null}
    </View>
  );
}

function PointsCard({ nameOf, ...state }: AskCardState) {
  const { card } = state;
  const view = useAskPointsCard(state);
  const { targets, addable, editing, amount, reason } = view;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      action={view.action}
      onConfirm={() => void view.confirm()}
      onEdit={editing ? undefined : view.edit}
    >
      {editing ? (
        <View style={styles.stack}>
          <Field label={amount.label} error={amount.problem}>
            <TextField
              keyboardType="numbers-and-punctuation"
              value={amount.value}
              disabled={card.busy}
              onChangeText={amount.type}
            />
          </Field>
          {amount.problem ? null : (
            <Text style={styles.hint}>{amount.hint}</Text>
          )}
          <Field label={ACT_COPY.field_reason} error={reason.problem}>
            <TextField
              value={reason.value}
              disabled={card.busy}
              onChangeText={reason.type}
            />
          </Field>
        </View>
      ) : null}
      <View style={styles.chips} accessibilityLabel={ACT_COPY.field_members}>
        {targets.map((userId) => (
          <Chip
            key={userId}
            label={nameOf(userId)}
            lead={
              <Face
                size="small"
                name={nameOf(userId)}
                src={avatarFor(userId)}
                tint={avatarTintFor(userId)}
              />
            }
            fixed={card.busy}
            onRemove={card.busy ? undefined : () => view.remove(userId)}
            removeLabel={`${ACT_COPY.remove_member} ${nameOf(userId)}`}
          />
        ))}
        {addable.length > 0 ? (
          <Picker
            size="small"
            value={null}
            label={ACT_COPY.add_member}
            placeholder={ACT_COPY.add_member}
            disabled={card.busy}
            options={addable.map((userId) => ({
              value: userId,
              label: nameOf(userId),
            }))}
            onChange={view.add}
          />
        ) : null}
      </View>
      {view.flagged && targets.length === 0 ? (
        <Text accessibilityRole="alert" style={styles.problem}>
          {ACT_COPY.no_members}
        </Text>
      ) : null}
    </WaitingCard>
  );
}

function GiveCard(state: AskCardState) {
  const forms = useAskCardForms();
  const view = useAskTaskCard(state);
  const openForm = (openWho: boolean) =>
    forms.open(
      <SuggestionTaskScreen
        mode="ask"
        openWho={openWho}
        seed={view.formSeed()}
        onClose={forms.close}
        onCreate={async (edits) => {
          await state.card.acceptFromForm(edits);
          forms.close();
        }}
      />,
    );
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      asks={
        view.needsWho ? (
          <Asked
            line={ACT_COPY.ask_who}
            answer={ACT_COPY.pick_someone}
            busy={state.card.busy}
            onAnswer={() => openForm(true)}
          />
        ) : null
      }
      action={ACT_COPY.create_task}
      unmet={view.unmet}
      onConfirm={() => void view.confirm()}
      onEdit={() => openForm(false)}
    />
  );
}

function EventCard(state: AskCardState) {
  const forms = useAskCardForms();
  const { card } = state;
  const view = useAskEventCard(state);
  const { points } = view;
  const openForm = () =>
    forms.open(
      <NewEventScreen
        seed={view.formSeed()}
        onClose={forms.close}
        onCreated={(eventId) => {
          forms.close();
          void card.recordMadeEvent(eventId);
        }}
      />,
    );
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      asks={
        <>
          {view.needsTime ? (
            <Asked
              line={ACT_COPY.ask_time}
              answer={ACT_COPY.add_time}
              busy={card.busy}
              onAnswer={openForm}
            />
          ) : null}
          {points ? (
            <View style={styles.stack}>
              <Said>{points.asks}</Said>
              <AnswerPills
                size="reply"
                label={points.asks}
                track="Ask card: points"
                options={points.choices.map(({ value, label }) => ({
                  answer: value,
                  label,
                  picked: value === points.picked,
                }))}
                onPick={points.pick}
              />
              {points.field ? (
                <Field label={points.field.label} error={points.field.problem}>
                  <TextField
                    keyboardType="numbers-and-punctuation"
                    value={points.field.value}
                    disabled={card.busy}
                    onChangeText={points.field.type}
                  />
                </Field>
              ) : null}
            </View>
          ) : null}
        </>
      }
      action={ACT_COPY.create_event}
      unmet={view.unmet}
      onConfirm={() => void view.confirm()}
      onEdit={openForm}
    />
  );
}

/** A question only a form can answer, and the press that opens it. */
function Asked({
  line,
  answer,
  busy,
  onAnswer,
}: {
  line: string;
  answer: string;
  busy: boolean;
  onAnswer: () => void;
}) {
  return (
    <View style={styles.stack}>
      <Said>{line}</Said>
      <View style={styles.row}>
        <Button
          track="Ask card: answer"
          label={answer}
          pending={busy}
          onPress={onAnswer}
        />
      </View>
    </View>
  );
}

/** Items for an existing event's agenda, and which event (#7997). */
function AgendaCard(state: AskCardState) {
  const navigate = useShellNav();
  const { card } = state;
  const view = useAskAgendaCard(state);
  const { pickedId, choices } = view;
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      action={ACT_COPY.add_to_agenda}
      onConfirm={() => void view.confirm()}
      onEdit={pickedId ? () => navigate(eventPath(pickedId)) : undefined}
    >
      {choices ? (
        <Picker
          value={pickedId}
          onChange={view.pick}
          label={ACT_COPY.pick_event}
          disabled={card.busy}
          options={choices}
          says={({ label, detail }) =>
            [label, detail].filter(Boolean).join(" · ")
          }
        />
      ) : null}
    </WaitingCard>
  );
}

/** A change to an existing event, old struck, new in green (#7997). */
function EventChangeCard(state: AskCardState) {
  const navigate = useShellNav();
  const view = useAskEventChangeCard(state);
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      action={ACT_COPY.save_change}
      onConfirm={() => void view.confirm()}
      onEdit={() => navigate(eventPath(view.eventId))}
    >
      {view.scope ? (
        <Choice
          label={ACT_COPY.field_repeats}
          value={view.scope}
          onChange={view.setScope}
          options={[
            { value: "instance", label: ACT_COPY.scope_this },
            { value: "series", label: ACT_COPY.scope_all },
          ]}
        />
      ) : null}
    </WaitingCard>
  );
}

const styles = StyleSheet.create({
  cards: { gap: space[5] },
  waiting: { gap: space[3.5] },
  stack: { gap: space[2.5] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  grow: { flex: 1 },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  pressed: { opacity: opacity.pressed },
  holding: { minHeight: size.fieldArea },
  said: { ...text("answer"), color: color.text },
  note: { ...text("body"), color: color.textMuted },
  hint: { ...text("meta"), color: color.textMuted },
  problem: { ...text("meta"), color: color.bad },
  ended: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  endedWords: { flexShrink: 1, ...text("body"), color: color.textMuted },
  link: { ...text("body", "semibold") },
});
