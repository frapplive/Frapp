"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { TASK_FORM_WORDS } from "@repo/chat-core/task-form";
import {
  dueEntryFields,
  dueEntryFromTask,
  dueEntryPassed,
  splitDueEntry,
} from "@repo/formatting";
import {
  askEventChangeLines,
  askTaskCardEdits,
  ASK_TASK_DETAILS_MAX_LENGTH,
  useAskCardKept,
  type AskCardFailure,
  useMemberDisplayNames,
  useViewerUserId,
  type ActResponse,
  type AskCardEnd,
  type AskCardFieldProblem,
  type AskCardFlag,
  type AskCardRoutes,
  type AskProposalResolution,
} from "@repo/hooks";
import { followerName } from "@repo/hooks/task-who-picker";
import {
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
  eventWebHref,
  moreLabel,
  proposedTaskRepeatLine,
  REPEAT_PRESET_LABELS,
  TASK_FOLLOWER_COPY,
  TASK_PROOF_KIND_LABELS,
  TASK_PROOF_KINDS,
  TASK_TITLE_MAX_LENGTH,
  taskRepeatRuleOnDay,
  taskWhoOf,
  type TaskProofKind,
  type TaskWho,
} from "@repo/validation";
import { POINTS_SETTINGS_PATH } from "@/lib/settings/settings-paths";
import { POINTS_STANDINGS_HREF } from "@/lib/standing/standing-doors";
import { NewEventPane } from "../events/event-form";
import { PLACE_PATHS } from "../shell/pages";
import { CALENDAR_TASKS_PATH } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { Chip, EventDot, eventColorOf } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Face, FaceStack } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextArea, TextField } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Choice } from "../ui/segments";
import { TimeField } from "../ui/time-field";
import { PointsMembers, TaskFromPicker, TaskWhoPill } from "./ask-card-parts";
import { ReportAnswerDialog } from "./report-answer-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { S, type SymbolIcon } from "../ui/symbol";

/**
 * A request's card in Frapp Intelligence (R11Card, R15Ask states 6 and 7;
 * cutover 3E6, #7367; `spec/behavior/ai.md` § Asking Frapp to do
 * something): the member asked for something to be done, and the card says
 * exactly what would happen. Nothing changes until its named action
 * ("Create event", "Give 5 points") is pressed.
 *
 * **What it is, then its facts.** A small mark and what it makes (the event
 * type's dot and name, "New task", "Give points"), the ··· with Dismiss and
 * Report this (Paul, 2026-11-16, #5148), the name large, then one row per
 * fact with its symbol: when, where, who is invited with the role's chip and
 * the faces it brings in (#6626), a task's repeat first among its facts
 * (#6692). Pi, TikTok's "Scheduled task" and Structured draw a made thing
 * the same way: the thing named, then its facts (R11 Mobbin note 3).
 *
 * **Something missing** is an Add in its row, and the named action waits,
 * greyed, until it is set (R15Ask).
 *
 * **Edit grows the card in place** (Paul, 2026-11-22; R15Ask "Editing a
 * card in place"): an event's card becomes New event's own form, seeded from
 * the card, whose Create event is the confirm and whose Cancel puts the card
 * back with what was typed kept. A task's or points card's words become
 * fields on the card.
 *
 * **A card that ended folds to one line** (R11Card): a green check, what was
 * done, the thing's name and a link to it. Dismissed is a struck line, and a
 * card that stopped waiting says so. `spec/behavior/ai.md` § How a card
 * reads (changed in #7367).
 *
 * The phone's twin is `apps/mobile/frapp/ask/ask-card.tsx`; both draw
 * `@repo/hooks`' `use-ask-card-views`, which holds what a card says and keeps.
 */

/** Where a finished change opens in the new app. */
const ROUTES: AskCardRoutes = {
  ledger: POINTS_SETTINGS_PATH,
  standings: POINTS_STANDINGS_HREF,
  // A task lives in Calendar's Tasks in the new app (3A5).
  activity: CALENDAR_TASKS_PATH,
  activityLabel: ACT_COPY.open_events,
  events: PLACE_PATHS.calendar,
  event: eventWebHref,
};

const CARD_CLASS =
  "fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3";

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
  if (view.kind === "fold") return <AskCardFold {...view.end} />;
  if (view.kind === "card") return <LiveCard waiting={view.card} />;
  if (view.kind === "pickEvent") {
    return (
      <EventPick events={view.events} busy={view.busy} onPick={view.pick} />
    );
  }
  if (view.kind === "noAction") {
    const { labels } = view;
    return (
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <p className="fr:m-0 fr:text-body fr:text-text">{ACT_COPY.no_action}</p>
        {labels.length > 0 ? (
          <>
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {ACT_COPY.no_action_can}
            </p>
            <ul className="fr:m-0 fr:flex fr:list-disc fr:flex-col fr:gap-0.5 fr:pl-5 fr:text-meta fr:text-text-muted">
              {labels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    );
  }
  return <p className="fr:m-0 fr:text-body fr:text-text">{view.line}</p>;
}

/**
 * The cards an answer came with (`answer.proposals`, #4904): each waits for
 * its own named action, under the words that led to it, the way Claude and
 * ChatGPT stack one approval per action under a reply. While they are read,
 * each holds a card's height, so the thread doesn't jump; one the server no
 * longer holds says so in its place.
 */
export function AskAnswerCards(props: Parameters<typeof useAskAnswerCards>[0]) {
  const { cards, retry } = useAskAnswerCards(props);
  return (
    <div
      className="fr:flex fr:flex-col fr:gap-2"
      data-testid="ask-answer-cards"
    >
      {cards.map((card) => {
        switch (card.kind) {
          case "fold":
            return <AskCardFold key={card.id} {...card.end} />;
          case "card":
            return <LiveCard key={card.id} waiting={card.card} />;
          case "unread":
            return (
              <div key={card.id} className={CARD_CLASS}>
                <p
                  role="alert"
                  className="fr:m-0 fr:text-meta fr:text-text-muted"
                >
                  {ASK_CARDS_COPY.unread}
                </p>
                <div>
                  <Button size="small" onClick={retry}>
                    {ASK_CARDS_COPY.retry}
                  </Button>
                </div>
              </div>
            );
          case "reading":
            return (
              <div
                key={card.id}
                aria-busy="true"
                className={cn(CARD_CLASS, "fr:h-field-area fr:opacity-pressed")}
              />
            );
        }
      })}
    </div>
  );
}

/**
 * A card that ended, folded to one line (R11Card; changes Paul's #5148 note
 * that it "stays greyed", in #7367): a green check, what was done, the
 * thing's name, and where to open it. Dismissed strikes the name through;
 * a card that stopped waiting says so, with no name to strike.
 */
export function AskCardFold(end: AskCardEnd) {
  const { kind, line, name, link } = useAskCardFold(end, ROUTES);
  const done = kind === "done";
  const Icon: SymbolIcon = done ? S.done : kind === "gone" ? S.time : S.absent;
  return (
    <p
      data-testid="ask-card-fold"
      className="fr:m-0 fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-x-2 fr:gap-y-0.5 fr:text-label"
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "fr:size-icon fr:shrink-0",
          done ? "fr:text-ok" : "fr:text-text-muted",
        )}
      />
      <span className={done ? "fr:text-text" : "fr:text-text-muted"}>
        {line}
      </span>
      {name ? (
        link ? (
          <Link
            href={link.href}
            className="fr:min-w-0 fr:truncate fr:font-semibold fr:text-accent-text fr:hover:underline"
          >
            {name}
          </Link>
        ) : (
          <span
            className={cn(
              "fr:min-w-0 fr:truncate fr:text-text-muted",
              kind === "cancelled" && "fr:line-through",
            )}
          >
            {name}
          </span>
        )
      ) : null}
      {link && !name ? (
        <Link
          href={link.href}
          className="fr:font-semibold fr:text-accent-text fr:hover:underline"
        >
          {link.label}
        </Link>
      ) : null}
    </p>
  );
}

/** The choice a points request for "everyone who came" waits on. */
function EventPick({
  events,
  busy,
  onPick,
}: {
  events: NonNullable<ActResponse["event_choice"]>["events"];
  busy: boolean;
  onPick: (eventId: string) => void;
}) {
  if (events.length === 0) {
    return (
      <p className="fr:m-0 fr:text-body fr:text-text">
        {ACT_COPY.no_recent_events}
      </p>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
        {ACT_COPY.pick_event}
      </p>
      <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1.5 fr:p-0">
        {events.map((event) => (
          <li key={event.id}>
            <Button
              disabled={busy}
              onClick={() => onPick(event.id)}
              className="fr:h-auto fr:w-full fr:flex-col fr:items-start fr:py-2 fr:text-left"
            >
              <span className="fr:text-label fr:text-text">{event.name}</span>
              <span className="fr:text-meta fr:text-text-muted">
                {actWhenLine(event.start_time, "")}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A waiting card: its facts, its Edit, its named action. */
function LiveCard({ waiting }: { waiting: AskWaitingCard }) {
  const state = useAskWaitingCard(waiting);
  const { suggestion } = state;
  if (suggestion.points) return <PointsCard {...state} />;
  if (suggestion.task) return <TaskCard {...state} />;
  if (suggestion.new_event) return <EventCard {...state} />;
  if (suggestion.agenda_items) return <AgendaCard {...state} />;
  if (suggestion.event_change) return <EventChangeCard {...state} />;
  return null;
}

/** The card's frame: its mark and kind, the ···, then what it holds. */
function CardFrame({
  kind,
  mark,
  title,
  suggestionId,
  busy,
  onDismiss,
  children,
}: {
  kind: string;
  mark: ReactNode;
  /** The card's name, for the ··· and the region. */
  title: string;
  suggestionId: string;
  busy: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const report = useAskCardReport();
  return (
    <section aria-label={title} className={CARD_CLASS}>
      <div className="fr:flex fr:min-h-control-small fr:items-center fr:gap-2">
        {mark}
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-meta fr:text-text-muted">
          {kind}
        </p>
        {busy ? null : (
          <MoreMenu
            size="small"
            label={moreLabel(title)}
            entries={[
              {
                label: ACT_COPY.dismiss,
                icon: <S.close aria-hidden="true" />,
                onSelect: onDismiss,
              },
              ...(report.offered
                ? [
                    {
                      label: report.reported
                        ? AI_REPORT_COPY.reported
                        : AI_REPORT_COPY.action,
                      icon: <S.report aria-hidden="true" />,
                      disabled: report.reported,
                      onSelect: () => report.setOpen(true),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </div>
      {children}
      {report.open ? (
        <ReportAnswerDialog
          askId={suggestionId}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => report.setOpen(false)}
          onReported={report.onReported}
        />
      ) : null}
    </section>
  );
}

/** The card's name, large. */
function CardTitle({
  children,
  struck = false,
}: {
  children: ReactNode;
  struck?: boolean;
}) {
  return (
    <p
      className={cn(
        "fr:m-0 fr:text-title fr:break-words fr:text-text",
        struck && "fr:line-through",
      )}
    >
      {children}
    </p>
  );
}

/**
 * One fact: its symbol and name on the left, its value on the right, a hair
 * line between rows (R11Card: Where, Invited, Agenda).
 */
function FactRow({
  icon: Icon,
  label,
  children,
}: {
  icon: SymbolIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="fr:flex fr:items-start fr:gap-3 fr:border-t fr:border-line fr:py-2.5 fr:first:border-t-0">
      <span className="fr:flex fr:w-ask-fact-label fr:shrink-0 fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
        <Icon aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
        {label}
      </span>
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:text-label fr:text-text">
        {children}
      </div>
    </div>
  );
}

/** One fact with no name: its symbol, then its words (a task's facts). */
function Fact({
  icon: Icon,
  children,
  under,
}: {
  icon: SymbolIcon;
  children: ReactNode;
  under?: string | null;
}) {
  return (
    <div className="fr:flex fr:items-start fr:gap-2.5 fr:text-label fr:text-text">
      <Icon
        aria-hidden="true"
        className="fr:mt-0.5 fr:size-icon-small fr:shrink-0 fr:text-text-muted"
      />
      <div className="fr:min-w-0 fr:break-words">
        {children}
        {under ? (
          <span className="fr:block fr:text-meta fr:text-text-muted">
            {under}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** What is wrong with a row, under the rows. */
function RowProblem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="fr:m-0 fr:basis-full fr:text-meta fr:text-bad">
      {children}
    </p>
  );
}

/** Notes beside the card, above what they point at. */
function NotesStrip({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:rounded-tile fr:bg-fill-field fr:px-3 fr:py-2 fr:text-meta fr:text-text">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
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
  /** Absent while the card's words are fields. */
  onEdit?: () => void;
}) {
  useFailureToast(failure, {
    track: "Ask card: failed",
    retry: failure?.of === "dismiss" ? onDismiss : onConfirm,
  });
  return (
    <>
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {ACT_COPY.mine_only} {push}
      </p>
      <div className="fr:flex fr:items-center fr:gap-2">
        {/* Its words stay while it saves; only the button dims. */}
        <Button
          track="ask-card: action"
          variant="main"
          unmet={unmet}
          pending={accepting}
          disabled={busy && !accepting}
          onClick={onConfirm}
        >
          {action}
        </Button>
        {onEdit ? (
          <Button disabled={busy} onClick={onEdit}>
            {ACT_COPY.edit}
          </Button>
        ) : null}
      </div>
    </>
  );
}

function PointsCard({ suggestion, card, notes, nameOf }: AskCardState) {
  const view = useAskPointsCard({ suggestion, card });
  const { points, editing, amount, reason } = view;
  return (
    <CardFrame
      kind={view.title}
      mark={
        <S.star
          aria-hidden="true"
          className="fr:size-icon-small fr:text-text-muted"
        />
      }
      title={view.title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
    >
      <div className="fr:flex fr:flex-col fr:gap-0.5">
        <CardTitle>{view.headline}</CardTitle>
        <p className="fr:m-0 fr:min-h-5 fr:text-meta fr:text-text-muted">
          {view.total}
        </p>
      </div>
      {editing ? (
        <div className="fr:flex fr:flex-col fr:gap-3">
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
      <div className="fr:flex fr:flex-col">
        {editing ? null : (
          <FactRow icon={S.description} label={ACT_COPY.field_reason}>
            {points.reason}
          </FactRow>
        )}
        {points.event_name ? (
          <FactRow icon={S.calendar} label={ACT_COPY.card_event_title}>
            {actAttendanceLine(points.event_name, points.event_start_time)}
          </FactRow>
        ) : null}
      </div>
      <NotesStrip lines={notes} />
      <PointsMembers
        targets={view.targets}
        addable={view.addable}
        nameOf={nameOf}
        flagged={view.flagged}
        disabled={card.busy}
        onRemove={view.remove}
        onAdd={view.add}
      />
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

const TASK_FACT_ICONS: Record<
  ReturnType<typeof actTaskFactLines>[number]["kind"],
  SymbolIcon
> = {
  repeat: S.repeat,
  points: S.points,
  proof: S.camera,
  steps: S.task,
  from: S.people,
};

function TaskCard({ suggestion, card, notes }: AskCardState) {
  const words = usePointWords();
  const task = suggestion.task!;
  const [editing, setEditing] = useAskCardKept(suggestion.id, "editing", false);
  const [fieldProblem, setFieldProblem] = useState<AskCardFieldProblem>(null);
  const [flag, setFlag] = useState<AskCardFlag | null>(null);
  const whoRead = useWhoDirectory({ groups: true });
  const directory = whoRead.directory;
  const suggestedWho = useMemo(() => taskWhoOf(task), [task]);
  const suggestedDue = task.due_date
    ? dueEntryFromTask({ due_date: task.due_date, due_at: task.due_at })
    : "";
  const [who, setWho] = useAskCardKept<TaskWho | null>(
    suggestion.id,
    "who",
    suggestedWho,
  );
  const [due, setDue] = useAskCardKept(suggestion.id, "due", suggestedDue);
  const [taskName, setTaskName] = useAskCardKept(
    suggestion.id,
    "taskName",
    task.title,
  );
  const [details, setDetails] = useAskCardKept(
    suggestion.id,
    "details",
    task.description ?? "",
  );
  const [taskPoints, setTaskPoints] = useAskCardKept(
    suggestion.id,
    "taskPoints",
    task.point_reward ? String(task.point_reward) : "",
  );
  const [proof, setProof] = useAskCardKept<TaskProofKind>(
    suggestion.id,
    "proof",
    task.proof_kind ?? "none",
  );
  const [from, setFrom] = useAskCardKept<string | null>(
    suggestion.id,
    "from",
    task.followed_by ?? null,
  );
  // How a repeating card repeats (#6666), following the due day as it
  // stands, as the task form's Repeat does; with no due day it can't repeat.
  const dueDay = due ? (dueEntryFields(due).due_date ?? null) : null;
  const repeatRule =
    task.recurrence_rule && dueDay
      ? taskRepeatRuleOnDay(task.recurrence_rule, dueDay)
      : null;
  const repeatLine = proposedTaskRepeatLine(repeatRule, dueDay);
  const [repeats, setRepeats] = useAskCardKept(
    suggestion.id,
    "repeats",
    repeatLine !== null,
  );
  const repeatsShown = repeats && repeatLine !== null;
  // Up for grabs is from nobody, and so is a repeating task (the task route
  // refuses both).
  const fromShown = who?.kind === "someone" || repeatsShown ? null : from;
  const dueParts = splitDueEntry(due);
  const duePassed =
    flag === "due" && dueEntryPassed(due, new Date(), suggestedDue);

  async function confirm() {
    const read = askTaskCardEdits(task, {
      who,
      suggestedWho,
      due,
      suggestedDue,
      editing,
      taskName,
      details,
      taskPoints,
      proof,
      from: fromShown,
      repeatRule: repeatsShown ? repeatRule : null,
      words,
    });
    if (!read.ok) {
      if ("flag" in read) setFlag(read.flag);
      else setFieldProblem({ field: read.field, error: read.error });
      return;
    }
    await card.confirm(read.edits ? { task: read.edits } : {});
  }

  const facts = actTaskFactLines(
    repeatsShown && repeatRule
      ? { ...task, recurrence_rule: repeatRule, due_date: dueDay }
      : { ...task, recurrence_rule: undefined },
    followerName(fromShown, directory),
    words,
  );

  return (
    <CardFrame
      kind={ACT_COPY.card_task_title}
      mark={
        <S.task
          aria-hidden="true"
          className="fr:size-icon-small fr:text-text-muted"
        />
      }
      title={task.title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
    >
      {editing ? (
        <div className="fr:flex fr:flex-col fr:gap-3">
          <Field
            label={ACT_COPY.field_task_name}
            error={
              fieldProblem?.field === "taskName" ? fieldProblem.error : null
            }
          >
            <TextField
              size="base"
              value={taskName}
              maxLength={TASK_TITLE_MAX_LENGTH}
              disabled={card.busy}
              onChange={(change) => {
                setTaskName(change.target.value);
                setFieldProblem(null);
              }}
            />
          </Field>
          <Field label={ACT_COPY.field_details}>
            <TextArea
              value={details}
              maxLength={ASK_TASK_DETAILS_MAX_LENGTH}
              disabled={card.busy}
              onChange={(change) => setDetails(change.target.value)}
            />
          </Field>
        </div>
      ) : (
        <div className="fr:flex fr:flex-col fr:gap-1">
          <CardTitle>{task.title}</CardTitle>
          {task.description ? (
            <p className="fr:m-0 fr:text-label fr:break-words fr:text-text-muted">
              {task.description}
            </p>
          ) : null}
        </div>
      )}
      <NotesStrip lines={notes} />
      <div className="fr:flex fr:flex-col">
        <FactRow icon={S.profile} label={ACT_COPY.field_for}>
          <TaskWhoPill
            who={who}
            onChange={(next) => {
              setWho(next);
              setFlag(null);
            }}
            directory={directory}
            loading={whoRead.people === "loading"}
            invalid={flag === "who" && !who}
            disabled={card.busy}
          />
        </FactRow>
        <FactRow icon={S.time} label={ACT_COPY.field_due}>
          <DateField
            label={ACT_COPY.field_due}
            placeholder={ACT_COPY.pick_due}
            value={dueParts.dueDate || null}
            disabled={card.busy}
            onChange={(day) => {
              setDue(dueParts.dueTime ? `${day}T${dueParts.dueTime}` : day);
              setFlag(null);
            }}
          />
          {dueParts.dueDate ? (
            <TimeField
              label={ACT_COPY.field_due}
              placeholder={ACT_COPY.add_time}
              value={dueParts.dueTime ?? null}
              disabled={card.busy}
              onChange={(time) => {
                setDue(`${dueParts.dueDate}T${time}`);
                setFlag(null);
              }}
            />
          ) : null}
        </FactRow>
        {editing ? (
          <>
            <FactRow
              icon={S.points}
              label={actPointsCopy(words).field_task_points}
            >
              <TextField
                size="base"
                inputMode="numeric"
                placeholder="0"
                aria-label={actPointsCopy(words).field_task_points}
                aria-invalid={fieldProblem?.field === "taskPoints" || undefined}
                value={taskPoints}
                disabled={card.busy}
                className="fr:w-16"
                onChange={(change) => {
                  setTaskPoints(change.target.value);
                  setFieldProblem(null);
                }}
              />
              {fieldProblem?.field === "taskPoints" ? (
                <RowProblem>{fieldProblem.error}</RowProblem>
              ) : null}
            </FactRow>
            <FactRow icon={S.camera} label={ACT_COPY.field_task_proof}>
              <Choice
                label={ACT_COPY.field_task_proof}
                options={TASK_PROOF_KINDS.map((kind) => ({
                  value: kind,
                  label: TASK_PROOF_KIND_LABELS[kind],
                }))}
                value={proof}
                onChange={setProof}
              />
            </FactRow>
            {repeatLine ? (
              <FactRow icon={S.repeat} label={ACT_COPY.field_task_repeat}>
                <Choice
                  label={ACT_COPY.field_task_repeat}
                  options={[
                    { value: "repeats", label: repeatLine },
                    { value: "once", label: REPEAT_PRESET_LABELS.NONE },
                  ]}
                  value={repeats ? "repeats" : "once"}
                  onChange={(next) => setRepeats(next === "repeats")}
                />
              </FactRow>
            ) : null}
            {who?.kind === "someone" || repeatsShown ? null : (
              <FactRow icon={S.people} label={TASK_FOLLOWER_COPY.field}>
                <TaskFromPicker
                  value={from}
                  currentName={followerName(from, directory)}
                  choices={whoRead.followers}
                  onChange={setFrom}
                  disabled={card.busy}
                />
              </FactRow>
            )}
          </>
        ) : null}
      </div>
      {flag === "who" && !who ? (
        <RowProblem>{ACT_COPY.need_assignee}</RowProblem>
      ) : null}
      {duePassed ? <RowProblem>{TASK_FORM_WORDS.timePassed}</RowProblem> : null}
      {!editing && facts.length > 0 ? (
        <div className="fr:flex fr:flex-col fr:gap-1.5">
          {facts.map((line) => (
            <Fact
              key={line.kind}
              icon={
                line.kind === "proof" && task.proof_kind === "link"
                  ? S.link
                  : TASK_FACT_ICONS[line.kind]
              }
            >
              {line.text}
            </Fact>
          ))}
        </div>
      ) : null}
      <CardFoot
        push={ACT_COPY.task_push}
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.create_task}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void confirm()}
        onEdit={editing ? undefined : () => setEditing(true)}
      />
    </CardFrame>
  );
}

function EventCard({ suggestion, card, notes }: AskCardState) {
  const words = usePointWords();
  const viewerId = useViewerUserId();
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const view = useAskEventCard({ suggestion, card });
  const { event, invitees, noTime, points, repeat } = view;
  // The form, once Edit was pressed: grown in the card (R15Ask).
  const [formOpen, setFormOpen] = useState(false);
  const seed = useMemo(
    () => view.formSeed(),
    // The draft is read once when the form opens; later typing is the form's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formOpen],
  );
  const colour = eventColorOf(view.colour);

  if (formOpen) {
    return (
      <div className={CARD_CLASS}>
        <NewEventPane
          seed={seed}
          viewerId={viewerId}
          onClose={() => setFormOpen(false)}
          onCreated={(eventId) => {
            // Folded back at once, so Create can't be pressed again while
            // the proposal records the event.
            setFormOpen(false);
            void card.recordMadeEvent(eventId);
          }}
        />
      </div>
    );
  }

  return (
    <CardFrame
      kind={view.kind}
      mark={
        colour ? (
          <EventDot type={colour} />
        ) : (
          <S.calendar
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
        )
      }
      title={event.name}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
    >
      <div className="fr:flex fr:flex-col fr:gap-1">
        <CardTitle>{event.name}</CardTitle>
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
          {view.when ? (
            <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
              {view.when}
            </p>
          ) : null}
          {noTime ? (
            <Chip onPress={() => setFormOpen(true)}>{ACT_COPY.add_time}</Chip>
          ) : null}
        </div>
      </div>
      <NotesStrip lines={notes} />
      <div className="fr:flex fr:flex-col">
        <FactRow icon={S.place} label={ACT_COPY.field_where}>
          {event.location ? (
            event.location
          ) : (
            <Chip onPress={() => setFormOpen(true)}>{ACT_COPY.add_place}</Chip>
          )}
        </FactRow>
        <FactRow icon={S.people} label={ACT_COPY.field_invited}>
          {invitees ? (
            <>
              {invitees.roles.map((role) => (
                <Chip key={role.id}>{role.name}</Chip>
              ))}
              {invitees.people.length > 0 ? (
                <>
                  <FaceStack>
                    {invitees.people.slice(0, 6).map((userId) => (
                      <Face
                        key={userId}
                        size="small"
                        name={nameFor(userId) ?? null}
                        src={avatarFor(userId)}
                        tint={avatarTintFor(userId)}
                      />
                    ))}
                  </FaceStack>
                  <span className="fr:text-meta fr:text-text-muted">
                    {view.invitedLine}
                  </span>
                </>
              ) : (
                <span>{view.invitedLine}</span>
              )}
            </>
          ) : (
            <span>{view.invitedLine}</span>
          )}
          {actPointsFromLine(event.attendance_from) ? (
            <span className="fr:basis-full fr:text-meta fr:text-text-muted">
              {actPointsFromLine(event.attendance_from)}
            </span>
          ) : null}
        </FactRow>
        {repeat ? (
          <FactRow icon={S.repeat} label={ACT_COPY.field_task_repeat}>
            {repeat.line}
            {repeat.count ? (
              <span className="fr:text-meta fr:text-text-muted">
                {repeat.count}
              </span>
            ) : null}
          </FactRow>
        ) : null}
        <FactRow icon={S.star} label={actPointsCopy(words).field_task_points}>
          {points.needed ? (
            <>
              <TextField
                size="base"
                inputMode="numeric"
                aria-label={actPointsCopy(words).points_label}
                aria-invalid={points.problem ? true : undefined}
                aria-describedby={`${suggestion.id}-points-hint`}
                value={points.value}
                disabled={card.busy}
                className="fr:w-16 fr:border-warn-edge"
                onChange={(change) => points.type(change.target.value)}
              />
              <p
                id={`${suggestion.id}-points-hint`}
                role={points.problem ? "alert" : undefined}
                className={cn(
                  "fr:m-0 fr:basis-full fr:text-meta",
                  points.problem ? "fr:text-bad" : "fr:text-warn",
                )}
              >
                {points.problem ?? ACT_COPY.points_missing}
              </p>
            </>
          ) : (
            <>
              {actEventPointsLine(
                event.point_value ?? 0,
                !!event.recurrence_rule,
                words,
              )}
              {actPointsFromLine(event.points_from) ? (
                <span className="fr:basis-full fr:text-meta fr:text-text-muted">
                  {actPointsFromLine(event.points_from)}
                </span>
              ) : null}
            </>
          )}
        </FactRow>
        {event.description ? (
          <FactRow icon={S.description} label={ACT_COPY.field_details}>
            <span className="fr:break-words fr:whitespace-pre-wrap">
              {event.description}
            </span>
          </FactRow>
        ) : null}
      </div>
      <CardFoot
        push={ACT_COPY.event_push}
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.create_event}
        unmet={noTime ? ACT_COPY.time_first : null}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={() => setFormOpen(true)}
      />
    </CardFrame>
  );
}

/** An edit card's mark: the event symbol, as the event card's. */
function EditMark({ icon: Icon }: { icon: SymbolIcon }) {
  return (
    <Icon
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-muted"
    />
  );
}

/** Items for an existing event's agenda, and which event (#7997). */
function AgendaCard({ suggestion, card, notes }: AskCardState) {
  const router = useRouter();
  const view = useAskAgendaCard({ suggestion, card });
  const { items, picked } = view;
  return (
    <CardFrame
      kind={ACT_COPY.card_agenda_title}
      mark={<EditMark icon={S.addToAgenda} />}
      title={ACT_COPY.card_agenda_title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
    >
      <NotesStrip lines={notes} />
      <div className="fr:flex fr:flex-col">
        <FactRow icon={S.task} label={view.itemsLabel}>
          {items.length === 1 ? (
            <span className="fr:break-words">{items[0]}</span>
          ) : (
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
              {items.map((item) => (
                <li key={item} className="fr:break-words">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </FactRow>
        <FactRow icon={S.calendar} label={ACT_COPY.field_event}>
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
            <span>{picked.line}</span>
          ) : null}
        </FactRow>
      </div>
      <CardFoot
        push=""
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.add_to_agenda}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={() => picked && router.push(ROUTES.event(picked.id))}
      />
    </CardFrame>
  );
}

/** A change to an existing event, old struck, new in green (#7997). */
function EventChangeCard({ suggestion, card, notes }: AskCardState) {
  const router = useRouter();
  const view = useAskEventChangeCard({ suggestion, card });
  const { change } = view;
  return (
    <CardFrame
      kind={ACT_COPY.card_event_change_title}
      mark={<EditMark icon={S.edit} />}
      title={ACT_COPY.card_event_change_title}
      suggestionId={suggestion.id}
      busy={card.busy}
      onDismiss={() => void card.dismiss()}
    >
      <NotesStrip lines={notes} />
      <div className="fr:flex fr:flex-col">
        <FactRow icon={S.calendar} label={ACT_COPY.field_event}>
          <span>{view.eventLine}</span>
        </FactRow>
        {askEventChangeLines(change).map((line) => (
          <FactRow
            key={line.field}
            icon={line.field === "notes" ? S.description : S.edit}
            label={line.label}
          >
            <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-0.5">
              {line.kept ? (
                <span className="fr:break-words fr:whitespace-pre-wrap fr:text-text-muted">
                  {line.kept}
                </span>
              ) : null}
              {line.before ? (
                <s className="fr:break-words fr:whitespace-pre-wrap fr:text-text-muted">
                  {line.before}
                </s>
              ) : null}
              {line.after ? (
                <span className="fr:break-words fr:whitespace-pre-wrap fr:text-ok">
                  {line.after}
                </span>
              ) : null}
            </div>
          </FactRow>
        ))}
        {change.repeats ? (
          <FactRow icon={S.repeat} label={ACT_COPY.field_repeats}>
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
      </div>
      <CardFoot
        push=""
        failure={card.failure}
        onDismiss={() => void card.dismiss()}
        action={ACT_COPY.save_change}
        accepting={card.accepting}
        busy={card.busy}
        onConfirm={() => void view.confirm()}
        onEdit={() => router.push(ROUTES.event(change.event.id))}
      />
    </CardFrame>
  );
}
