"use client";

import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  type ActResponse,
  type AiSuggestion,
  type AskCardEnd,
  type AskCardRoutes,
  type AskProposalResolution,
  askCardHeadline,
  useMemberDisplayNames,
  useViewerUserId,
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
import { WordLink } from "@repo/ui/web/link-button";
import { TaskCard } from "@repo/ui/web/task-card";
import { Ticket } from "@repo/ui/web/ticket";
import { Done, Offer, Source } from "@repo/ui/web/turn";
import {
  ACT_COPY,
  AI_REPORT_COPY,
  actWhenLine,
  ASK_CARDS_COPY,
  eventWebHref,
  moreLabel,
} from "@repo/validation";
import { POINTS_SETTINGS_PATH } from "@/lib/settings/settings-paths";
import { POINTS_STANDINGS_HREF } from "@/lib/standing/standing-doors";
import { PostedEvent } from "../chat/event-card";
import { NewEventPane } from "../events/event-form";
import { PLACE_PATHS } from "../shell/pages";
import { AskTaskPane } from "../tasks/task-form";
import { calendarPostingPath, taskPagePath } from "../tasks/task-paths";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { MoreMenu } from "@repo/ui/web/menu";
import { Picker } from "@repo/ui/web/picker";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { Choice } from "@repo/ui/web/segments";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { SOURCE_PRESS_CLASS } from "./ask-sources";
import { ReportAnswerDialog } from "./report-answer-dialog";
import { TaskBesideContext } from "./task-beside";
import { memberFace } from "@repo/hooks/member-face";
import { AnswerPills } from "@repo/ui/web/answer-pills";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * What Frapp Intelligence offers to make: the thing itself, as it is drawn
 * everywhere else. A task is a task card and an event is its ticket
 * (`useAskCardFace`), in Frapp's gold until someone says yes; then it stays,
 * with what was done said under it. The phone's
 * `apps/mobile/frapp/ask/ask-card.tsx` mirrored: what a card says, asks and
 * keeps is `@repo/hooks`' `use-ask-card-views`, which both draw.
 *
 * What a card still needs is asked in words over it. Edit opens New event's
 * or New task's own form in the card's place (Paul, 2026-11-22), filled in
 * from it, and Cancel puts the card back as it was. In a conversation, New
 * task opens beside it instead (`TaskBesideContext`).
 */

/** Where a finished change opens. */
const ROUTES: AskCardRoutes = {
  ledger: POINTS_SETTINGS_PATH,
  standings: POINTS_STANDINGS_HREF,
  task: taskPagePath,
  posting: calendarPostingPath,
  events: PLACE_PATHS.calendar,
  event: eventWebHref,
};

const NOTE_CLASS = "fr:m-0 fr:text-body fr:text-text-muted";
const STACK_CLASS = "fr:flex fr:flex-col fr:items-start fr:gap-2.5";

/** One line Frapp says about a card, in its answer's own words. */
function Said({ children, alert }: { children: string; alert?: boolean }) {
  return (
    <p
      role={alert ? "alert" : undefined}
      className="fr:m-0 fr:text-answer fr:text-text"
    >
      {children}
    </p>
  );
}

/**
 * A turn's own card: the proposal the member's words came back as, the
 * choice of event a points request waits on, or what was left unsaid.
 */
export function AskProposalCard({
  proposal,
  resolution,
  onProposal,
  onResolved,
}: {
  proposal: ActResponse;
  /** Set once the card was confirmed or dismissed. */
  resolution: AskProposalResolution | null;
  /** The event pick answered with a new proposal for this turn. */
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
        <div className={STACK_CLASS}>
          <Said>{ACT_COPY.pick_event}</Said>
          <ul className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-2 fr:p-0">
            {view.events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  disabled={view.busy}
                  onClick={() => view.pick(event.id)}
                  className={SOURCE_PRESS_CLASS}
                >
                  <Source
                    icon={
                      <Symbol
                        name="calendar"
                        size="regular"
                        className="fr:text-text-muted"
                      />
                    }
                    name={event.name}
                    kind={actWhenLine(event.start_time)}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      );
    case "noAction":
      return (
        <div className={STACK_CLASS}>
          <Said>{ACT_COPY.no_action}</Said>
          {view.labels.length > 0 ? (
            <div className={NOTE_CLASS}>
              <p className="fr:m-0">{ACT_COPY.no_action_can}</p>
              <ul className="fr:m-0 fr:list-none fr:p-0">
                {view.labels.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      );
    case "missing":
      return <Said>{view.line}</Said>;
  }
}

/**
 * The cards an answer came with (`answer.proposals`, #4904): each waits for
 * its own named action, under the words that led to it, the way Claude and
 * ChatGPT stack one approval per action under a reply. While they are read,
 * each holds a card's height, so the thread doesn't jump; one the server no
 * longer holds says so in its place.
 */
export function AskAnswerCards(
  answer: Parameters<typeof useAskAnswerCards>[0],
) {
  const { cards, retry } = useAskAnswerCards(answer);
  return (
    <div
      className="fr:flex fr:flex-col fr:gap-5"
      data-testid="ask-answer-cards"
    >
      {cards.map((card) => {
        switch (card.kind) {
          case "fold":
            return <AskEndedCard key={card.id} {...card.end} />;
          case "card":
            return <LiveCard key={card.id} {...card.card} />;
          case "unread":
            return (
              <div key={card.id} className={STACK_CLASS}>
                <Said alert>{ASK_CARDS_COPY.unread}</Said>
                <Button label={ASK_CARDS_COPY.retry} onClick={retry} />
              </div>
            );
          case "reading":
            return (
              <div key={card.id} aria-busy="true" className="fr:h-field-area" />
            );
        }
      })}
    </div>
  );
}

const ENDED_ICONS: Record<AskProposalResolution["kind"], SymbolName> = {
  done: "done",
  cancelled: "close",
  gone: "waiting",
};

/** A card that ended: what it made with what was done under it, or one line. */
export function AskEndedCard(end: AskCardEnd) {
  const ended = useAskEndedCard(end, ROUTES);
  const { line, link } = ended;
  if (ended.kind === "line") {
    const icon = ENDED_ICONS[ended.ended];
    return (
      <p
        data-testid="ask-card-ended"
        className={cn(
          NOTE_CLASS,
          "fr:flex fr:flex-wrap fr:items-center fr:gap-2",
        )}
      >
        <Symbol
          name={icon}
          size="small"
          className={ended.ended === "done" ? "fr:text-ok" : undefined}
        />
        <span className="fr:min-w-0 fr:break-words">
          {[ended.name, line].filter(Boolean).join(" · ")}
        </span>
        {link ? (
          <WordLink {...link} track="ask-card: open what it made" />
        ) : null}
      </p>
    );
  }
  return (
    <div data-testid="ask-card-ended" className={STACK_CLASS}>
      {ended.kind === "event" ? (
        <MadeEvent eventId={ended.eventId} name={ended.name} />
      ) : (
        <CardFace suggestion={ended.shown} />
      )}
      <Done icon={<Symbol name="done" size="regular" className="fr:text-ok" />}>
        {line}
      </Done>
      {link ? <WordLink {...link} track="ask-card: open what it made" /> : null}
    </div>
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
  return name ? <Said>{name}</Said> : null;
}

const drawn = (details: readonly AskCardDetail[]) =>
  askDrawnDetails(details, (name) => <Symbol name={name} size="small" />);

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
      title={<EmojiText text={face.title} />}
      line={face.line}
      lead={
        face.userId ? (
          <Face size="medium" {...memberFace(names, face.userId)} />
        ) : (
          <Symbol name={face.symbol} size="regular" />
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
  const { accepting, busy, failure } = card;
  const dismiss = () => void card.dismiss();
  const report = useAskCardReport();
  useFailureToast(failure, {
    track: "Ask card: failed",
    retry: askCardRetry(failure, dismiss, onConfirm),
  });
  const headline = askCardHeadline(shown) ?? action;
  return (
    <section
      aria-label={headline}
      className="fr:flex fr:flex-col fr:gap-3.5"
      data-testid="ask-card"
    >
      {notes.map((line) => (
        <p key={line} className={NOTE_CLASS}>
          {line}
        </p>
      ))}
      {asks}
      <Offer>
        <CardFace suggestion={shown} />
      </Offer>
      {children}
      <div className="fr:flex fr:items-center fr:gap-2.5">
        <Button
          label={action}
          track="ask-card: action"
          variant="accent"
          unmet={unmet}
          pending={accepting}
          disabled={busy && !accepting}
          onClick={onConfirm}
        />
        {onEdit ? (
          <Button label={ACT_COPY.edit} disabled={busy} onClick={onEdit} />
        ) : null}
        {busy ? null : (
          <span className="fr:ml-auto">
            <MoreMenu
              size="small"
              label={moreLabel(headline)}
              entries={[
                {
                  label: ACT_COPY.dismiss,
                  icon: "close",
                  onSelect: dismiss,
                },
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
          </span>
        )}
      </div>
      {report.open ? (
        <ReportAnswerDialog
          askId={shown.id}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => report.setOpen(false)}
          onReported={report.onReported}
        />
      ) : null}
    </section>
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
        <div className="fr:flex fr:flex-col fr:gap-2.5">
          <Field label={amount.label} error={amount.problem}>
            <TextField
              size="base"
              inputMode="numeric"
              value={amount.value}
              disabled={card.busy}
              onChange={(change) => amount.type(change.target.value)}
            />
            {amount.problem ? null : (
              <p className="fr:mx-0 fr:mt-2 fr:mb-0 fr:text-meta fr:text-text-muted">
                {amount.hint}
              </p>
            )}
          </Field>
          <Field label={ACT_COPY.field_reason} error={reason.problem}>
            <TextField
              size="base"
              value={reason.value}
              disabled={card.busy}
              onChange={(change) => reason.type(change.target.value)}
            />
          </Field>
        </div>
      ) : null}
      <div
        role="group"
        aria-label={ACT_COPY.field_members}
        className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5"
      >
        {targets.map((userId) => {
          const name = nameOf(userId);
          return (
            <Chip
              label={name}
              key={userId}
              lead={
                <Face
                  size="small"
                  name={name}
                  src={avatarFor(userId)}
                  tint={avatarTintFor(userId)}
                />
              }
              fixed={card.busy}
              onRemove={card.busy ? undefined : () => view.remove(userId)}
              removeLabel={`${ACT_COPY.remove_member} ${name}`}
            />
          );
        })}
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
      </div>
      {view.flagged && targets.length === 0 ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {ACT_COPY.no_members}
        </p>
      ) : null}
    </WaitingCard>
  );
}

/** Marks an open form, which the thread's view leaves where it is. */
export const FORM_IN_CARD = "data-form-in-card";

/** A form in its card's place, brought up from its first field. */
function CardForm({ children }: { children: ReactNode }) {
  const form = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    scrollWithin(form.current, { block: "start" });
  }, []);
  return (
    <div
      ref={form}
      {...{ [FORM_IN_CARD]: "" }}
      className="fr:rounded-pane fr:border fr:border-line fr:bg-raised fr:p-4"
    >
      {children}
    </div>
  );
}

function GiveCard(state: AskCardState) {
  const { card } = state;
  const view = useAskTaskCard(state);
  const openBeside = useContext(TaskBesideContext);
  const [editing, setEditing] = useState<"all" | "who" | null>(null);
  const edit = (what: "all" | "who") =>
    openBeside
      ? openBeside({
          suggestionId: state.suggestion.id,
          seed: view.formSeed(),
          openWho: what === "who",
          onCreate: (edits) => card.acceptFromForm(edits),
        })
      : setEditing(what);
  if (editing) {
    return (
      <CardForm>
        <AskTaskPane
          seed={view.formSeed()}
          openWho={editing === "who"}
          onClose={() => setEditing(null)}
          onCreate={(edits) => card.acceptFromForm(edits)}
        />
      </CardForm>
    );
  }
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      asks={
        view.needsWho ? (
          <Asked
            line={ACT_COPY.ask_who}
            answer={ACT_COPY.pick_someone}
            busy={card.busy}
            onAnswer={() => edit("who")}
          />
        ) : null
      }
      action={ACT_COPY.create_task}
      unmet={view.unmet}
      onConfirm={() => void view.confirm()}
      onEdit={() => edit("all")}
    />
  );
}

function EventCard(state: AskCardState) {
  const { card } = state;
  const viewerId = useViewerUserId();
  const view = useAskEventCard(state);
  const { points } = view;
  const [editing, setEditing] = useState(false);
  const seed = useMemo(
    () => view.formSeed(),
    // The draft is read once when the form opens; later typing is the form's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing],
  );
  if (editing) {
    return (
      <CardForm>
        <NewEventPane
          seed={seed}
          viewerId={viewerId}
          onClose={() => setEditing(false)}
          onCreated={(eventId) => {
            // The card is back at once, so Create can't be pressed again
            // while the proposal records the event.
            setEditing(false);
            void card.recordMadeEvent(eventId);
          }}
        />
      </CardForm>
    );
  }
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
              onAnswer={() => setEditing(true)}
            />
          ) : null}
          {points ? (
            <div className={STACK_CLASS}>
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
                    size="base"
                    inputMode="numeric"
                    autoFocus
                    value={points.field.value}
                    disabled={card.busy}
                    onChange={(change) =>
                      points.field?.type(change.target.value)
                    }
                  />
                </Field>
              ) : null}
            </div>
          ) : null}
        </>
      }
      action={ACT_COPY.create_event}
      unmet={view.unmet}
      onConfirm={() => void view.confirm()}
      onEdit={() => setEditing(true)}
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
    <div className={STACK_CLASS}>
      <Said>{line}</Said>
      <Button
        label={answer}
        track="Ask card: answer"
        disabled={busy}
        onClick={onAnswer}
      />
    </div>
  );
}

/** Items for an existing event's agenda, and which event (#7997). */
function AgendaCard(state: AskCardState) {
  const router = useRouter();
  const { card } = state;
  const view = useAskAgendaCard(state);
  const { pickedId, choices } = view;
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      action={ACT_COPY.add_to_agenda}
      onConfirm={() => void view.confirm()}
      onEdit={pickedId ? () => router.push(eventWebHref(pickedId)) : undefined}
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
  const router = useRouter();
  const view = useAskEventChangeCard(state);
  return (
    <WaitingCard
      {...state}
      shown={view.shown}
      action={ACT_COPY.save_change}
      onConfirm={() => void view.confirm()}
      onEdit={() => router.push(eventWebHref(view.eventId))}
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
