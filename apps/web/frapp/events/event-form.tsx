"use client";

import { useMemo, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import {
  localDateTimeToIso,
  type DispatchResult,
  type EventInput,
} from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  eventFormDraftFrom,
  eventFormNotInvited,
  eventFormUnmet,
  eventFormDated,
  eventFormRequiredEntries,
  eventFormRequiredMixed,
  eventFormRequiredPartly,
  eventFormTiming,
  eventFormWho,
  eventFormWhoEditable,
  withEventFormCalendarOnly,
  withEventFormEntryRequired,
  withEventFormEveryone,
  withEventFormInvited,
  withEventFormRequired,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  type EventFormDraft,
  type EventFormField,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import {
  useEventTypes,
  useMyPermissions,
  useViewerUserId,
  type EventType,
} from "@repo/hooks";
import { SHOWS_IN_AUTO, useShowsInOptions } from "@repo/hooks/channel-meeting";
import {
  useEventEditTarget,
  type EditableEvent,
} from "@repo/hooks/event-edit-target";
import {
  eventFormGrants,
  useEditEventForm,
  useNewEventForm,
  type EventFormGrants,
  type EventFormProblem,
} from "@repo/hooks/event-form";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { eventTicketEnd } from "@repo/hooks/event-ticket";
import {
  useWhoChoices,
  withNoBaseRoleChoice,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import { useEventWhoReach } from "@repo/hooks/event-who-reach";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  ACT_COPY,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  EVENT_NOTES_MAX_LENGTH,
  eventTakesAttendance,
  eventTypeColorKeyOrNull,
  MAX_CHECK_IN_OPENS_MINUTES,
  POINTS_ADJUSTMENT_MAX,
  type EventEditTarget,
} from "@repo/validation";
import { EventTicket } from "@repo/ui/web/event-ticket";
import { PaperChip } from "@repo/ui/web/paper-chip";
import { RepeatPicker } from "../calendar/repeat-picker";
import { EventWhenControls } from "./event-when";
import type { ActionFailure } from "@repo/ui/web/failure-toast";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu } from "@repo/ui/web/menu";
import { Picker } from "@repo/ui/web/picker";
import { SeriesQuestion } from "../calendar/series-question";
import { WhoFinder } from "../calendar/who-finder";
import type { PostFindTime } from "@repo/hooks/use-find-time-form";
import { FindTimePane } from "../chat/find-time-pane";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { goThenKeepFocus } from "@repo/ui/web/focus";
import { NumberField } from "@repo/ui/web/number-field";
import { FormPane, PropertyRow, useFocusFirst } from "../ui/form-pane";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { PaperField } from "@repo/ui/web/paper-field";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { toast } from "@repo/ui/web/toast";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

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
  stage?: (card: ComposerCard | null) => void;
  /** The waiting card's draft, opened again by its pencil: Edit event. */
  editing?: EventFormDraft;
};

/** What the create posts first: a conversation's plus prefill, a day, a name. */
export type EventFormPrefill = Parameters<typeof eventFormDraftFrom>[0];

/**
 * New event (R15Calendar, cutover 3A9, #7008): the event's own ticket to
 * fill in, its name and its type (which colors it), then When, Repeats, Where, Who,
 * Required, Points for coming, the details, and More options. Create stays
 * grey until there is a name and a time; everything else wrong is said
 * under its row when it is pressed. Opened from Calendar's New
 * (`/events?new=1`), a posted meeting's Add to Calendar, or chat's plus
 * (`chat`), where a card is posted when the event can carry one
 * (`eventFormCardFor`). A Find a time's Make the event opens it filled in
 * (`template`), under that card's own key, and its event posts its card to
 * that conversation, as legacy's editor does; `settle` then links it. The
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
  settle,
  seed,
}: {
  chat?: EventFormChat;
  prefill?: EventFormPrefill;
  /** Opened filled in by a Find a time's Make the event (#7590). */
  template?: EventFormTemplateOpening;
  /**
   * Filled in from a suggested task (#8159): its event as the form's draft,
   * kept under the suggestion's own key. Closing it asks, as New event does.
   */
  seed?: { draft: EventFormDraft; key: string };
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId?: string | null;
  onClose: () => void;
  /**
   * Where the window goes after a create lands, in place of `onClose`, with
   * the new event's id when the answer held it.
   */
  onCreated?: (eventId: string | null) => void;
  /** What the event made settles, whoever is looking (`useNewEventForm`). */
  settle?: (eventId: string | null, name: string) => void;
}) {
  const ownViewerId = useViewerUserId();
  const viewerId = givenViewerId !== undefined ? givenViewerId : ownViewerId;
  const grants = useEventFormGrants();
  const form = useNewEventForm({
    chat,
    prefill,
    template,
    seed,
    fromCard: false,
    viewerId,
    grants,
    onClose,
    onCreated,
    settle,
    toast,
    report: (error) =>
      Sentry.captureException(error, {
        tags: { plus_menu_form: "event" },
      }),
    lineTrack: "event-form: line",
  });
  const [finding, setFinding] = useState(false);

  if (finding && chat?.findTime) {
    return (
      <FindTimePane
        channelId={chat.channelId}
        viewerId={viewerId}
        post={chat.findTime}
        onBackToEvent={() => setFinding(false)}
        onDone={onClose}
      />
    );
  }

  return (
    <EventFormFrame
      heading={form.heading}
      onFindTime={
        chat?.findTime && !form.editing ? () => setFinding(true) : undefined
      }
      actionLabel={form.actionLabel}
      hold={form.hold}
      draft={form.draft}
      update={form.update}
      problem={form.problem}
      grants={grants}
      pending={form.pending}
      onAction={form.submit}
      restored={form.restored}
      onDiscard={form.discard}
      failure={form.failure}
      changed={form.changed}
    />
  );
}

/** Who may set Required and points (#3709), and whether writes are held. */
function useEventFormGrants(): EventFormGrants {
  const permissions = useMyPermissions().data?.permissions;
  const paid = usePaidWriteHold();
  return eventFormGrants(permissions, paid);
}

type Grants = EventFormGrants;

/** A change Frapp Intelligence drafted, and what it is kept under. */
type EventFormDrafted = Parameters<typeof useEditEventForm>[0]["drafted"];

/**
 * Edit, which is "this same form" (R15Calendar), at
 * `/events?event=<id>&edit=1`. It opens once the event, its series' head and
 * its next meetings are read (`useEventEditTarget`), then sends only what
 * changed; a change to a repeating event asks "Change which events?" first.
 */
export function EditEventPane({
  eventId,
  drafted,
  onClose,
  onSaved,
  settle,
}: {
  eventId: string;
  /** A change Frapp Intelligence drafted, which the form opens with. */
  drafted?: EventFormDrafted;
  onClose: () => void;
  /** After a save; `leave` when the event on screen may be gone. */
  onSaved: (leave: boolean) => void;
  /** What the save settles, whoever is looking (`useEditEventForm`). */
  settle?: (eventId: string | null) => void;
}) {
  const edit = useEventEditTarget(eventId);
  if (!edit.ready || !edit.target) {
    return (
      <Pane aria-label={EVENT_FORM_LABELS.editTitle}>
        <PaneHeader title={EVENT_FORM_LABELS.editTitle} compact />
        <PaneBody>
          {edit.gone ? (
            <EmptyLine line={EVENT_PAGE_WORDS.gone} />
          ) : edit.failed ? (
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
      drafted={drafted}
      onClose={onClose}
      onSaved={onSaved}
      settle={settle}
    />
  );
}

function EditEventForm({
  target,
  drafted,
  onClose,
  onSaved,
  settle,
}: {
  target: EventEditTarget<EditableEvent>;
  drafted?: EventFormDrafted;
  onClose: () => void;
  onSaved: (leave: boolean) => void;
  settle?: (eventId: string | null) => void;
}) {
  const grants = useEventFormGrants();
  const form = useEditEventForm({
    target,
    drafted,
    onClose,
    onSaved,
    settle,
    grants,
    toast,
  });

  return (
    <>
      <EventFormFrame
        heading={EVENT_FORM_LABELS.editTitle}
        actionLabel={EVENT_FORM_LABELS.save}
        draft={form.draft}
        update={form.update}
        problem={form.problem}
        grants={grants}
        series={form.series}
        pending={form.pending}
        onAction={form.submit}
        restored={form.restored}
        onDiscard={form.discard}
        failure={form.failure}
        changed={form.changed}
      />
      <SeriesQuestion
        open={form.asking}
        line={form.seriesLine}
        thisDay={target.event.start_time}
        onCancel={form.cancelAsking}
        onPick={form.pickScope}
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
  restored,
  onDiscard,
  failure,
  changed,
  onFindTime,
  hold = null,
}: {
  heading: string;
  actionLabel: string;
  /** From a conversation: the first row, Find a time instead. */
  onFindTime?: () => void;
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
  problem: EventFormProblem;
  grants: Grants;
  series?: Parameters<typeof RepeatPicker>[0]["series"];
  pending: boolean;
  onAction: () => void;
  restored: boolean;
  onDiscard: () => void;
  failure: ActionFailure | null;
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
  const reach = useEventWhoReach(draft.attendance);
  const unmet = grants.hold ?? hold ?? eventFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (field: EventFormField) =>
    problem?.field === field ? formProblemText(problem, words) : null;
  const pickedType = types.find((type) => type.id === draft.eventTypeId);
  const end = eventTicketEnd(draft.name, pickedType);
  const startIso = localDateTimeToIso(draft.date, draft.startTime || "00:00");
  const start = startIso ? new Date(startIso) : new Date();
  const listed = eventFormWho(draft.attendance);
  const whoEditable = eventFormWhoEditable(draft);
  const notInvited = reach.lines(eventFormNotInvited(draft));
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
      track="Event form submit"
      heading={heading}
      actionLabel={actionLabel}
      unmet={unmet}
      pending={pending || grants.loading}
      onAction={onAction}
      restored={restored}
      onDiscard={onDiscard}
      failure={failure}
      guard={guard}
      title={
        <>
          <EventTicket
            writing
            color={end.color}
            picture={pickedType ? end.picture : null}
            name={(at) => (
              <PaperField
                ref={titleRef}
                at={at}
                value={draft.name}
                onChange={(name) => update({ ...draft, name })}
                label={EVENT_FORM_LABELS.name}
                maxLength={EVENT_NAME_MAX_LENGTH}
                aria-invalid={problemOf("name") ? true : undefined}
              />
            )}
          >
            {types.length > 0 ? (
              <TypeChips
                types={types}
                picked={draft.eventTypeId}
                onPick={(type) =>
                  update(
                    withEventFormType(draft, type, grants.setsRequirements),
                  )
                }
              />
            ) : null}
          </EventTicket>
          {problemOf("name") ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problemOf("name")}
            </p>
          ) : null}
        </>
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
          {draft.notes === undefined ? null : (
            <Field label={ACT_COPY.field_change.notes}>
              <TextArea
                maxLength={EVENT_NOTES_MAX_LENGTH}
                value={draft.notes}
                onChange={(event) =>
                  update({ ...draft, notes: event.target.value })
                }
              />
            </Field>
          )}
          <div className="fr:flex fr:self-start">
            <LinkButton
              label={
                draft.moreOpen
                  ? EVENT_FORM_LABELS.fewerOptions
                  : EVENT_FORM_LABELS.moreOptions
              }
              aria-expanded={draft.moreOpen}
              onClick={() => update({ ...draft, moreOpen: !draft.moreOpen })}
            />
          </div>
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
          <LinkButton label={EVENT_FORM_LABELS.findTime} onClick={onFindTime} />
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
        <div className="fr:min-w-0 fr:flex-1">
          <TextField
            size="small"
            aria-label={EVENT_FORM_LABELS.where}
            placeholder={EVENT_FORM_LABELS.wherePlaceholder}
            maxLength={EVENT_LOCATION_MAX_LENGTH}
            value={draft.location}
            onChange={(event) =>
              update({ ...draft, location: event.target.value })
            }
          />
        </div>
      </PropertyRow>
      <PropertyRow
        folds
        label={EVENT_FORM_LABELS.who}
        problem={problemOf("who")}
      >
        {!whoEditable ? (
          <span className="fr:text-label fr:text-text-muted">
            {EVENT_FORM_LABELS.calendarOnlyWho}
          </span>
        ) : (
          <>
            {listed.everyone ? (
              <Chip
                label={EVENT_FORM_LABELS.everyone(null)}
                count={reach.everyone}
                onRemove={() =>
                  update(withEventFormWhoRemoved(draft, "everyone"))
                }
                removeLabel={EVENT_FORM_LABELS.removeWho(
                  EVENT_FORM_LABELS.everyone(null),
                )}
              />
            ) : (
              <LinkButton
                label={EVENT_FORM_LABELS.addEveryone}
                size="meta"
                onClick={(event) =>
                  goThenKeepFocus(event.currentTarget, () =>
                    update(withEventFormEveryone(draft)),
                  )
                }
              />
            )}
            {whoChips.map((chip) => {
              const name = who.nameOf(chip.kind, chip.id);
              const count =
                chip.kind === "role" ? reach.countOf(chip.id) : null;
              return (
                <Chip
                  label={name}
                  key={`${chip.kind}:${chip.id}`}
                  count={count}
                  onRemove={() =>
                    update(withEventFormWhoRemoved(draft, chip.kind, chip.id))
                  }
                  removeLabel={EVENT_FORM_LABELS.removeWho(name)}
                />
              );
            })}
            <WhoFinder
              label={EVENT_FORM_LABELS.addWho}
              choices={withNoBaseRoleChoice(who.choices, listed.roles)}
              loading={who.loading}
              picked={picked}
              onToggle={(choice, on) =>
                update(
                  on
                    ? withEventFormWhoAdded(draft, choice.kind, choice.id)
                    : withEventFormWhoRemoved(draft, choice.kind, choice.id),
                )
              }
              trigger={<Button label={EVENT_FORM_LABELS.addWho} size="small" />}
            />
          </>
        )}
      </PropertyRow>
      {notInvited.length > 0 ? (
        <PropertyRow folds label={EVENT_FORM_LABELS.notInvited}>
          {notInvited.map(({ id, count }) => (
            <Chip
              label={who.nameOf("role", id)}
              key={id}
              track="event-form: invite"
              count={count}
              offer={EVENT_FORM_LABELS.invite}
              onPress={() => update(withEventFormInvited(draft, id))}
            />
          ))}
        </PropertyRow>
      ) : null}
      {grants.setsRequirements && takes ? (
        <PropertyRow
          folds={eventFormRequiredEntries(draft).length > 1}
          label={EVENT_FORM_LABELS.required}
        >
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
          <NumberField
            label={EVENT_FORM_LABELS.points(words)}
            max={POINTS_ADJUSTMENT_MAX}
            value={draft.pointsInput}
            onChange={(pointsInput) => update({ ...draft, pointsInput })}
          />
        </PropertyRow>
      ) : null}
    </FormPane>
  );
}

/** The event's type, picked from the chapter's own on the ticket itself. */
function TypeChips({
  types,
  picked,
  onPick,
}: {
  types: readonly EventType[];
  picked: string | null;
  onPick: (type: EventType) => void;
}) {
  return (
    <div
      role="group"
      aria-label={EVENT_FORM_LABELS.types}
      className="fr:flex fr:flex-wrap fr:gap-2 fr:pointer-coarse:gap-y-3"
    >
      {types.map((type) => (
        <button
          key={type.id}
          type="button"
          {...pressAttributes("event-form: type")}
          aria-pressed={picked === type.id}
          onClick={() => onPick(type)}
          className={cn(PART_PRESS_CLASS, "fr:rounded-full")}
        >
          <PaperChip
            word={type.name}
            color={eventTypeColorKeyOrNull(type.color_key) ?? "plain"}
            picked={picked === type.id}
          />
        </button>
      ))}
    </div>
  );
}

/**
 * Required (#7897): one switch while everyone invited is treated alike, and
 * a chooser of who must come, entry by entry, as today's attendance editor
 * sets it per role, tier and person. An event required for some and not
 * others says who, and draws no switch where someone chose that entry by
 * entry, so one press can't flatten it.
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
  const required = entries.filter((entry) => entry.required);
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-wrap fr:items-center fr:justify-end fr:gap-2 fr:@max-property-fold:justify-start">
      {eventFormRequiredPartly(draft) ? (
        <span className="fr:max-w-full fr:truncate fr:text-label fr:text-text">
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
            track: "event-form: name of",
            icon:
              entry.kind === "person"
                ? ("profile" as const)
                : ("people" as const),
            checked: entry.required,
            onSelect: () =>
              update(withEventFormEntryRequired(draft, entry, !entry.required)),
          }))}
          trigger={
            <Button label={EVENT_FORM_LABELS.chooseRequired} size="small" />
          }
        />
      ) : null}
      {eventFormRequiredMixed(draft) ? null : (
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
        <NumberField
          label={EVENT_FORM_LABELS.checkInOpens}
          max={MAX_CHECK_IN_OPENS_MINUTES}
          value={draft.checkInOpens}
          onChange={(checkInOpens) => update({ ...draft, checkInOpens })}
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
            <div className="fr:min-w-0 fr:flex-1">
              <TextField
                size="base"
                inputMode="decimal"
                aria-label={EVENT_FORM_LABELS.zoneLat(index + 1)}
                placeholder={EVENT_FORM_LABELS.zoneLat(index + 1)}
                value={point.lat}
                onChange={(event) => setPoint(index, "lat", event.target.value)}
              />
            </div>
            <div className="fr:min-w-0 fr:flex-1">
              <TextField
                size="base"
                inputMode="decimal"
                aria-label={EVENT_FORM_LABELS.zoneLng(index + 1)}
                placeholder={EVENT_FORM_LABELS.zoneLng(index + 1)}
                value={point.lng}
                onChange={(event) => setPoint(index, "lng", event.target.value)}
              />
            </div>
            <IconButton
              symbol="close"
              track="event-form: remove zone point"
              label={EVENT_FORM_LABELS.removeZonePoint(index + 1)}
              onClick={() =>
                update({
                  ...draft,
                  zone: draft.zone.filter((_, at) => at !== index),
                })
              }
            />
          </div>
        ))}
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={EVENT_FORM_LABELS.addZonePoint}
            symbol="plus"
            onClick={() =>
              update({ ...draft, zone: [...draft.zone, { lat: "", lng: "" }] })
            }
          />
        </div>
      </div>
    </>
  );
}
