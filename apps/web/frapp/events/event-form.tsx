"use client";

import { useMemo, useRef, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { postFromForm } from "@repo/chat-core/create-form";
import type { DispatchResult, EventInput } from "@repo/chat-core/dispatch";
import {
  checkEventForm,
  EVENT_FORM_LABELS,
  eventFormCardFor,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormSave,
  eventFormUnmet,
  calendarFormKey,
  eventFormSeriesLine,
  eventFormDated,
  eventFormRequiredEntries,
  eventFormRequiredMixed,
  eventFormTiming,
  eventFormWho,
  eventFormWhoEditable,
  withEventFormCalendarOnly,
  withEventFormEntryRequired,
  withEventFormEveryone,
  withEventFormRequired,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  type EventFormDraft,
  type EventFormField,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { localDateTimeToIso } from "@repo/chat-core/dispatch";
import {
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
import { createEventFromForm } from "@repo/hooks/event-form-create";
import {
  eventComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { eventCardFacts, eventCardType } from "@repo/chat-core/card-lines";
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
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import { RepeatPicker } from "../calendar/repeat-picker";
import { EventWhenControls } from "./event-when";
import { IconButton } from "../ui/icon-button";
import { Menu } from "../ui/menu";
import { Picker } from "../ui/picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import { FindTimePane, type PostFindTime } from "../chat/find-time-pane";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip, EventDot, EVENT_COLOR_CLASSES, eventColorOf } from "../ui/chip";
import { cn } from "../ui/cn";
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
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";
import { S } from "../ui/symbol";

type Problem = { field: EventFormField; text: string } | null;

/** Where a new event's card goes, when New event opens from a conversation. */
export type EventFormChat = {
  channelId: string;
  post: (input: EventInput) => Promise<DispatchResult>;
  /** Find a time instead (Paul, 12-07), whose vote posts here too. */
  findTime?: PostFindTime;
  /**
   * Puts an event that carries a card in the composer instead of making
   * it (#8187): it is made when that message is sent. One that can't carry
   * a card (dated, calendar-only) is still made at once.
   */
  stage?: (card: ComposerCard) => void;
  /** The waiting card's draft, opened again by its pencil: Edit event. */
  editing?: EventFormDraft;
};

/** What the create posts first: a conversation's plus prefill, a day, a name. */
export type EventFormPrefill = Parameters<typeof eventFormDraftFrom>[0];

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
  seedIn = "card",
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
  /**
   * Where a seeded form opens: grown inside an Ask card (`card`), or as New
   * event's own pane, filled in (`pane`: a suggested task's Create event,
   * #8159). Either way the draft is kept under the seed's key.
   */
  seedIn?: "card" | "pane";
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
      editing: chat?.editing,
    },
    "event",
    () => seed?.draft ?? template?.draft ?? eventFormDraftFrom(prefill),
  );
  const grants = useEventFormGrants();
  const [problem, setProblem] = useState<Problem>(null);
  const [finding, setFinding] = useState(false);
  const editing = chat?.editing !== undefined;
  const words = usePointWords();
  const typeId = kept.draft.eventTypeId ?? null;
  const types = useEventTypes({ enabled: Boolean(chat?.stage && typeId) });
  // From a conversation an event that can carry a card waits in the
  // composer; one that can't (dated, calendar-only, kept to some) is made.
  const preview = chat?.stage
    ? checkEventForm(kept.draft, {
        now: new Date(),
        setsRequirements: grants.setsRequirements,
      })
    : null;
  const stagesCard =
    preview !== null &&
    (!preview.ok || eventFormCardFor(preview.value) === "card");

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
    if (chat?.stage && card === "card" && body.start_time && body.end_time) {
      // Waits in the composer, drawn as its card will be (#8187).
      const stage = chat.stage;
      const input: EventInput = {
        ...body,
        start_time: body.start_time,
        end_time: body.end_time,
      };
      const type = typeId
        ? (types.data ?? []).find((entry) => entry.id === typeId)
        : undefined;
      const waiting = eventComposerCard(input, {
        type: eventCardType(type?.name, { required: input.is_mandatory }),
        facts: eventCardFacts(
          {
            event_id: "",
            name: input.name,
            start_time: input.start_time,
            end_time: input.end_time,
            location: input.location ?? null,
            point_value: input.point_value ?? 0,
            is_mandatory: input.is_mandatory ?? false,
            check_in_opens_minutes: 0,
            created_at: new Date().toISOString(),
          },
          new Date(),
          words,
        ),
        colour: type?.color_key ?? null,
      });
      kept.stage((held) => stage({ ...waiting, draft: held }));
      return;
    }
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
      // A Schedule's event posts its card with the create and answers with
      // its id for the link (#7590): `createEventFromForm` says how.
      const outcome = await createEventFromForm(body, {
        cardIn,
        template,
        create: (sent) => create.mutateAsync(sent),
        toast,
      });
      if (outcome.problem === null) {
        createdId.current = outcome.eventId;
        createdName.current = body.name;
      }
      return outcome.problem;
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
      heading={
        editing
          ? COMPOSER_CARD_WORDS.editTitle.event
          : seed && seedIn === "card"
            ? ACT_COPY.editing
            : EVENT_FORM_LABELS.newTitle
      }
      onFindTime={
        chat?.findTime && !editing ? () => setFinding(true) : undefined
      }
      actionLabel={
        editing
          ? COMPOSER_CARD_WORDS.update
          : seed && seedIn === "card"
            ? ACT_COPY.create_event
            : stagesCard
              ? COMPOSER_CARD_WORDS.addToMessage
              : EVENT_FORM_LABELS.create
      }
      hold={editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null}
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
        // Closing Edit event leaves the waiting card as it was.
        if (!seed && !editing) kept.drop();
        onClose();
      }}
      back={back}
      width={width}
      inCard={!!seed && seedIn === "card"}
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
  hold = null,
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
  /** Why the main button waits beyond the form's own rows. */
  hold?: string | null;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  const showsInOptions = useShowsInOptions();
  const titleRef = useFocusFirst();
  const types = useEventTypes().data ?? [];
  const who = useWhoChoices();
  const unmet = grants.hold ?? hold ?? eventFormUnmet(draft);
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
              className="fr:flex fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5"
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
          {draft.moreOpen || problem?.field === "checkIn" ? (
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
              {/* Whoever may save the form sets check-in (the create route
                  takes it from events:create), on an event that takes
                  attendance. */}
              {takes ? (
                <CheckInRows
                  draft={draft}
                  update={update}
                  problem={problemOf("checkIn")}
                />
              ) : null}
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
        <EventWhenControls draft={draft} update={update} />
      </PropertyRow>
      {/* A dated event doesn't repeat (#6098): its row isn't drawn. */}
      {eventFormDated(draft) ? null : (
        <PropertyRow
          label={EVENT_FORM_LABELS.repeats}
          problem={problemOf("repeat")}
        >
          <RepeatPicker
            owner="event"
            label={EVENT_FORM_LABELS.repeats}
            draft={draft.repeat}
            start={start}
            series={series}
            onChange={(repeat) => update({ ...draft, repeat })}
          />
        </PropertyRow>
      )}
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
          <RequiredControl
            draft={draft}
            update={update}
            nameOf={(kind, id) =>
              kind === "everyone"
                ? EVENT_FORM_LABELS.everyone(null)
                : who.nameOf(kind, id ?? "")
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

/**
 * Required (#7897): one switch while everyone invited is treated alike, and
 * a chooser of who must come, entry by entry, as today's attendance editor
 * sets it per role, tier and person. An event required for some and not
 * others says who and draws no switch, so one press can't flatten it.
 */
function RequiredControl({
  draft,
  update,
  nameOf,
}: {
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
  nameOf: (kind: "everyone" | "role" | "person", id?: string) => string;
}) {
  const entries = eventFormRequiredEntries(draft);
  const mixed = eventFormRequiredMixed(draft);
  const required = entries.filter((entry) => entry.required);
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:justify-end fr:gap-2">
      {mixed ? (
        <span className="fr:min-w-0 fr:truncate fr:text-label fr:text-text">
          {EVENT_FORM_LABELS.requiredSome(
            required.map((entry) => nameOf(entry.kind, entry.id)).join(", "),
          )}
        </span>
      ) : null}
      {entries.length > 1 ? (
        <Menu
          label={EVENT_FORM_LABELS.chooseRequired}
          entries={entries.map((entry) => ({
            label: nameOf(entry.kind, entry.id),
            icon: entry.kind === "person" ? <S.profile /> : <S.people />,
            checked: entry.required,
            onSelect: () =>
              update(withEventFormEntryRequired(draft, entry, !entry.required)),
          }))}
          trigger={
            <Button size="small">{EVENT_FORM_LABELS.chooseRequired}</Button>
          }
        />
      ) : null}
      {mixed ? null : (
        <Switch
          label={EVENT_FORM_LABELS.required}
          checked={draft.required}
          onCheckedChange={(on) => update(withEventFormRequired(draft, on))}
        />
      )}
    </div>
  );
}

/**
 * More options' Check-in (#7897), today's editor's: how many minutes early
 * it opens, and the zone members must be inside to check in, its name and
 * its corners. On an event that takes attendance, for whoever may save the
 * form.
 */
function CheckInRows({
  draft,
  update,
  problem,
}: {
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
  problem: string | null;
}) {
  const setPoint = (index: number, key: "lat" | "lng", value: string) =>
    update({
      ...draft,
      zone: draft.zone.map((point, at) =>
        at === index ? { ...point, [key]: value } : point,
      ),
    });
  return (
    <>
      <PropertyRow label={EVENT_FORM_LABELS.checkInOpens} problem={problem}>
        <TextField
          size="base"
          inputMode="numeric"
          aria-label={EVENT_FORM_LABELS.checkInOpens}
          value={draft.checkInOpens}
          onChange={(event) =>
            update({ ...draft, checkInOpens: event.target.value })
          }
          className="fr:w-16 fr:text-right"
        />
      </PropertyRow>
      <div className="fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:px-4 fr:py-3">
        <span className="fr:text-label fr:font-semibold fr:text-text">
          {EVENT_FORM_LABELS.zone}
        </span>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {EVENT_FORM_LABELS.zoneNote}
        </p>
        <TextField
          size="base"
          aria-label={EVENT_FORM_LABELS.zoneName}
          placeholder={EVENT_FORM_LABELS.zoneName}
          maxLength={120}
          value={draft.zoneName}
          onChange={(event) =>
            update({ ...draft, zoneName: event.target.value })
          }
        />
        {draft.zone.map((point, index) => (
          <div key={index} className="fr:flex fr:items-center fr:gap-2">
            <TextField
              size="base"
              inputMode="decimal"
              aria-label={EVENT_FORM_LABELS.zoneLat(index + 1)}
              placeholder={EVENT_FORM_LABELS.zoneLat(index + 1)}
              value={point.lat}
              onChange={(event) => setPoint(index, "lat", event.target.value)}
              className="fr:min-w-0 fr:flex-1"
            />
            <TextField
              size="base"
              inputMode="decimal"
              aria-label={EVENT_FORM_LABELS.zoneLng(index + 1)}
              placeholder={EVENT_FORM_LABELS.zoneLng(index + 1)}
              value={point.lng}
              onChange={(event) => setPoint(index, "lng", event.target.value)}
              className="fr:min-w-0 fr:flex-1"
            />
            <IconButton
              label={EVENT_FORM_LABELS.removeZonePoint(index + 1)}
              size="small"
              onClick={() =>
                update({
                  ...draft,
                  zone: draft.zone.filter((_, at) => at !== index),
                })
              }
            >
              <S.close aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <LinkButton
          className="fr:self-start"
          onClick={() =>
            update({ ...draft, zone: [...draft.zone, { lat: "", lng: "" }] })
          }
        >
          <S.plus aria-hidden="true" className="fr:size-icon" />
          {EVENT_FORM_LABELS.addZonePoint}
        </LinkButton>
      </div>
    </>
  );
}
