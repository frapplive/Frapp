"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { EventFormDraft } from "@repo/chat-core/event-form";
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
  eventWebHref,
  meetingDayLabel,
  moreLabel,
} from "@repo/validation";
import { ReportAnswerDialog } from "../ask/report-answer-dialog";
import { taskPagePath } from "../tasks/task-paths";
import {
  SuggestionTaskPane,
  type SuggestionFormSeed,
} from "../tasks/task-form";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { TimeField } from "../ui/time-field";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Choice } from "../ui/segments";
import { S } from "../ui/symbol";
import { ActionItemWhoChip } from "./action-item-who";
import { NewEventPane } from "./event-form";
import { SectionHeader } from "../ui/section-header";
import { errorToast, toast } from "../ui/toast";

const COPY = AI_SUGGESTION_COPY;
const KIND = SUGGESTION_KIND_COPY;

/** A press's outcome, said as one line, with Open when it made or named something. */
function say(
  outcome: SuggestedTaskOutcome | null,
  open?: (target: { kind: "task" | "event"; id: string }) => void,
) {
  if (!outcome) return;
  if (!outcome.ok) {
    errorToast({
      line: `${outcome.line}. ${outcome.detail}`,
      track: "suggested-task-card: outcome line",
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
 * What a card opens in the page's place: New task's form on the suggestion
 * (Change before creating), or New event filled in from it (Create event,
 * #8159), whose `onCreated` records the event on the suggestion.
 */
export type SuggestionOpening =
  | { kind: "task"; seed: SuggestionFormSeed }
  | {
      kind: "event";
      seed: { draft: EventFormDraft; key: string };
      onCreated: (eventId: string | null, name: string) => void;
    };

/**
 * The form a card opened, in the page's place (as Ask's Edit docks New
 * event): Back and Cancel come back to the minutes. The page draws it.
 */
export function SuggestionFormPane({
  opening,
  back,
  onClose,
}: {
  opening: SuggestionOpening;
  back: { to: string; onBack: () => void };
  onClose: () => void;
}) {
  if (opening.kind === "task") {
    return (
      <SuggestionTaskPane
        seed={opening.seed}
        back={back}
        onClose={onClose}
        onCreated={onClose}
      />
    );
  }
  return (
    <NewEventPane
      seed={opening.seed}
      seedIn="pane"
      back={back}
      onClose={onClose}
      onCreated={(eventId, name) => {
        onClose();
        opening.onCreated(eventId, name);
      }}
    />
  );
}

/**
 * The suggested-task card at the top of posted minutes (cutover 3B7, #7289;
 * `spec/behavior/meetings.md` § Suggested tasks, Paul 2026-11-19's layout):
 * one suggestion at a time with "1 of 3". Each card's header has its title
 * and the minutes' context on the left and a Task / Event switch on the
 * right (#8159; Paul, 2026-12-17, a calendar create sheet's kind switch),
 * which starts on Event for a line the minutes wrote as an event.
 *
 * - **Task:** a who chip and a due chip, Create task, and ⋯ with Change
 *   before creating, Add to next meeting's agenda, Dismiss and Report this.
 *   It names everyone the minutes named, and "Everyone invited" for an item
 *   for the whole meeting (#6631). A chip Frapp filled in is dashed.
 * - **Event:** a calendar glyph before the event's name, Day (dashed when
 *   read from the minutes), Time and Who's coming, and Create event, which
 *   opens New event filled in; once it is made the suggestion is that event.
 * - **A look-alike** (#5562) is one quiet row under the title: the open
 *   task, or that day's event, with Same task or Same event.
 *
 * What it holds and sends is `useSuggestedTaskCard`
 * (`@repo/hooks/suggested-task-card`), which the phone's card reads too.
 * With nothing waiting it draws nothing.
 */
export function SuggestedTaskCard({
  meeting,
  onOpen,
}: {
  meeting: { id: string; event_start_time: string };
  /** Change before creating or Create event: the page opens that form. */
  onOpen: (opening: SuggestionOpening) => void;
}) {
  const card = useSuggestedTaskCard(meeting);
  if (!card) return null;
  return (
    <section aria-label={COPY.heading} className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={COPY.heading}
        count={
          card.count > 1 ? COPY.position(card.at + 1, card.count) : undefined
        }
        action={
          card.count > 1 ? (
            <span className="fr:flex fr:items-center fr:gap-1">
              <IconButton
                size="small"
                label={COPY.previous}
                disabled={!card.previous}
                onClick={() => card.previous?.()}
              >
                <S.back aria-hidden="true" />
              </IconButton>
              <IconButton
                size="small"
                label={COPY.next}
                disabled={!card.next}
                onClick={() => card.next?.()}
              >
                <S.open aria-hidden="true" />
              </IconButton>
            </span>
          ) : undefined
        }
      />
      <div
        key={card.item.id}
        className="fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
      >
        <CardBody card={card} onOpen={onOpen} />
      </div>
    </section>
  );
}

function CardBody({
  card,
  onOpen,
}: {
  card: Card;
  onOpen: (opening: SuggestionOpening) => void;
}) {
  const router = useRouter();
  const open = (target: { kind: "task" | "event"; id: string }) =>
    router.push(
      target.kind === "task"
        ? taskPagePath(target.id)
        : eventWebHref(target.id),
    );
  const createEvent = () =>
    onOpen({
      kind: "event",
      seed: card.eventSeed(window.location.href),
      onCreated: (eventId, name) =>
        void card
          .madeEvent(eventId, name)
          .then((outcome) => say(outcome, open)),
    });
  return (
    <>
      <div className="fr:flex fr:items-start fr:gap-3">
        <Words card={card} />
        <KindSwitch card={card} />
      </div>
      {card.match ? <MatchRow card={card} open={open} /> : null}
      {card.kind === "task" ? (
        <TaskRow card={card} onOpen={onOpen} />
      ) : (
        <EventRow card={card} onCreate={createEvent} onOpen={onOpen} />
      )}
      {card.kind === "task" && card.flagged ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-warn">
          {COPY.missingWho}
        </p>
      ) : null}
    </>
  );
}

/** The title (or, on Event, the event's name after a calendar glyph) and the context. */
function Words({ card }: { card: Card }) {
  const event = card.kind === "event";
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1">
      <p className="fr:m-0 fr:flex fr:items-center fr:gap-1.5 fr:text-body fr:font-semibold fr:text-text">
        {event ? (
          <S.calendar
            aria-hidden="true"
            className="fr:shrink-0 fr:text-text-muted"
          />
        ) : null}
        <span className="fr:min-w-0">
          {event ? card.eventName : card.title}
        </span>
      </p>
      {card.context ? (
        <p className="fr:m-0 fr:line-clamp-3 fr:text-meta fr:text-text-muted">
          {card.context}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Task / Event: the held segment is the held surface with the text colour,
 * never the accent. Event is greyed, saying why, for an officer who can't
 * make events.
 */
function KindSwitch({ card }: { card: Card }) {
  const choice = (
    <Choice<SuggestionKind>
      track="suggested-task-card: switch label"
      label={KIND.switchLabel(card.title)}
      size="small"
      value={card.kind}
      onChange={card.setKind}
      options={[
        { value: "task", label: KIND.task },
        { value: "event", label: KIND.event, disabled: !card.canEvent },
      ]}
      className="fr:shrink-0"
    />
  );
  return card.canEvent ? (
    choice
  ) : (
    <HoverWord word={KIND.eventNotAllowed}>
      <span className="fr:shrink-0">{choice}</span>
    </HoverWord>
  );
}

/**
 * The look-alike (#5562, #8159), as one recessed row: a duplicate glyph,
 * the task's or event's title, which opens it, where it stands, and Same
 * task or Same event.
 */
function MatchRow({
  card,
  open,
}: {
  card: Card;
  open: (target: { kind: "task" | "event"; id: string }) => void;
}) {
  const match = card.match!;
  const target =
    match.kind === "task"
      ? { kind: "task" as const, id: match.task.id }
      : { kind: "event" as const, id: match.event.id };
  const title = match.kind === "task" ? match.task.title : match.event.name;
  const meta =
    match.kind === "task"
      ? existingTaskLine(match.task)
      : meetingDayLabel(match.event.start_time);
  return (
    <div className="fr:flex fr:items-center fr:gap-2 fr:rounded-control fr:border fr:border-line fr:bg-pane fr:px-2.5 fr:py-2">
      <HoverWord word={SIMILAR_TASK_COPY.possibleMatch}>
        <span
          tabIndex={0}
          aria-label={SIMILAR_TASK_COPY.possibleMatch}
          className="fr:grid fr:shrink-0 fr:place-items-center fr:text-text-muted"
        >
          <S.duplicate aria-hidden="true" />
        </span>
      </HoverWord>
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
        <button
          type="button"
          onClick={() => open(target)}
          className="fr:cursor-pointer fr:truncate fr:text-left fr:text-label fr:text-text fr:hover:underline"
        >
          {title}
        </button>
        {meta ? (
          <span className="fr:truncate fr:text-meta fr:text-text-muted">
            {meta}
          </span>
        ) : null}
      </div>
      <Button
        size="small"
        pending={card.busy && !card.creating}
        disabled={card.busy}
        onClick={async () => say(await card.sameAsMatch(), open)}
      >
        {match.kind === "task"
          ? SIMILAR_TASK_COPY.sameTask
          : SIMILAR_TASK_COPY.sameEvent}
      </Button>
    </div>
  );
}

function TaskRow({
  card,
  onOpen,
}: {
  card: Card;
  onOpen: (opening: SuggestionOpening) => void;
}) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
      <WhoChip card={card} />
      <DateField
        size="chip"
        label={
          card.dueGuessed
            ? COPY.suggestedDue
            : MINUTES_DRAFT_COPY.due(card.title)
        }
        placeholder={COPY.when}
        value={card.due}
        onChange={card.pickDue}
        className={card.dueGuessed ? "fr:border-dashed" : undefined}
      />
      <span className="fr:flex-1" />
      <Button
        variant="main"
        size="small"
        pending={card.creating}
        disabled={card.busy && !card.creating}
        onClick={async () => say(await card.create())}
      >
        {card.creating ? COPY.accepting : COPY.accept}
      </Button>
      <CardMenu card={card} onOpen={onOpen} />
    </div>
  );
}

/**
 * The Event side: Day and Time, each picked in place as the Task side's
 * chips are (#7976), Who's coming as the form will start it, and Create
 * event, which opens New event on them.
 */
function EventRow({
  card,
  onCreate,
  onOpen,
}: {
  card: Card;
  onCreate: () => void;
  onOpen: (opening: SuggestionOpening) => void;
}) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
      <DateField
        size="chip"
        label={card.eventDayGuessed ? KIND.suggestedDay : KIND.day}
        placeholder={KIND.day}
        value={card.eventDay}
        onChange={card.pickEventDay}
        className={card.eventDayGuessed ? "fr:border-dashed" : undefined}
      />
      <TimeField
        size="chip"
        label={KIND.time}
        placeholder={KIND.time}
        value={card.eventTime}
        onChange={card.pickEventTime}
      />
      {/* Who's coming is the form's own to set: its default, said here. */}
      <HoverWord word={KIND.whoComing}>
        <span tabIndex={0} aria-label={`${KIND.whoComing}: ${KIND.everyone}`}>
          <Chip lead={<S.people aria-hidden="true" className="fr:size-icon" />}>
            {KIND.everyone}
          </Chip>
        </span>
      </HoverWord>
      <span className="fr:flex-1" />
      <Button
        variant="main"
        size="small"
        disabled={card.busy}
        onClick={onCreate}
      >
        {KIND.createEvent}
      </Button>
      <CardMenu card={card} onOpen={onOpen} />
    </div>
  );
}

/**
 * Who: the action item's own chip (`ActionItemWhoChip`), with Everyone
 * invited first when the minutes said so (ticking it puts back what they
 * said), then the chapter's tiers, roles and classes, then its people
 * (2026-12-17). Dashed when Frapp guessed it; outlined in the warning
 * tone once Create task was pressed with nobody on it.
 */
function WhoChip({ card }: { card: Card }) {
  return (
    <ActionItemWhoChip
      label={
        card.whoGuessed ? COPY.suggestedWho : MINUTES_DRAFT_COPY.who(card.title)
      }
      placeholder={COPY.who}
      who={card.who ?? { kind: "nobody" }}
      offerInvited={!!card.item.task.meeting_invited}
      offerSets
      onChange={card.pickWho}
      className={cn(
        card.whoGuessed && "fr:border-dashed",
        card.flagged && "fr:border-warn-edge",
      )}
    />
  );
}

/**
 * ⋯: Change before creating (Task side only), Add to next meeting's agenda,
 * Dismiss, and under a line, Report this.
 */
function CardMenu({
  card,
  onOpen,
}: {
  card: Card;
  onOpen: (opening: SuggestionOpening) => void;
}) {
  const permissions = useMyPermissions().data?.permissions;
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const id = card.item.id;
  const entries: MenuEntry[] = [
    ...(card.kind === "task"
      ? [
          {
            label: COPY.change,
            icon: <S.edit />,
            onSelect: () =>
              onOpen({
                kind: "task",
                seed: {
                  suggestionId: id,
                  title: card.title,
                  description: card.item.task.description ?? null,
                  // Everyone invited or a set opens kept, until a pick replaces it.
                  ...suggestedTaskFormWho(card.who),
                  due: card.due,
                  guessed: card.guessed,
                },
              }),
          } satisfies MenuEntry,
        ]
      : []),
    ...(card.canAgenda
      ? [
          {
            label: COPY.toAgenda,
            icon: <S.addToAgenda />,
            onSelect: async () => {
              const outcome = await card.toAgenda();
              if (!outcome.ok) return say(outcome);
              toast({
                line: outcome.detail
                  ? `${outcome.line}. ${outcome.detail}`
                  : outcome.line,
                track: "suggested-task-card: outcome line",
                action: {
                  label: COPY.undo,
                  onAction: async () => say(await outcome.undo()),
                },
              });
            },
          } satisfies MenuEntry,
        ]
      : []),
    {
      label: COPY.dismiss,
      icon: <S.close />,
      onSelect: async () => say(await card.dismiss()),
    },
    ...(can("ai:use", permissions) && !reported.has(id)
      ? [
          "separator" as const,
          {
            label: AI_REPORT_COPY.action,
            icon: <S.report />,
            onSelect: () => setReporting(true),
          } satisfies MenuEntry,
        ]
      : []),
  ];
  return (
    <>
      <MoreMenu size="small" label={moreLabel(card.title)} entries={entries} />
      {reporting ? (
        <ReportAnswerDialog
          askId={id}
          subject="ai_suggestion"
          receipt={null}
          onClose={() => setReporting(false)}
          onReported={() => setReported((now) => new Set(now).add(id))}
        />
      ) : null}
    </>
  );
}
