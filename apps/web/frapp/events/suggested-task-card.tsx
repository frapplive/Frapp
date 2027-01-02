"use client";

import { useState } from "react";
import type { EventFormDraft } from "@repo/chat-core/event-form";
import { useMemberDisplayNames, useMyPermissions } from "@repo/hooks";
import { existingTaskLine } from "@repo/hooks/similar-tasks";
import {
  suggestedTaskFormWho,
  useSuggestedTaskCard,
  type SuggestedTaskCard as Card,
  type SuggestedTaskOutcome,
  type SuggestionKind,
} from "@repo/hooks/suggested-task-card";
import { TickBox } from "@repo/ui/web/box";
import { PressedTask, WrittenTask } from "@repo/ui/web/task-card";
import { Offer } from "@repo/ui/web/turn";
import {
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  MINUTES_DRAFT_COPY,
  SIMILAR_TASK_COPY,
  SUGGESTION_KIND_COPY,
  can,
  eventWebHref,
  meetingDayLabel,
  minutesWebHref,
  moreLabel,
} from "@repo/validation";
import { ReportAnswerDialog } from "../ask/report-answer-dialog";
import { taskPagePath } from "../tasks/task-paths";
import {
  SuggestionTaskPane,
  type SuggestionFormSeed,
} from "../tasks/task-form";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { DateField } from "@repo/ui/web/date-field";
import { TimeField } from "@repo/ui/web/time-field";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Choice } from "@repo/ui/web/segments";
import { Symbol } from "@repo/ui/web/symbol";
import { useOwnPane, type OwnPanePlace } from "../ui/pane-frame";
import { ActionItemWhoChip } from "./action-item-who";
import { NewEventPane } from "./event-form";
import { SectionHeader } from "@repo/ui/web/section-header";
import { errorToast, toast } from "@repo/ui/web/toast";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/web/face";
import { useOpen } from "@repo/ui/web/page-move";
import { useAddress } from "../shell/use-address";

const COPY = AI_SUGGESTION_COPY;
const KIND = SUGGESTION_KIND_COPY;

type OpenTarget = { kind: "task" | "event"; id: string };

/** A press's outcome, said as one line, with Open when it made or named something. */
function say(
  outcome: SuggestedTaskOutcome | null,
  open?: (target: OpenTarget) => void,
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
 * What a card opens beside its page: New task's form on the suggestion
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
 * What a page holds to draw the form its card opened. The minutes take the
 * middle then, so they can still be read beside it.
 */
export function useSuggestionForm(): {
  opening: SuggestionOpening | null;
  place: OwnPanePlace;
  open: (opening: SuggestionOpening) => void;
  close: () => void;
} {
  const [opening, setOpening] = useState<SuggestionOpening | null>(null);
  const { takeMiddle } = useAddress();
  return {
    opening,
    place: useOwnPane(opening && opening.kind),
    open: (next) => {
      takeMiddle();
      setOpening(next);
    },
    close: () => setOpening(null),
  };
}

/**
 * The form a card opened, beside the minutes or, with no room there, over
 * them with an arrow back. The page draws it (`useOwnPane`).
 */
export function SuggestionFormPane({
  opening,
  place,
  back,
  onClose,
}: {
  opening: SuggestionOpening;
  place: OwnPanePlace;
  back: { to: string; onBack: () => void };
  onClose: () => void;
}) {
  if (opening.kind === "task") {
    return (
      <SuggestionTaskPane
        seed={opening.seed}
        place={place}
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
      place={place}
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
 * What Frapp would make of posted minutes, over them (#7289;
 * `spec/behavior/meetings.md` § Suggested tasks): one at a time, as the task
 * card it would be, in Frapp's gold, as Frapp Intelligence offers one
 * (`../ask/ask-card.tsx`). Its buttons are under it, with a Task / Event
 * switch (#8159), which starts on Event for a line the minutes wrote as an
 * event.
 *
 * - **Task:** who and when, each a pill that opens its own picker, Create
 *   task, and ⋯ with Change before creating, Add to next meeting's agenda,
 *   Already done, Dismiss and Report this. It names everyone the minutes named, and
 *   "Everyone invited" for an item for the whole meeting (#6631). A pill
 *   Frapp filled in is dashed.
 * - **Event:** Day, Time and Who's coming, and Create event, which opens New
 *   event filled in; once it is made the suggestion is that event.
 * - **A look-alike** (#5562) is a card under it: the open task, or that
 *   day's event, with Same task or Same event.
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
        size="title"
        title={COPY.heading}
        count={
          card.count > 1 ? COPY.position(card.at + 1, card.count) : undefined
        }
        action={
          card.count > 1 ? (
            <span className="fr:flex fr:items-center fr:gap-1">
              <IconButton
                symbol="back"
                size="small"
                label={COPY.previous}
                disabled={!card.previous}
                onClick={() => card.previous?.()}
              />
              <IconButton
                symbol="open"
                size="small"
                label={COPY.next}
                disabled={!card.next}
                onClick={() => card.next?.()}
              />
            </span>
          ) : undefined
        }
      />
      <CardBody
        key={card.item.id}
        card={card}
        meetingId={meeting.id}
        onOpen={onOpen}
      />
    </section>
  );
}

function CardBody({
  card,
  meetingId,
  onOpen,
}: {
  card: Card;
  meetingId: string;
  onOpen: (opening: SuggestionOpening) => void;
}) {
  const openAt = useOpen();
  // Beside the minutes, an event from an event's own minutes too.
  const open = (target: OpenTarget) =>
    openAt(
      target.kind === "task"
        ? taskPagePath(target.id)
        : eventWebHref(target.id),
      "side",
    );
  const createEvent = () =>
    onOpen({
      kind: "event",
      // The minutes' own link: what is open beside them may hold the address.
      seed: card.eventSeed(
        new URL(minutesWebHref(meetingId), window.location.href).href,
      ),
      onCreated: (eventId, name) =>
        void card
          .madeEvent(eventId, name)
          .then((outcome) => say(outcome, open)),
    });
  const event = card.kind === "event";
  return (
    <div className="fr:flex fr:flex-col fr:gap-2.5">
      <Offer>
        <WrittenTask
          lead={
            event ? (
              <Symbol
                name="calendar"
                size="large"
                className="fr:text-paper-ink"
              />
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
        <p role="alert" className="fr:m-0 fr:text-label fr:text-warn">
          {COPY.missingWho}
        </p>
      ) : null}
      {card.match ? <Match card={card} open={open} /> : null}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        {event ? (
          <Button
            label={KIND.createEvent}
            variant="accent"
            disabled={card.busy}
            onClick={createEvent}
          />
        ) : (
          <Button
            label={card.creating ? COPY.accepting : COPY.accept}
            variant="accent"
            pending={card.creating}
            disabled={card.busy && !card.creating}
            onClick={async () => say(await card.create())}
          />
        )}
        <span className="fr:flex-1" />
        <KindSwitch card={card} />
        <CardMenu card={card} onOpen={onOpen} />
      </div>
    </div>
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
  const task = match.kind === "task";
  return (
    <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {SIMILAR_TASK_COPY.possibleMatch}
      </p>
      <div className="fr:w-full">
        <PressedTask
          track="suggested-task-card: look-alike"
          title={task ? match.task.title : match.event.name}
          line={
            (task
              ? existingTaskLine(match.task)
              : meetingDayLabel(match.event.start_time)) ?? undefined
          }
          icon={task ? "task" : "calendar"}
          href={
            task ? taskPagePath(match.task.id) : eventWebHref(match.event.id)
          }
          at="side"
        />
      </div>
      <Button
        label={task ? SIMILAR_TASK_COPY.sameTask : SIMILAR_TASK_COPY.sameEvent}
        size="small"
        pending={card.busy && !card.creating}
        disabled={card.busy}
        onClick={async () => say(await card.sameAsMatch(), open)}
      />
    </div>
  );
}

/**
 * Who and when, each picked in place (#7976). Who offers Everyone invited
 * first when the minutes said so (ticking it puts back what they said), then
 * the chapter's tiers, roles and classes, then its people (2026-12-17).
 * Dashed when Frapp guessed it; outlined in the warning tone once Create
 * task was pressed with nobody on it.
 */
function TaskPills({ card }: { card: Card }) {
  return (
    <>
      <ActionItemWhoChip
        size="small"
        label={
          card.whoGuessed
            ? COPY.suggestedWho
            : MINUTES_DRAFT_COPY.who(card.title)
        }
        placeholder={COPY.who}
        who={card.who ?? { kind: "nobody" }}
        offerInvited={!!card.item.task.meeting_invited}
        offerSets
        onChange={card.pickWho}
        dashed={card.whoGuessed}
        warn={card.flagged}
      />
      <DateField
        size="small"
        label={
          card.dueGuessed
            ? COPY.suggestedDue
            : MINUTES_DRAFT_COPY.due(card.title)
        }
        placeholder={COPY.when}
        value={card.due}
        onChange={card.pickDue}
        dashed={card.dueGuessed}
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
        onChange={card.pickEventDay}
        dashed={card.eventDayGuessed}
      />
      <TimeField
        size="small"
        label={KIND.time}
        placeholder={KIND.time}
        value={card.eventTime}
        onChange={card.pickEventTime}
      />
      {/* Who's coming is the form's own to set: its default, said here. */}
      <HoverWord word={KIND.whoComing}>
        <span tabIndex={0} aria-label={`${KIND.whoComing}: ${KIND.everyone}`}>
          <Chip
            label={KIND.everyone}
            lead={<Symbol name="people" size="regular" />}
          />
        </span>
      </HoverWord>
    </>
  );
}

/**
 * ⋯: Change before creating (Task side only), Add to next meeting's agenda,
 * Already done, Dismiss, and under a line, Report this.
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
            icon: "edit",
            disabled: card.busy,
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
            icon: "addToAgenda",
            disabled: card.busy,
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
      label: COPY.alreadyDone,
      icon: "done",
      disabled: card.busy,
      onSelect: async () => say(await card.alreadyDone()),
    },
    {
      label: COPY.dismiss,
      icon: "close",
      disabled: card.busy,
      onSelect: async () => say(await card.dismiss()),
    },
    ...(can("ai:use", permissions) && !reported.has(id)
      ? [
          "separator" as const,
          {
            label: AI_REPORT_COPY.action,
            icon: "report",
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
