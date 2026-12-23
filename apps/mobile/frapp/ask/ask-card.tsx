import { createContext, useContext, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  askEventChangeLines,
  askTaskDueLine,
  type AskCardFailure,
  useMemberDisplayNames,
  type ActResponse,
  type AskCardEnd,
  type AskCardRoutes,
  type AskProposalResolution,
} from "@repo/hooks";
import {
  askCardRetry,
  useAskAgendaCard,
  useAskAnswerCards,
  useAskCardFold,
  useAskCardReport,
  useAskEventCard,
  useAskEventChangeCard,
  useAskPointsCard,
  useAskTurnCard,
  useAskWaitingCard,
  type AskCardState,
  type AskWaitingCard,
} from "@repo/hooks/use-ask-card-views";
import { followerName, tickedIds, whoLabel } from "@repo/hooks/task-who-picker";
import { useWhoDirectory } from "@repo/hooks/use-who-directory";
import {
  ACT_COPY,
  AI_REPORT_COPY,
  ASK_CARDS_COPY,
  actAttendanceLine,
  actEventPointsLine,
  actPointsCopy,
  actPointsFromLine,
  actTaskFactLines,
  actWhenLine,
  moreLabel,
  taskWhoOf,
} from "@repo/validation";
import { NewEventScreen } from "../events/event-form-screen";
import { CALENDAR_TASKS_PATH, PLACE_PATHS, eventPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { SuggestionTaskScreen } from "../tasks/task-form-screen";
import { color, opacity, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip, EventDot } from "../ui/chip";
import { Face, FaceStack } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { CardShell } from "../ui/message-card";
import { Picker } from "../ui/picker";
import { Choice } from "../ui/segments";
import { useAccent } from "../ui/provider";
import { OnRaised } from "../ui/surface";
import { Symbol, type SymbolName } from "../ui/symbol";
import { ReportSuggestionSheet } from "../events/report-suggestion-sheet";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * A request's card in Frapp Intelligence on the phone (R11Phones frame 2,
 * R15Ask's phone frames; cutover 3E7, #7368): web's
 * `apps/web/frapp/ask/ask-card.tsx` mirrored, with its structure, words
 * and order. Both draw `@repo/hooks`' `use-ask-card-views`, which holds what a
 * card says and keeps.
 *
 * What differs is where Edit goes. On web the event form grows inside the
 * card; on the phone New event and New task are screens of their own (a
 * header with Cancel and the named action over rows), so Edit opens that
 * screen over the conversation (`AskCardForms`), seeded from the card, and
 * Cancel brings the conversation back with the card as it was. That is how
 * a meeting's suggested task changes first on the phone (3B7). A points
 * card's amount and reason become fields on the card, as on web; its
 * members are picked in a tall sheet with search (`Picker`).
 *
 * `inChannel` draws the card in a channel's card frame (`CardShell`), for
 * Ask in a channel (3E9, #7370).
 */

/** Where a finished change opens on the phone. */
const ROUTES: AskCardRoutes = {
  // The new app on the phone has no ledger and no standings place yet
  // (`source-path.ts` says the same for Ask's sources): points link nowhere.
  ledger: null,
  standings: null,
  activity: CALENDAR_TASKS_PATH,
  activityLabel: ACT_COPY.open_events,
  events: PLACE_PATHS.calendar,
  event: (eventId) => eventPath(eventId),
};

/**
 * Where a card's Edit opens its form: over the conversation, which stays
 * mounted under it so the card keeps what was typed (`ask-screen.tsx`).
 */
export interface AskCardForms {
  open: (form: ReactNode) => void;
  close: () => void;
}

const FormsContext = createContext<AskCardForms | null>(null);

/** Gives the cards under it a place to open their forms. */
export const AskCardFormsProvider = FormsContext.Provider;

/**
 * A turn's own card: the proposal, the choice of event a points request
 * waits on, or what was left unsaid. Web's `AskProposalCard`.
 */
export function AskProposalCard({
  proposal,
  resolution,
  onProposal,
  onResolved,
  inChannel = false,
}: {
  proposal: ActResponse;
  resolution: AskProposalResolution | null;
  onProposal: (proposal: ActResponse) => void;
  onResolved: (resolution: AskProposalResolution) => void;
  inChannel?: boolean;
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
  if (view.kind === "fold") return <AskCardFold {...view.end} />;
  if (view.kind === "card") {
    return <LiveCard waiting={view.card} inChannel={inChannel} />;
  }
  if (view.kind === "pickEvent") {
    const { events, busy, pick } = view;
    if (events.length === 0) {
      return <Text style={styles.body}>{ACT_COPY.no_recent_events}</Text>;
    }
    return (
      <View style={styles.stack}>
        <Text style={styles.strong}>{ACT_COPY.pick_event}</Text>
        {events.map((event) => (
          <Pressable
            key={event.id}
            accessibilityRole="button"
            accessibilityLabel={`${event.name}, ${actWhenLine(event.start_time, "")}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => pick(event.id)}
            style={styles.choice}
          >
            <Text style={styles.label}>{event.name}</Text>
            <Text style={styles.meta}>{actWhenLine(event.start_time, "")}</Text>
          </Pressable>
        ))}
      </View>
    );
  }
  if (view.kind === "noAction") {
    const { labels } = view;
    return (
      <View style={styles.stackTight}>
        <Text style={styles.body}>{ACT_COPY.no_action}</Text>
        {labels.length > 0 ? (
          <>
            <Text style={styles.meta}>{ACT_COPY.no_action_can}</Text>
            {labels.map((label) => (
              <Text key={label} style={styles.meta}>
                {`• ${label}`}
              </Text>
            ))}
          </>
        ) : null}
      </View>
    );
  }
  return <Text style={styles.body}>{view.line}</Text>;
}

/** The cards an answer came with (#4904). Web's `AskAnswerCards`. */
export function AskAnswerCards({
  inChannel = false,
  ...answer
}: Parameters<typeof useAskAnswerCards>[0] & { inChannel?: boolean }) {
  const { cards, retry } = useAskAnswerCards(answer);
  return (
    <View style={styles.stack} testID="ask-answer-cards">
      {cards.map((card) => {
        switch (card.kind) {
          case "fold":
            return <AskCardFold key={card.id} {...card.end} />;
          case "card":
            return (
              <LiveCard
                key={card.id}
                waiting={card.card}
                inChannel={inChannel}
              />
            );
          case "unread":
            return (
              <View key={card.id} style={styles.card}>
                <Text accessibilityRole="alert" style={styles.meta}>
                  {ASK_CARDS_COPY.unread}
                </Text>
                <View style={styles.buttons}>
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
                style={[styles.card, styles.holding]}
              />
            );
        }
      })}
    </View>
  );
}

/** A card that ended, folded to one line (R11Card). Web's `AskCardFold`. */
export function AskCardFold(end: AskCardEnd) {
  const accent = useAccent();
  const navigate = useShellNav();
  const { kind, line, name, link } = useAskCardFold(end, ROUTES);
  const done = kind === "done";
  const symbol: SymbolName = done
    ? "done"
    : kind === "gone"
      ? "waiting"
      : "close";
  return (
    <View testID="ask-card-fold" style={styles.fold}>
      <Symbol
        name={symbol}
        size="small"
        tint={done ? color.ok : color.textMuted}
      />
      <Text style={[styles.label, !done && styles.muted]}>{line}</Text>
      {name ? (
        link ? (
          <Text
            accessibilityRole="link"
            onPress={() => navigate(link.href)}
            style={[styles.foldLink, { color: accent.text }]}
          >
            {name}
          </Text>
        ) : (
          <Text
            style={[
              styles.label,
              styles.muted,
              kind === "cancelled" && styles.struck,
            ]}
          >
            {name}
          </Text>
        )
      ) : link ? (
        <Text
          accessibilityRole="link"
          onPress={() => navigate(link.href)}
          style={[styles.foldLink, { color: accent.text }]}
        >
          {link.label}
        </Text>
      ) : null}
    </View>
  );
}

function LiveCard({
  waiting,
  inChannel,
}: {
  waiting: AskWaitingCard;
  inChannel: boolean;
}) {
  const state = { ...useAskWaitingCard(waiting), inChannel };
  const { suggestion } = state;
  if (suggestion.points) return <PointsCard {...state} />;
  if (suggestion.task) return <TaskCard {...state} />;
  if (suggestion.new_event) return <EventCard {...state} />;
  if (suggestion.agenda_items) return <AgendaCard {...state} />;
  if (suggestion.event_change) return <EventChangeCard {...state} />;
  return null;
}

type CardState = AskCardState & { inChannel: boolean };

/** The card's frame: its mark and kind, the ···, then what it holds. */
function CardFrame({
  kind,
  mark,
  title,
  suggestionId,
  busy,
  onDismiss,
  inChannel,
  stripe,
  children,
}: {
  kind: string;
  mark: ReactNode;
  title: string;
  suggestionId: string;
  busy: boolean;
  onDismiss: () => void;
  inChannel: boolean;
  stripe?: Parameters<typeof CardShell>[0]["stripe"];
  children: ReactNode;
}) {
  const report = useAskCardReport();
  const body = (
    <View
      accessible={false}
      accessibilityLabel={title}
      style={inChannel ? styles.inShell : styles.card}
    >
      <View style={styles.head}>
        {mark}
        <Text numberOfLines={1} style={[styles.meta, styles.grow]}>
          {kind}
        </Text>
        {busy ? null : (
          <MoreMenu
            size="base"
            label={moreLabel(title)}
            entries={[
              { label: ACT_COPY.dismiss, icon: "close", onSelect: onDismiss },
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
      {children}
      <ReportSuggestionSheet
        suggestionId={report.open ? suggestionId : null}
        onClose={() => report.setOpen(false)}
        onReported={report.onReported}
      />
    </View>
  );
  return inChannel ? (
    <CardShell stripe={stripe}>{body}</CardShell>
  ) : (
    <OnRaised.Provider value>{body}</OnRaised.Provider>
  );
}

function CardTitle({ children }: { children: string }) {
  return <Text style={styles.title}>{children}</Text>;
}

/** One fact: its symbol and name, then its value (R11Card's rows). */
function FactRow({
  symbol,
  label,
  children,
}: {
  symbol: SymbolName;
  label: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.factRow}>
      <View style={styles.factName}>
        <Symbol name={symbol} size="small" tint={color.textMuted} />
        <Text style={[styles.label, styles.muted]}>{label}</Text>
      </View>
      <View style={styles.factValue}>{children}</View>
    </View>
  );
}

function FactWords({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

function NotesStrip({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <View style={styles.notes}>
      {lines.map((line) => (
        <Text key={line} style={styles.meta}>
          {line}
        </Text>
      ))}
    </View>
  );
}

function RowProblem({ children }: { children: string }) {
  return (
    <Text accessibilityRole="alert" style={styles.problem}>
      {children}
    </Text>
  );
}

/** The quiet line and the card's two buttons, and why a press failed. */
function CardFoot({
  push,
  failure,
  onDismiss,
  action,
  unmet = null,
  accepting,
  busy,
  onConfirm,
  onEdit,
}: {
  push: string;
  failure: AskCardFailure | null;
  /** The card's Dismiss, for Try again after it failed. */
  onDismiss: () => void;
  action: string;
  unmet?: string | null;
  accepting: boolean;
  busy: boolean;
  onConfirm: () => void;
  onEdit?: () => void;
}) {
  useFailureToast(failure, {
    track: "Ask card: failed",
    retry: askCardRetry(failure, onDismiss, onConfirm),
  });
  return (
    <>
      <Text style={styles.meta}>{`${ACT_COPY.mine_only} ${push}`}</Text>
      <View style={styles.buttons}>
        <Button
          track="ask-card: action"
          variant="main"
          label={action}
          unmet={unmet}
          pending={accepting || (busy && !accepting)}
          onPress={onConfirm}
        />
        {onEdit ? (
          <Button label={ACT_COPY.edit} pending={busy} onPress={onEdit} />
        ) : null}
      </View>
    </>
  );
}

function PointsCard({ suggestion, card, notes, nameOf, inChannel }: CardState) {
  const view = useAskPointsCard({ suggestion, card });
  const { points, targets, addable, editing, amount, reason } = view;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <CardFrame
      kind={view.title}
      mark={<Symbol name="points" size="small" tint={color.textMuted} />}
      title={view.title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
      inChannel={inChannel}
    >
      <View style={styles.stackTight}>
        <CardTitle>{view.headline}</CardTitle>
        <Text style={styles.meta}>{view.total}</Text>
      </View>
      {editing ? (
        <View style={styles.stack}>
          <Field label={amount.label} error={amount.problem}>
            <TextField
              size="base"
              keyboardType="numbers-and-punctuation"
              value={amount.value}
              disabled={card.busy}
              onChangeText={amount.type}
            />
          </Field>
          {amount.problem ? null : (
            <Text style={styles.meta}>{amount.hint}</Text>
          )}
          <Field label={ACT_COPY.field_reason} error={reason.problem}>
            <TextField
              size="base"
              value={reason.value}
              disabled={card.busy}
              onChangeText={reason.type}
            />
          </Field>
        </View>
      ) : null}
      <View>
        {editing ? null : (
          <FactRow symbol="description" label={ACT_COPY.field_reason}>
            <FactWords>{points.reason}</FactWords>
          </FactRow>
        )}
        {points.event_name ? (
          <FactRow symbol="event" label={ACT_COPY.card_event_title}>
            <FactWords>
              {actAttendanceLine(points.event_name, points.event_start_time)}
            </FactWords>
          </FactRow>
        ) : null}
      </View>
      <NotesStrip lines={notes} />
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
            onRemove={card.busy ? undefined : () => view.remove(userId)}
            removeLabel={`${ACT_COPY.remove_member} ${nameOf(userId)}`}
          />
        ))}
      </View>
      {addable.length > 0 ? (
        <Picker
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
      {view.flagged && targets.length === 0 ? (
        <RowProblem>{ACT_COPY.no_members}</RowProblem>
      ) : null}
      <CardFoot
        push={ACT_COPY.points_push}
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={view.action}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={editing ? undefined : view.edit}
      />
    </CardFrame>
  );
}

const TASK_FACT_SYMBOLS: Record<
  ReturnType<typeof actTaskFactLines>[number]["kind"],
  SymbolName
> = {
  repeat: "restart",
  points: "points",
  proof: "camera",
  steps: "task",
  from: "people",
};

function TaskCard({ suggestion, card, notes, inChannel }: CardState) {
  const words = usePointWords();
  const task = suggestion.task!;
  const forms = useContext(FormsContext);
  const whoRead = useWhoDirectory({ groups: true });
  const directory = whoRead.directory;
  const who = taskWhoOf(task);
  const facts = actTaskFactLines(
    task,
    followerName(task.followed_by, directory),
    words,
  );

  /**
   * Edit, and Create task on a card with nobody to give it to: New task's
   * own form, opened on the card as it stands (its repeat, points and proof
   * too, #6692), whose Create task is the confirm. The phone's task form
   * picks people, so a role's or group's task opens on its members.
   */
  function openForm() {
    forms?.open(
      <SuggestionTaskScreen
        seed={{
          title: task.title,
          description: task.description ?? null,
          assigneeIds: tickedIds(who, directory),
          due: task.due_date ?? null,
          dueAt: task.due_at ?? null,
          recurrenceRule: task.recurrence_rule ?? null,
          pointReward: task.point_reward ?? null,
          proofKind: task.proof_kind ?? null,
        }}
        onClose={() => forms.close()}
        onCreate={async (edits) => {
          await card.acceptFromForm(edits);
          forms.close();
        }}
      />,
    );
  }

  async function confirm() {
    if (!who) {
      openForm();
      return;
    }
    await card.confirm({});
  }

  return (
    <CardFrame
      kind={ACT_COPY.card_task_title}
      mark={<Symbol name="task" size="small" tint={color.textMuted} />}
      title={task.title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
      inChannel={inChannel}
    >
      <View style={styles.stackTight}>
        <CardTitle>{task.title}</CardTitle>
        {task.description ? (
          <Text style={[styles.label, styles.muted]}>{task.description}</Text>
        ) : null}
      </View>
      <NotesStrip lines={notes} />
      <View>
        <FactRow symbol="person" label={ACT_COPY.field_for}>
          <FactWords>
            {whoLabel(who, directory) ?? ACT_COPY.pick_member}
          </FactWords>
        </FactRow>
        <FactRow symbol="time" label={ACT_COPY.field_due}>
          <FactWords>
            {task.due_date ? askTaskDueLine(task) : ACT_COPY.pick_due}
          </FactWords>
        </FactRow>
      </View>
      {facts.length > 0 ? (
        <View style={styles.stackTight}>
          {facts.map((line) => (
            <View key={line.kind} style={styles.fact}>
              <Symbol
                name={
                  line.kind === "proof" && task.proof_kind === "link"
                    ? "link"
                    : TASK_FACT_SYMBOLS[line.kind]
                }
                size="small"
                tint={color.textMuted}
              />
              <Text style={[styles.label, styles.grow]}>{line.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <CardFoot
        push={ACT_COPY.task_push}
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.create_task}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void confirm()}
        onEdit={openForm}
      />
    </CardFrame>
  );
}

function EventCard({ suggestion, card, notes, inChannel }: CardState) {
  const words = usePointWords();
  const forms = useContext(FormsContext);
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const view = useAskEventCard({ suggestion, card });
  const { event, invitees, noTime, points, repeat, colour } = view;

  /** Edit, or an Add in a row: New event's own screen, seeded from the card. */
  function openForm() {
    forms?.open(
      <NewEventScreen
        seed={view.formSeed()}
        onClose={() => forms.close()}
        onCreated={(eventId) => {
          forms.close();
          void card.recordMadeEvent(eventId);
        }}
      />,
    );
  }

  return (
    <CardFrame
      kind={view.kind}
      mark={
        colour ? (
          <EventDot type={colour as Parameters<typeof EventDot>[0]["type"]} />
        ) : (
          <Symbol name="event" size="small" tint={color.textMuted} />
        )
      }
      title={event.name}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
      inChannel={inChannel}
      stripe={
        colour ? (colour as Parameters<typeof EventDot>[0]["type"]) : "plain"
      }
    >
      <View style={styles.stackTight}>
        <CardTitle>{event.name}</CardTitle>
        <View style={styles.chips}>
          {view.when ? <Text style={styles.strong}>{view.when}</Text> : null}
          {noTime ? (
            <Chip label={ACT_COPY.add_time} onPress={openForm} />
          ) : null}
        </View>
      </View>
      <NotesStrip lines={notes} />
      <View>
        <FactRow symbol="place" label={ACT_COPY.field_where}>
          {event.location ? (
            <FactWords>{event.location}</FactWords>
          ) : (
            <Chip label={ACT_COPY.add_place} onPress={openForm} />
          )}
        </FactRow>
        <FactRow symbol="people" label={ACT_COPY.field_invited}>
          {invitees ? (
            <>
              <View style={styles.chips}>
                {invitees.roles.map((role) => (
                  <Chip key={role.id} label={role.name} />
                ))}
                {invitees.people.length > 0 ? (
                  <FaceStack>
                    {invitees.people.slice(0, 4).map((userId) => (
                      <Face
                        key={userId}
                        size="small"
                        name={nameFor(userId) ?? null}
                        src={avatarFor(userId)}
                        tint={avatarTintFor(userId)}
                      />
                    ))}
                  </FaceStack>
                ) : null}
              </View>
              {invitees.people.length > 0 ? (
                <Text style={styles.meta}>{view.invitedLine}</Text>
              ) : (
                <FactWords>{view.invitedLine}</FactWords>
              )}
            </>
          ) : (
            <FactWords>{view.invitedLine}</FactWords>
          )}
          {actPointsFromLine(event.attendance_from) ? (
            <Text style={styles.meta}>
              {actPointsFromLine(event.attendance_from)}
            </Text>
          ) : null}
        </FactRow>
        {repeat ? (
          <FactRow symbol="repeat" label={ACT_COPY.field_task_repeat}>
            <FactWords>{repeat.line}</FactWords>
            {repeat.count ? (
              <Text style={styles.meta}>{repeat.count}</Text>
            ) : null}
          </FactRow>
        ) : null}
        <FactRow symbol="points" label={actPointsCopy(words).field_task_points}>
          {points.needed ? (
            <>
              <Field
                label={actPointsCopy(words).points_label}
                error={points.problem}
              >
                <TextField
                  size="base"
                  keyboardType="numbers-and-punctuation"
                  value={points.value}
                  disabled={card.busy}
                  onChangeText={points.type}
                />
              </Field>
              {points.problem ? null : (
                <Text style={styles.warn}>{ACT_COPY.points_missing}</Text>
              )}
            </>
          ) : (
            <>
              <FactWords>
                {actEventPointsLine(
                  event.point_value ?? 0,
                  !!event.recurrence_rule,
                  words,
                )}
              </FactWords>
              {actPointsFromLine(event.points_from) ? (
                <Text style={styles.meta}>
                  {actPointsFromLine(event.points_from)}
                </Text>
              ) : null}
            </>
          )}
        </FactRow>
        {event.description ? (
          <FactRow symbol="document" label={ACT_COPY.field_details}>
            <FactWords>{event.description}</FactWords>
          </FactRow>
        ) : null}
      </View>
      <CardFoot
        push={ACT_COPY.event_push}
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.create_event}
        unmet={view.unmet}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={openForm}
      />
    </CardFrame>
  );
}

/** Items for an existing event's agenda, and which event (#7997). */
function AgendaCard({ suggestion, card, notes, inChannel }: CardState) {
  const navigate = useShellNav();
  const view = useAskAgendaCard({ suggestion, card });
  const { picked } = view;
  return (
    <CardFrame
      kind={ACT_COPY.card_agenda_title}
      mark={<Symbol name="addToAgenda" size="small" tint={color.textMuted} />}
      title={ACT_COPY.card_agenda_title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
      inChannel={inChannel}
    >
      <NotesStrip lines={notes} />
      <View>
        <FactRow symbol="task" label={view.itemsLabel}>
          {view.items.map((item) => (
            <FactWords key={item}>{item}</FactWords>
          ))}
        </FactRow>
        <FactRow symbol="calendar" label={ACT_COPY.field_event}>
          {view.choices ? (
            <Picker
              value={picked?.id ?? null}
              onChange={view.pick}
              label={ACT_COPY.field_event}
              disabled={card.busy}
              options={view.choices}
              says={(option) => `${option.label} · ${option.detail ?? ""}`}
            />
          ) : picked ? (
            <FactWords>{picked.line}</FactWords>
          ) : null}
        </FactRow>
      </View>
      <CardFoot
        push=""
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.add_to_agenda}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={() => picked && navigate(ROUTES.event(picked.id))}
      />
    </CardFrame>
  );
}

/** A change to an existing event, old struck, new in green (#7997). */
function EventChangeCard({ suggestion, card, notes, inChannel }: CardState) {
  const navigate = useShellNav();
  const view = useAskEventChangeCard({ suggestion, card });
  const { change } = view;
  return (
    <CardFrame
      kind={ACT_COPY.card_event_change_title}
      mark={<Symbol name="edit" size="small" tint={color.textMuted} />}
      title={ACT_COPY.card_event_change_title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
      inChannel={inChannel}
    >
      <NotesStrip lines={notes} />
      <View>
        <FactRow symbol="calendar" label={ACT_COPY.field_event}>
          <FactWords>{view.eventLine}</FactWords>
        </FactRow>
        {askEventChangeLines(change).map((line) => (
          <FactRow
            key={line.field}
            symbol={line.field === "notes" ? "document" : "edit"}
            label={line.label}
          >
            {line.kept ? (
              <Text style={[styles.label, styles.muted]}>{line.kept}</Text>
            ) : null}
            {line.before ? (
              <Text style={[styles.label, styles.muted, styles.struck]}>
                {line.before}
              </Text>
            ) : null}
            {line.after ? (
              <Text style={[styles.label, styles.added]}>{line.after}</Text>
            ) : null}
          </FactRow>
        ))}
        {change.repeats ? (
          <FactRow symbol="repeat" label={ACT_COPY.field_repeats}>
            <Choice
              label={ACT_COPY.field_repeats}
              value={view.scope}
              onChange={view.setScope}
              options={[
                { value: "instance", label: ACT_COPY.scope_this },
                { value: "series", label: ACT_COPY.scope_all },
              ]}
            />
          </FactRow>
        ) : null}
      </View>
      <CardFoot
        push=""
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.save_change}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={() => navigate(ROUTES.event(change.event.id))}
      />
    </CardFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  inShell: { gap: space[3] },
  holding: { minHeight: size.fieldArea, opacity: opacity.pressed },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.controlSmall,
  },
  grow: { flex: 1 },
  stack: { gap: space[2] },
  stackTight: { gap: space[1] },
  title: { ...text("title"), color: color.text },
  body: { ...text("body"), color: color.text },
  label: { ...text("label"), color: color.text },
  strong: { ...text("label", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  muted: { color: color.textMuted },
  struck: { textDecorationLine: "line-through" },
  added: { color: color.ok },
  warn: { ...text("meta"), color: color.warn },
  problem: { ...text("meta"), color: color.bad },
  factRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingVertical: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  factName: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    width: size.askFactLabel,
  },
  factValue: { flex: 1, gap: space[1] },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  notes: {
    gap: space[1],
    borderRadius: radius.tile,
    backgroundColor: color.fillField,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  buttons: { flexDirection: "row", gap: space[2] },
  choice: {
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  fold: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  foldLink: { ...text("label", "semibold") },
});
