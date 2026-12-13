"use client";

import { useMemo, useRef, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { postFromForm } from "@repo/chat-core/create-form";
import type {
  DispatchResult,
  EventCardTrack,
  EventInput,
} from "@repo/chat-core/dispatch";
import {
  checkEventForm,
  EVENT_FORM_LABELS,
  eventFormCardFor,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormNoCardLine,
  eventFormSave,
  eventFormUnmet,
  calendarFormKey,
  eventFormSeriesLine,
  eventFormTiming,
  eventFormWho,
  eventFormWhoEditable,
  withEventFormCalendarOnly,
  withEventFormDate,
  withEventFormEnd,
  withEventFormEveryone,
  withEventFormRequired,
  withEventFormStart,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  type EventFormDraft,
  type EventFormField,
  type EventFormTemplate,
} from "@repo/chat-core/event-form";
import { localDateTimeToIso } from "@repo/chat-core/dispatch";
import {
  EVENT_CREATE_UNCONFIRMED,
  useActiveChapterId,
  useCreateEvent,
  useEventTypes,
  useMyPermissions,
  useNow,
  useUpdateEvent,
  useViewerUserId,
} from "@repo/hooks";
import { SHOWS_IN_AUTO, useShowsInOptions } from "@repo/hooks/channel-meeting";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import {
  useEventEditTarget,
  type EditableEvent,
} from "@repo/hooks/event-edit-target";
import { useWhoChoices, type WhoChoice } from "@repo/hooks/event-who-choices";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  ACT_COPY,
  can,
  CREATE_CARD_WORDS,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  eventTakesAttendance,
  leavesAfterSave,
  repeatEditSeriesOf,
  saveRequestFor,
  type EventEditScope,
  type EventEditTarget,
} from "@repo/validation";
import { RepeatPicker } from "../calendar/repeat-picker";
import { Picker } from "../ui/picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import { FindTimePane, type PostFindTime } from "../chat/find-time-pane";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip, EventDot, EVENT_COLOR_CLASSES, eventColorOf } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { TextArea, TextField } from "../ui/field";
import {
  FormPane,
  FormTitle,
  PropertyRow,
  useFocusFirst,
} from "../ui/form-pane";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { LinkButton } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

type Problem = { field: EventFormField; text: string } | null;

/** Where a new event's card goes, when New event opens from a conversation. */
export type EventFormChat = {
  channelId: string;
  post: (input: EventInput) => Promise<DispatchResult>;
  /** Find a time instead (Paul, 12-07), whose vote posts here too. */
  findTime?: PostFindTime;
};

/** What the create posts first: a conversation's plus prefill, a day, a name. */
export type EventFormPrefill = Parameters<typeof eventFormDraftFrom>[0];

/**
 * New event opened already filled in (#7590): a Find a time's Schedule
 * (`findTimeSchedule`). `track` is the conversation's card bookkeeping
 * (`useChatChannel().trackEventCard`), so the event's card lands in the
 * conversation as legacy's editor posts it.
 */
export type EventFormTemplateOpening = EventFormTemplate & {
  track: (channelId: string, name: string) => EventCardTrack;
};

/**
 * New event (R15Calendar, cutover 3A9, #7008): the name first and large,
 * the type chips (which colour the form), When, Repeats, Where, Who,
 * Required, Points for coming, the details, and More options. Create stays
 * grey until there is a name and a time; everything else wrong is said
 * under its row when it is pressed. Opened from Calendar's New
 * (`/events?new=1`), a posted meeting's Add to Calendar, or chat's plus
 * (`chat`), where a card is posted when the event can carry one
 * (`eventFormCardFor`). A Find a time's Schedule opens it filled in
 * (`template`), under that card's own key, and its event posts its card to
 * that conversation, as legacy's editor does; `onCreated` then links it. The
 * phone's twin is `apps/mobile/frapp/events/event-form-screen.tsx`; both
 * hold `@repo/chat-core/event-form`'s draft.
 */
export function NewEventPane({
  chat,
  prefill,
  template,
  viewerId: givenViewerId,
  onClose,
  onCreated,
  back,
  width,
  seed,
}: {
  chat?: EventFormChat;
  prefill?: EventFormPrefill;
  /** Opened filled in by a Find a time's Schedule (#7590). */
  template?: EventFormTemplateOpening;
  /**
   * Opened from an Ask card's Edit (#7367): the card's event as the form's
   * draft, kept under the card's own key. The form grows inside the card,
   * and Cancel keeps what was typed, so Edit opens on it again.
   */
  seed?: { draft: EventFormDraft; key: string };
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId?: string | null;
  onClose: () => void;
  /**
   * After a create lands, in place of `onClose`, with the new event's id
   * when the answer held it, and its name.
   */
  onCreated?: (eventId: string | null, name: string) => void;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
}) {
  const ownViewerId = useViewerUserId();
  const viewerId = givenViewerId !== undefined ? givenViewerId : ownViewerId;
  const chapterId = useActiveChapterId();
  const create = useCreateEvent();
  // The new event's id and name, for `onCreated` once the form is done.
  const createdId = useRef<string | null>(null);
  const createdName = useRef("");
  const kept = useCreateDraft<EventFormDraft>(
    {
      viewerId,
      channelId:
        seed?.key ??
        template?.key ??
        chat?.channelId ??
        calendarFormKey(chapterId, prefill?.name ? prefill.date : null),
      onDone: () =>
        onCreated
          ? onCreated(createdId.current, createdName.current)
          : onClose(),
    },
    "event",
    () => seed?.draft ?? template?.draft ?? eventFormDraftFrom(prefill),
  );
  const grants = useEventFormGrants();
  const [problem, setProblem] = useState<Problem>(null);
  const [finding, setFinding] = useState(false);

  const submit = () => {
    const checked = checkEventForm(kept.draft, {
      now: new Date(),
      setsRequirements: grants.setsRequirements,
    });
    if (!checked.ok) {
      setProblem({ field: checked.field, text: checked.problem });
      return;
    }
    setProblem(null);
    const body = checked.value;
    // Where its card goes: the plus's conversation, or the one a Find a
    // time's Schedule came from.
    const cardIn = chat?.channelId ?? template?.channelId ?? null;
    const card = cardIn ? eventFormCardFor(body) : null;
    if (chat && card === "card" && body.start_time && body.end_time) {
      void kept.send(() =>
        postFromForm(
          () =>
            chat.post({
              ...body,
              start_time: body.start_time!,
              end_time: body.end_time!,
            }),
          CREATE_CARD_WORDS.eventUnconfirmed,
          {
            report: (error) =>
              Sentry.captureException(error, {
                tags: { plus_menu_form: "event" },
              }),
            lasting: (line) => toast({ line, lasting: true }),
          },
        ),
      );
      return;
    }
    void kept.send(async () => {
      // A Schedule's event posts its card with the create, keyed so the
      // conversation's placeholder becomes it (`trackEventCard`), and
      // answers with its id for the link (#7590).
      const tracked =
        template && cardIn && card === "card"
          ? template.track(cardIn, body.name)
          : null;
      try {
        const created = (await create.mutateAsync(
          tracked && cardIn
            ? {
                ...body,
                channel_id: cardIn,
                client_message_id: tracked.clientMessageId,
              }
            : body,
        )) as { id?: unknown } | undefined;
        toast({
          line:
            card && card !== "card"
              ? eventFormNoCardLine(body.name, card)
              : EVENT_FORM_LABELS.created(body.name),
        });
        createdId.current = typeof created?.id === "string" ? created.id : null;
        createdName.current = body.name;
        return null;
      } catch (error) {
        // The answer was lost: it may exist, so the form closes and says to
        // check, as `postFromForm` does, rather than inviting a second (#1717).
        if (
          error instanceof Error &&
          error.message === EVENT_CREATE_UNCONFIRMED
        ) {
          tracked?.lost();
          toast({ line: EVENT_CREATE_UNCONFIRMED, lasting: true });
          return null;
        }
        tracked?.failed();
        return errorCopy(error, CREATE_CARD_WORDS.postFailed);
      }
    });
  };

  if (finding && chat?.findTime) {
    return (
      <FindTimePane
        channelId={chat.channelId}
        post={chat.findTime}
        onBackToEvent={() => setFinding(false)}
        onClose={onClose}
        back={back}
      />
    );
  }

  return (
    <EventFormFrame
      heading={seed ? ACT_COPY.editing : EVENT_FORM_LABELS.newTitle}
      onFindTime={chat?.findTime ? () => setFinding(true) : undefined}
      actionLabel={seed ? ACT_COPY.create_event : EVENT_FORM_LABELS.create}
      draft={kept.draft}
      update={(next) => {
        setProblem(null);
        kept.update(next);
      }}
      problem={problem}
      grants={grants}
      pending={kept.posting}
      onAction={submit}
      onClose={() => {
        if (!seed) kept.drop();
        onClose();
      }}
      back={back}
      width={width}
      inCard={!!seed}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      // From a card, Cancel keeps what was typed for its next Edit, so
      // there is nothing to warn about losing.
      changed={seed ? false : kept.changed}
    />
  );
}

/** Who may set Required and points (#3709), and whether writes are held. */
function useEventFormGrants() {
  const permissions = useMyPermissions().data?.permissions;
  const paid = usePaidWriteHold();
  return {
    setsRequirements: can("events:update", permissions),
    hold: paid.hold,
    loading: paid.loading,
  };
}

type Grants = ReturnType<typeof useEventFormGrants>;

/**
 * Edit, which is "this same form" (R15Calendar), at
 * `/events?event=<id>&edit=1`. It opens once the event, its series' head and
 * its next meetings are read (`useEventEditTarget`), then sends only what
 * changed; a change to a repeating event asks "Change which events?" first.
 */
export function EditEventPane({
  eventId,
  onClose,
  onSaved,
}: {
  eventId: string;
  onClose: () => void;
  /** After a save; `leave` when the event on screen may be gone. */
  onSaved: (leave: boolean) => void;
}) {
  const edit = useEventEditTarget(eventId);
  if (!edit.ready || !edit.target) {
    return (
      <Pane aria-label={EVENT_FORM_LABELS.editTitle}>
        <PaneHeader
          title={EVENT_FORM_LABELS.editTitle}
          onClose={onClose}
          compact
        />
        <PaneBody>
          {edit.failed ? (
            <ErrorCard
              title={EVENT_FORM_LABELS.cantOpen}
              retrying={false}
              onRetry={edit.retry}
            />
          ) : (
            <Skeleton label={EVENT_FORM_LABELS.opening}>
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" />
            </Skeleton>
          )}
        </PaneBody>
      </Pane>
    );
  }
  return (
    <EditEventForm
      // A save, or anyone else's, opens the form on what is now stored.
      key={JSON.stringify(edit.target.event)}
      target={edit.target}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function EditEventForm({
  target,
  onClose,
  onSaved,
}: {
  target: EventEditTarget<EditableEvent>;
  onClose: () => void;
  onSaved: (leave: boolean) => void;
}) {
  const viewerId = useViewerUserId();
  const update = useUpdateEvent();
  const grants = useEventFormGrants();
  // A save hands its answer to `onSaved` rather than `onClose`, once.
  const after = useRef<() => void>(onClose);
  const kept = useCreateDraft<EventFormDraft>(
    {
      viewerId,
      channelId: `edit:${target.event.id}`,
      onDone: () => after.current(),
    },
    "event",
    () => eventFormDraftOf(target.event, target.seriesRule),
  );
  const [problem, setProblem] = useState<Problem>(null);
  const [asking, setAsking] = useState<ReturnType<typeof eventFormSave> | null>(
    null,
  );

  const send = (
    patchScope: Extract<ReturnType<typeof eventFormSave>, { kind: "save" }>,
    scope: EventEditScope,
  ) => {
    const request = saveRequestFor(target, patchScope.patch, scope);
    void kept.send(async () => {
      try {
        const saved = (await update.mutateAsync({
          id: request.id,
          body: { ...request.body, scope: request.scope } as Parameters<
            typeof update.mutateAsync
          >[0]["body"],
        })) as { id?: unknown } | undefined;
        toast({ line: EVENT_FORM_LABELS.saved });
        const leave = leavesAfterSave(
          request,
          target,
          typeof saved?.id === "string" ? saved.id : null,
        );
        after.current = () => onSaved(leave);
        return null;
      } catch (error) {
        return errorCopy(
          error,
          scope === "series" && patchScope.scope === "ask"
            ? EVENT_FORM_LABELS.seriesRefused
            : EVENT_FORM_LABELS.cantSave,
        );
      }
    });
  };

  const submit = () => {
    const outcome = eventFormSave(target, kept.draft, {
      now: new Date(),
      setsRequirements: grants.setsRequirements,
    });
    if (outcome.kind === "refused") {
      setProblem({ field: outcome.field, text: outcome.problem });
      return;
    }
    if (outcome.kind === "conflict") {
      setProblem({ field: "when", text: outcome.problem });
      return;
    }
    setProblem(null);
    if (outcome.kind === "unchanged") {
      kept.drop();
      onClose();
      return;
    }
    if (outcome.scope === "ask") {
      setAsking(outcome);
      return;
    }
    send(outcome, outcome.scope);
  };

  const now = new Date(useNow());
  const start = localDateTimeToIso(
    kept.draft.date,
    kept.draft.startTime || "00:00",
  );
  const series = repeatEditSeriesOf(
    target,
    start ? new Date(start) : new Date(target.event.start_time),
    now,
  );

  return (
    <>
      <EventFormFrame
        heading={EVENT_FORM_LABELS.editTitle}
        actionLabel={EVENT_FORM_LABELS.save}
        draft={kept.draft}
        update={(next) => {
          setProblem(null);
          kept.update(next);
        }}
        problem={problem}
        grants={grants}
        series={series}
        pending={kept.posting}
        onAction={submit}
        onClose={() => {
          kept.drop();
          onClose();
        }}
        restored={kept.restored}
        onDiscard={kept.discard}
        failure={kept.failure}
        changed={kept.changed}
        width="fill"
      />
      <SeriesQuestion
        open={asking !== null}
        line={eventFormSeriesLine(kept.draft)}
        thisDay={target.event.start_time}
        onCancel={() => setAsking(null)}
        onPick={(scope) => {
          const outcome = asking;
          setAsking(null);
          if (outcome?.kind === "save") send(outcome, scope);
        }}
      />
    </>
  );
}

/** The rows of New event and Edit, in R15Calendar's order. */
function EventFormFrame({
  heading,
  actionLabel,
  draft,
  update,
  problem,
  grants,
  series,
  pending,
  onAction,
  onClose,
  back,
  width,
  restored,
  onDiscard,
  failure,
  changed,
  onFindTime,
  inCard,
}: {
  heading: string;
  actionLabel: string;
  /** Grown inside an Ask card (`FormPane`'s `inCard`). */
  inCard?: boolean;
  /** From a conversation: the first row, Find a time instead. */
  onFindTime?: () => void;
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
  problem: Problem;
  grants: Grants;
  series?: Parameters<typeof RepeatPicker>[0]["series"];
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  width?: "side" | "fill";
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  changed: boolean;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const showsInOptions = useShowsInOptions();
  const titleRef = useFocusFirst();
  const types = useEventTypes().data ?? [];
  const who = useWhoChoices();
  const unmet = grants.hold ?? eventFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (field: EventFormField) =>
    problem?.field === field ? formProblemText(problem, words) : null;
  const pickedType = types.find((type) => type.id === draft.eventTypeId);
  const colour = eventColorOf(pickedType?.color_key);
  const startIso = localDateTimeToIso(draft.date, draft.startTime || "00:00");
  const start = startIso ? new Date(startIso) : new Date();
  const listed = eventFormWho(draft.attendance);
  const whoEditable = eventFormWhoEditable(draft);
  const takes = eventTakesAttendance({
    timing: eventFormTiming(draft),
    calendar_only: draft.attendance.calendarOnly === true,
  });
  const picked = (choice: WhoChoice) =>
    choice.kind === "role"
      ? listed.roles.includes(choice.id)
      : listed.people.includes(choice.id);
  const whoChips = useMemo(
    () => [
      ...listed.roles.map((id) => ({ kind: "role" as const, id })),
      ...listed.people.map((id) => ({ kind: "person" as const, id })),
    ],
    [listed.roles, listed.people],
  );

  return (
    <FormPane
      heading={heading}
      actionLabel={actionLabel}
      unmet={unmet}
      pending={pending || grants.loading}
      onAction={onAction}
      onClose={onClose}
      back={back}
      width={width}
      inCard={inCard}
      restored={restored}
      onDiscard={onDiscard}
      failure={failure}
      guard={guard}
      title={
        <div className="fr:flex fr:flex-col fr:gap-3">
          <FormTitle
            ref={titleRef}
            value={draft.name}
            maxLength={EVENT_NAME_MAX_LENGTH}
            aria-label={EVENT_FORM_LABELS.name}
            aria-invalid={problemOf("name") ? true : undefined}
            placeholder={EVENT_FORM_LABELS.name}
            onChange={(event) => update({ ...draft, name: event.target.value })}
          />
          {/* The type's colour under the name: the colour follows the type. */}
          <span
            aria-hidden="true"
            className={cn(
              "fr:block fr:h-0.5 fr:rounded-full",
              colour ? EVENT_COLOR_CLASSES[colour] : "fr:bg-line",
            )}
          />
          {problemOf("name") ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problemOf("name")}
            </p>
          ) : null}
          {types.length > 0 ? (
            <div
              role="group"
              aria-label={EVENT_FORM_LABELS.types}
              className="fr:flex fr:flex-wrap fr:gap-1.5"
            >
              {types.map((type) => {
                const dot = eventColorOf(type.color_key);
                return (
                  <Chip
                    key={type.id}
                    pressed={draft.eventTypeId === type.id}
                    lead={dot ? <EventDot type={dot} /> : undefined}
                    onPress={() =>
                      update(
                        withEventFormType(draft, type, grants.setsRequirements),
                      )
                    }
                  >
                    {type.name}
                  </Chip>
                );
              })}
            </div>
          ) : null}
        </div>
      }
      after={
        <>
          <TextArea
            aria-label={EVENT_FORM_LABELS.details}
            placeholder={EVENT_FORM_LABELS.detailsPlaceholder}
            maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
            value={draft.description}
            onChange={(event) =>
              update({ ...draft, description: event.target.value })
            }
          />
          {problemOf("details") ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problemOf("details")}
            </p>
          ) : null}
          <LinkButton
            className="fr:self-start"
            aria-expanded={draft.moreOpen}
            onClick={() => update({ ...draft, moreOpen: !draft.moreOpen })}
          >
            {draft.moreOpen
              ? EVENT_FORM_LABELS.fewerOptions
              : EVENT_FORM_LABELS.moreOptions}
          </LinkButton>
          {draft.moreOpen ? (
            <div className="fr:flex fr:flex-col fr:rounded-pane fr:border fr:border-line">
              <PropertyRow label={EVENT_FORM_LABELS.tentative}>
                <Switch
                  label={EVENT_FORM_LABELS.tentative}
                  checked={draft.tentative}
                  onCheckedChange={(tentative) =>
                    update({ ...draft, tentative })
                  }
                />
              </PropertyRow>
              <PropertyRow label={EVENT_FORM_LABELS.calendarOnly}>
                <Switch
                  label={EVENT_FORM_LABELS.calendarOnly}
                  checked={draft.attendance.calendarOnly === true}
                  onCheckedChange={(on) =>
                    update(withEventFormCalendarOnly(draft, on))
                  }
                />
              </PropertyRow>
              {grants.setsRequirements ? (
                <PropertyRow label={EVENT_FORM_LABELS.showsIn}>
                  <Picker
                    label={EVENT_FORM_LABELS.showsIn}
                    value={draft.showsIn ?? SHOWS_IN_AUTO}
                    options={showsInOptions}
                    align="end"
                    onChange={(value) =>
                      update({
                        ...draft,
                        showsIn: value === SHOWS_IN_AUTO ? null : value,
                      })
                    }
                  />
                </PropertyRow>
              ) : null}
            </div>
          ) : null}
        </>
      }
    >
      {onFindTime ? (
        <div className="fr:flex fr:min-h-row fr:items-center fr:px-4">
          <LinkButton onClick={onFindTime}>
            {EVENT_FORM_LABELS.findTime}
          </LinkButton>
        </div>
      ) : null}
      <PropertyRow label={EVENT_FORM_LABELS.when} problem={problemOf("when")}>
        <DateField
          label={EVENT_FORM_LABELS.day}
          value={draft.date || null}
          onChange={(date) => update(withEventFormDate(draft, date))}
        />
        {draft.allDay ? (
          <>
            <span className="fr:text-label fr:text-text-muted">
              {EVENT_FORM_LABELS.to}
            </span>
            <DateField
              label={EVENT_FORM_LABELS.lastDay}
              value={draft.lastDay ?? draft.date ?? null}
              min={draft.date || undefined}
              onChange={(lastDay) =>
                update({
                  ...draft,
                  lastDay: lastDay === draft.date ? null : lastDay,
                })
              }
            />
          </>
        ) : (
          <>
            <TimeField
              label={EVENT_FORM_LABELS.starts}
              value={draft.startTime || null}
              onChange={(time) => update(withEventFormStart(draft, time))}
            />
            <span className="fr:text-label fr:text-text-muted">
              {EVENT_FORM_LABELS.to}
            </span>
            <TimeField
              label={EVENT_FORM_LABELS.ends}
              value={draft.endTime || null}
              anchor={draft.startTime || undefined}
              onChange={(time) => update(withEventFormEnd(draft, time))}
            />
          </>
        )}
      </PropertyRow>
      <PropertyRow
        label={EVENT_FORM_LABELS.repeats}
        problem={problemOf("repeat")}
      >
        {draft.allDay ? null : (
          <RepeatPicker
            owner="event"
            label={EVENT_FORM_LABELS.repeats}
            draft={draft.repeat}
            start={start}
            series={series}
            onChange={(repeat) => update({ ...draft, repeat })}
          />
        )}
        <span className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
          {EVENT_FORM_LABELS.allDay}
          <Switch
            label={EVENT_FORM_LABELS.allDay}
            checked={draft.allDay}
            onCheckedChange={(allDay) => update({ ...draft, allDay })}
          />
        </span>
      </PropertyRow>
      <PropertyRow label={EVENT_FORM_LABELS.where} problem={problemOf("where")}>
        <TextField
          size="base"
          aria-label={EVENT_FORM_LABELS.where}
          placeholder={EVENT_FORM_LABELS.wherePlaceholder}
          maxLength={EVENT_LOCATION_MAX_LENGTH}
          value={draft.location}
          onChange={(event) =>
            update({ ...draft, location: event.target.value })
          }
          className="fr:min-w-0 fr:flex-1"
        />
      </PropertyRow>
      <PropertyRow label={EVENT_FORM_LABELS.who} problem={problemOf("who")}>
        {!whoEditable ? (
          <span className="fr:text-label fr:text-text-muted">
            {EVENT_FORM_LABELS.calendarOnlyWho}
          </span>
        ) : (
          <>
            {listed.everyone ? (
              <Chip
                onRemove={() =>
                  update(withEventFormWhoRemoved(draft, "everyone"))
                }
                removeLabel={EVENT_FORM_LABELS.removeWho(
                  EVENT_FORM_LABELS.everyone(null),
                )}
              >
                {EVENT_FORM_LABELS.everyone(who.memberCount)}
              </Chip>
            ) : (
              <LinkButton
                size="meta"
                onClick={() => update(withEventFormEveryone(draft))}
              >
                {EVENT_FORM_LABELS.addEveryone}
              </LinkButton>
            )}
            {whoChips.map((chip) => {
              const name = who.nameOf(chip.kind, chip.id);
              return (
                <Chip
                  key={`${chip.kind}:${chip.id}`}
                  onRemove={() =>
                    update(withEventFormWhoRemoved(draft, chip.kind, chip.id))
                  }
                  removeLabel={EVENT_FORM_LABELS.removeWho(name)}
                >
                  {name}
                </Chip>
              );
            })}
            <WhoFinder
              label={EVENT_FORM_LABELS.addWho}
              choices={who.choices}
              loading={who.loading}
              picked={picked}
              onToggle={(choice, on) =>
                update(
                  on
                    ? withEventFormWhoAdded(draft, choice.kind, choice.id)
                    : withEventFormWhoRemoved(draft, choice.kind, choice.id),
                )
              }
              trigger={<Button size="small">{EVENT_FORM_LABELS.addWho}</Button>}
            />
          </>
        )}
      </PropertyRow>
      {grants.setsRequirements && takes ? (
        <PropertyRow label={EVENT_FORM_LABELS.required}>
          <Switch
            label={EVENT_FORM_LABELS.required}
            checked={draft.required}
            onCheckedChange={(required) =>
              update(withEventFormRequired(draft, required))
            }
          />
        </PropertyRow>
      ) : null}
      {grants.setsRequirements && takes ? (
        <PropertyRow
          label={EVENT_FORM_LABELS.points(words)}
          problem={problemOf("points")}
        >
          <TextField
            size="base"
            inputMode="numeric"
            aria-label={EVENT_FORM_LABELS.points(words)}
            value={draft.pointsInput}
            onChange={(event) =>
              update({ ...draft, pointsInput: event.target.value })
            }
            className="fr:w-16 fr:text-right"
          />
        </PropertyRow>
      ) : null}
    </FormPane>
  );
}
