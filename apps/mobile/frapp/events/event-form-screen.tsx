import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import {
  localDateTimeToIso,
  type DispatchResult,
  type EventInput,
} from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  eventFormDraftFrom,
  eventFormInvitedBeside,
  eventFormNotInvited,
  eventFormUnmet,
  eventFormDated,
  eventFormRequiredEntries,
  eventFormRequiredMixed,
  eventFormTiming,
  eventFormWho,
  eventFormWhoEditable,
  withEventFormCalendarOnly,
  withEventFormEntryRequired,
  withEventFormTiming,
  withEventFormDate,
  withEventFormEnd,
  withEventFormEveryone,
  withEventFormInvited,
  withEventFormRequired,
  withEventFormStart,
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
import { eventTicketEnd } from "@repo/hooks/event-ticket";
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
import {
  useWhoChoices,
  withNoBaseRoleChoice,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import {
  useEventWhoReach,
  type EventWhoReach,
} from "@repo/hooks/event-who-reach";
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  eventTakesAttendance,
  eventTypeColorKeyOrNull,
  type EventTiming,
  type EventEditTarget,
  type RepeatEditSeries,
} from "@repo/validation";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { PaperChip } from "@repo/ui/phone/paper-chip";
import {
  ChoiceRow,
  PickRow,
  ProblemLine,
  SwitchRow,
} from "../calendar/form-rows";
import { TypeRow } from "@repo/ui/phone/form-row";
import { RepeatRow } from "../calendar/repeat-row";
import { SeriesQuestion } from "../calendar/series-question";
import { WhenRow } from "../calendar/when-row";
import { LeftOutList } from "../calendar/left-out-list";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import type { PostFindTime } from "@repo/hooks/use-find-time-form";
import { FindTimeScreen } from "../chat/find-time-form";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { SHOWS_IN_AUTO, useShowsInOptions } from "@repo/hooks/channel-meeting";
import { Checkbox } from "@repo/ui/phone/checkbox";
import {
  useFailureToast,
  type ActionFailure,
} from "@repo/ui/phone/failure-toast";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SpokenTitle } from "../ui/header";
import { PaperField } from "@repo/ui/phone/paper-field";
import { pressTag } from "@repo/ui/phone/press-name";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { toast } from "@repo/ui/phone/toast";
import { touchReach } from "@repo/ui/phone/touch";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

/**
 * Where a new event's card goes, when New event opens from a conversation's
 * plus, and what holds the commit there (the plus's own rules: a role, a
 * module, the connection).
 */
export type EventFormChat = {
  channelId: string;
  /** The conversation's viewer, so the plus's Draft mark finds this draft. */
  viewerId: string | null;
  post: (input: EventInput) => Promise<DispatchResult>;
  hold?: { refused: string | null; loading: boolean };
  /**
   * Posts a Find a time card into the conversation: with it, New event
   * offers "Find a time instead" (#7490), as web's does from chat.
   */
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

/** What the create starts from: a day, a name. */
export type EventFormPrefill = Parameters<typeof eventFormDraftFrom>[0];

/**
 * New event on the phone (R15Calendar, "New event on the phone: the same
 * fields in the same order, as rows"; cutover 3A9, #7008), web's
 * `NewEventPane` (`apps/web/frapp/events/event-form.tsx`) as a pushed
 * screen: the event's own ticket to fill in, its name and its type, then the
 * rows, each opening its own picker, with Cancel and Create in the bar.
 * Create stays grey until there is a name and a time; everything else wrong
 * is said under its group when it is pressed. Both apps hold
 * `@repo/chat-core/event-form`'s draft and ask it everything.
 *
 * Opened from Calendar's New (`/event-new`), a posted meeting's Add to
 * Calendar (`?day=`), or chat's plus (`chat`), where a card is posted when
 * the event can carry one (`eventFormCardFor`), as web decides. A Find a
 * time's Schedule opens it filled in (`template`, `?schedule=`), under that
 * card's own key, posting the event's card to that conversation; its
 * `settle` then links the event to the card, as web's does.
 */
export function NewEventScreen({
  chat,
  prefill,
  template,
  onClose,
  onCreated,
  settle,
  seed,
  seedIn = "card",
}: {
  chat?: EventFormChat;
  prefill?: EventFormPrefill;
  /** Opened filled in by a Find a time's Make the event (#7590). */
  template?: EventFormTemplateOpening;
  onClose: () => void;
  /**
   * Where the screen goes after a create lands, in place of `onClose`, with
   * the new event's id when the answer held it.
   */
  onCreated?: (eventId: string | null) => void;
  /** What the event made settles, whoever is looking (`useNewEventForm`). */
  settle?: (eventId: string | null, name: string) => void;
  /**
   * Opened from an Ask card's Edit (#7367), as web's `NewEventPane`: the
   * card's event as the draft, kept under the card's own key, and its
   * Cancel keeps what was typed for the next Edit.
   */
  seed?: { draft: EventFormDraft; key: string };
  /**
   * Where a seeded form comes from: an Ask card's Edit (`card`), or a
   * suggested task's Create event (`screen`, #8159), which is New event
   * itself, filled in, whose close asks before it drops what was typed.
   * Either way the draft is kept under the seed's key.
   */
  seedIn?: "card" | "screen";
}) {
  const fromCard = !!seed && seedIn === "card";
  const ownViewerId = useViewerUserId();
  const viewerId = chat ? chat.viewerId : ownViewerId;
  const grants = useEventFormGrants(chat?.hold);
  const form = useNewEventForm({
    chat,
    prefill,
    template,
    seed,
    fromCard,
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
    lineTrack: "event-form-screen: line",
  });
  // Find a time swapped in place of the form (#7490); both drafts are kept.
  const [findingTime, setFindingTime] = useState(false);

  if (findingTime && chat?.findTime) {
    return (
      <FindTimeScreen
        channelId={chat.channelId}
        viewerId={viewerId}
        post={chat.findTime}
        onBackToEvent={() => setFindingTime(false)}
        onClose={onClose}
      />
    );
  }

  return (
    <EventFormFrame
      heading={form.heading}
      onFindTime={
        chat?.findTime && !seed && !form.editing
          ? () => setFindingTime(true)
          : undefined
      }
      actionLabel={form.actionLabel}
      hold={form.hold}
      draft={form.draft}
      update={form.update}
      problem={form.problem}
      grants={grants}
      pending={form.pending}
      onAction={form.submit}
      onClose={form.close}
      restored={form.restored}
      onDiscard={form.discard}
      failure={form.failure}
      changed={form.changed}
    />
  );
}

/**
 * Who may set Required and points (#3709), and what holds the commit: the
 * plus's own rules when opened from chat, then the chapter's subscription
 * (#841), as on web.
 */
function useEventFormGrants(plus?: {
  refused: string | null;
  loading: boolean;
}): EventFormGrants {
  const permissions = useMyPermissions().data?.permissions;
  const paid = usePaidWriteHold();
  return eventFormGrants(permissions, paid, plus);
}

type Grants = EventFormGrants;

/**
 * Edit, "this same form" (R15Calendar), at `/event-edit?id=<id>`, web's
 * `EditEventPane`. It opens once the event, its series' head and its next
 * meetings are read (`useEventEditTarget`), then sends only what changed; a
 * change to a repeating event asks "Change which events?" first.
 */
export function EditEventScreen({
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
      <Screen
        bar={{ onCancel: onClose }}
        header={<SpokenTitle title={EVENT_FORM_LABELS.editTitle} />}
      >
        <View style={styles.form}>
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
        </View>
      </Screen>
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
  const grants = useEventFormGrants();
  const form = useEditEventForm({
    target,
    onClose,
    onSaved,
    grants,
    toast,
  });

  return (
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
      onClose={form.close}
      restored={form.restored}
      onDiscard={form.discard}
      failure={form.failure}
      changed={form.changed}
      question={
        <SeriesQuestion
          open={form.asking}
          line={form.seriesLine}
          thisDay={target.event.start_time}
          onCancel={form.cancelAsking}
          onPick={form.pickScope}
        />
      }
    />
  );
}

/** Who's row: Everyone, then each role and person named, in that order. */
function whoLine(
  draft: EventFormDraft,
  who: ReturnType<typeof useWhoChoices>,
  reach: EventWhoReach,
): string | null {
  if (!eventFormWhoEditable(draft)) return EVENT_FORM_LABELS.calendarOnlyWho;
  const listed = eventFormWho(draft.attendance);
  const names = [
    ...(listed.everyone ? [EVENT_FORM_LABELS.everyone(reach.everyone)] : []),
    ...listed.roles.map((id) =>
      EVENT_FORM_LABELS.whoCount(who.nameOf("role", id), reach.countOf(id)),
    ),
    ...listed.people.map((id) => who.nameOf("person", id)),
  ];
  return names.length > 0 ? names.join(", ") : null;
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
  restored,
  onDiscard,
  failure,
  changed,
  question,
  onFindTime,
  hold = null,
}: {
  heading: string;
  actionLabel: string;
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
  problem: EventFormProblem;
  grants: Grants;
  series?: RepeatEditSeries;
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  restored: boolean;
  onDiscard: () => void;
  failure: ActionFailure | null;
  changed: boolean;
  /** Edit's "Change which events?", drawn over the form. */
  question?: ReactNode;
  /** "Find a time instead", above the times: only from a conversation. */
  onFindTime?: () => void;
  /** Why the main button waits beyond the form's own rows. */
  hold?: string | null;
}) {
  const words = usePointWords();
  const guard = useUnsavedGuard({ changed });
  useFailureToast(failure, {
    track: "event-form-screen: failed",
    retry: () => {
      if (!unmet && !pending) onAction();
    },
  });
  const showsInOptions = useShowsInOptions();
  const types = useEventTypes().data ?? [];
  const who = useWhoChoices();
  const reach = useEventWhoReach(draft.attendance);
  const unmet = grants.hold ?? hold ?? eventFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (...fields: EventFormField[]) =>
    problem && fields.includes(problem.field)
      ? formProblemText(problem, words)
      : null;
  const pickedType = types.find((type) => type.id === draft.eventTypeId);
  const end = eventTicketEnd(draft.name, pickedType);
  const startIso = localDateTimeToIso(draft.date, draft.startTime || "00:00");
  const start = startIso ? new Date(startIso) : new Date();
  const listed = eventFormWho(draft.attendance);
  const whoEditable = eventFormWhoEditable(draft);
  const beside = eventFormInvitedBeside(draft);
  const leftOut = reach
    .lines([...eventFormNotInvited(draft), ...beside])
    .map((line) => ({
      ...line,
      name: who.nameOf("role", line.id),
      added: beside.includes(line.id),
    }));
  const takes = eventTakesAttendance({
    timing: eventFormTiming(draft),
    calendar_only: draft.attendance.calendarOnly === true,
  });
  const picked = (choice: WhoChoice) =>
    choice.kind === "role"
      ? listed.roles.includes(choice.id)
      : listed.people.includes(choice.id);
  const sets = grants.setsRequirements && takes;

  return (
    <Screen
      bar={{
        onCancel: () => guard.attempt(onClose),
        main: {
          track: "event-form-screen: action label",
          label: actionLabel,
          unmet,
          pending: pending || grants.loading,
          onPress: onAction,
        },
      }}
      header={<SpokenTitle title={heading} />}
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          <EventTicket
            writing
            color={end.color}
            picture={pickedType ? end.picture : null}
            name={(at) => (
              <PaperField
                at={at}
                role="displaySmall"
                // The cursor starts in the name only while there is none.
                autoFocus={!draft.name.trim()}
                value={draft.name}
                onChange={(name) => update({ ...draft, name })}
                label={EVENT_FORM_LABELS.name}
                maxLength={EVENT_NAME_MAX_LENGTH}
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
          {onFindTime ? (
            <View style={styles.findTime}>
              <LinkButton
                label={EVENT_FORM_LABELS.findTime}
                onPress={onFindTime}
              />
            </View>
          ) : null}
        </View>
        <ProblemLine problem={problemOf("name")} />
        <Group>
          <WhenRow
            title={EVENT_FORM_LABELS.starts}
            day={draft.date || null}
            onDay={(date) => update(withEventFormDate(draft, date))}
            time={eventFormDated(draft) ? undefined : draft.startTime || null}
            onTime={(time) => update(withEventFormStart(draft, time))}
          />
          {draft.timeTbd ? null : draft.allDay ? (
            <WhenRow
              title={EVENT_FORM_LABELS.ends}
              day={draft.lastDay ?? draft.date ?? null}
              min={draft.date || undefined}
              onDay={(lastDay) =>
                update({
                  ...draft,
                  lastDay: lastDay === draft.date ? null : lastDay,
                })
              }
            />
          ) : (
            <WhenRow
              title={EVENT_FORM_LABELS.ends}
              time={draft.endTime || null}
              timeAnchor={draft.startTime || undefined}
              onTime={(time) => update(withEventFormEnd(draft, time))}
            />
          )}
          {/* When's three shapes (#7897), as web's When row offers them. */}
          <ChoiceRow<EventTiming>
            title={EVENT_FORM_LABELS.timing}
            value={eventFormTiming(draft)}
            options={TIMING_OPTIONS}
            onChange={(timing) => update(withEventFormTiming(draft, timing))}
          />
          {eventFormDated(draft) ? null : (
            <RepeatRow
              owner="event"
              label={EVENT_FORM_LABELS.repeats}
              draft={draft.repeat}
              start={start}
              series={series}
              onChange={(repeat) => update({ ...draft, repeat })}
            />
          )}
        </Group>
        <ProblemLine problem={problemOf("when", "repeat")} />
        <Group>
          <TypeRow
            title={EVENT_FORM_LABELS.where}
            placeholder={EVENT_FORM_LABELS.wherePlaceholder}
            value={draft.location}
            maxLength={EVENT_LOCATION_MAX_LENGTH}
            onChange={(location) => update({ ...draft, location })}
          />
          {whoEditable ? (
            <PickRow
              title={EVENT_FORM_LABELS.who}
              value={whoLine(draft, who, reach)}
              placeholder={EVENT_FORM_LABELS.addWho}
            >
              <WhoFinder
                label={EVENT_FORM_LABELS.addWho}
                choices={withNoBaseRoleChoice(who.choices, listed.roles)}
                loading={who.loading}
                picked={picked}
                everyone={{
                  label: EVENT_FORM_LABELS.everyone(reach.everyone),
                  on: listed.everyone,
                  onToggle: (on) =>
                    update(
                      on
                        ? withEventFormEveryone(draft)
                        : withEventFormWhoRemoved(draft, "everyone"),
                    ),
                }}
                onToggle={(choice, on) =>
                  update(
                    on
                      ? withEventFormWhoAdded(draft, choice.kind, choice.id)
                      : withEventFormWhoRemoved(draft, choice.kind, choice.id),
                  )
                }
              />
            </PickRow>
          ) : (
            <Row
              size="base"
              title={EVENT_FORM_LABELS.who}
              trailing={
                <Text numberOfLines={1} style={styles.fixed}>
                  {whoLine(draft, who, reach) ?? EVENT_FORM_LABELS.addWho}
                </Text>
              }
            />
          )}
          {leftOut.length > 0 ? (
            // Drawn once everyone on it was invited too: it is where they
            // are left out again, as web's chips are.
            <PickRow
              title={EVENT_FORM_LABELS.notInvited}
              value={
                leftOut
                  .filter((each) => !each.added)
                  .map((each) => each.name)
                  .join(", ") || null
              }
              placeholder={EVENT_FORM_LABELS.none}
            >
              <LeftOutList
                lines={leftOut}
                words={{
                  add: EVENT_FORM_LABELS.invite,
                  added: EVENT_FORM_LABELS.invited,
                  addNamed: EVENT_FORM_LABELS.inviteWho,
                  removeNamed: EVENT_FORM_LABELS.removeWho,
                }}
                track="event-form-screen: left out"
                onChange={(id, added) =>
                  update(
                    added
                      ? withEventFormInvited(draft, id)
                      : withEventFormWhoRemoved(draft, "role", id),
                  )
                }
              />
            </PickRow>
          ) : null}
        </Group>
        <ProblemLine problem={problemOf("where", "who")} />
        <Group>
          {sets
            ? requiredRows(draft, update, (kind, id) =>
                kind === "everyone"
                  ? EVENT_FORM_LABELS.everyone(null)
                  : who.nameOf(kind, id ?? ""),
              )
            : null}
          {sets ? (
            <TypeRow
              kind="number"
              title={EVENT_FORM_LABELS.points(words)}
              value={draft.pointsInput}
              placeholder="0"
              onChange={(pointsInput) => update({ ...draft, pointsInput })}
            />
          ) : null}
          <TypeRow
            long
            title={EVENT_FORM_LABELS.details}
            placeholder={EVENT_FORM_LABELS.detailsPlaceholder}
            value={draft.description}
            maxLength={EVENT_DESCRIPTION_MAX_LENGTH}
            onChange={(description) => update({ ...draft, description })}
          />
        </Group>
        <ProblemLine problem={problemOf("points", "details")} />
        <View style={styles.more}>
          <LinkButton
            label={
              draft.moreOpen
                ? EVENT_FORM_LABELS.fewerOptions
                : EVENT_FORM_LABELS.moreOptions
            }
            onPress={() => update({ ...draft, moreOpen: !draft.moreOpen })}
          />
        </View>
        {draft.moreOpen || problem?.field === "checkIn" ? (
          <>
            <Group>
              <SwitchRow
                title={EVENT_FORM_LABELS.tentative}
                checked={draft.tentative}
                onChange={(tentative) => update({ ...draft, tentative })}
              />
              <SwitchRow
                title={EVENT_FORM_LABELS.calendarOnly}
                checked={draft.attendance.calendarOnly === true}
                onChange={(on) => update(withEventFormCalendarOnly(draft, on))}
              />
              {grants.setsRequirements ? (
                <ChoiceRow
                  title={EVENT_FORM_LABELS.showsIn}
                  value={draft.showsIn ?? SHOWS_IN_AUTO}
                  options={showsInOptions}
                  onChange={(value) =>
                    update({
                      ...draft,
                      showsIn: value === SHOWS_IN_AUTO ? null : value,
                    })
                  }
                />
              ) : null}
            </Group>
            {takes ? <CheckInRows draft={draft} update={update} /> : null}
            <ProblemLine problem={problemOf("checkIn")} />
          </>
        ) : null}
      </View>
      {question}
      {guard.dialog}
    </Screen>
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
    <View accessibilityLabel={EVENT_FORM_LABELS.types} style={styles.chips}>
      {types.map((type) => (
        <Pressable
          key={type.id}
          {...pressTag("event-form-screen: type")}
          accessibilityRole="button"
          accessibilityLabel={type.name}
          accessibilityState={{ selected: picked === type.id }}
          hitSlop={CHIP_REACH}
          onPress={() => onPick(type)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <PaperChip
            word={type.name}
            color={eventTypeColorKeyOrNull(type.color_key) ?? "plain"}
            picked={picked === type.id}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** When's three shapes (#7897), web's `TIMING_OPTIONS`. */
const TIMING_OPTIONS: readonly { value: EventTiming; label: string }[] = [
  { value: "timed", label: EVENT_FORM_LABELS.timed },
  { value: "all_day", label: EVENT_FORM_LABELS.allDay },
  { value: "time_tbd", label: EVENT_FORM_LABELS.timeTbd },
];

/**
 * Required (#7897), web's `RequiredControl`: one switch while everyone
 * invited is treated alike, and "Choose who must come", entry by entry. An
 * event required for some and not others says who, and draws no switch where
 * someone chose that entry by entry. Rows, not a component, so the group
 * rules them apart.
 */
function requiredRows(
  draft: EventFormDraft,
  update: (next: EventFormDraft) => void,
  nameOf: (kind: "everyone" | "role" | "person", id?: string) => string,
): ReactNode[] {
  const entries = eventFormRequiredEntries(draft);
  const mixed = eventFormRequiredMixed(draft);
  const required = entries
    .filter((entry) => entry.required)
    .map((entry) => nameOf(entry.kind, entry.id))
    .join(", ");
  return [
    mixed ? null : (
      <SwitchRow
        key="required"
        title={EVENT_FORM_LABELS.required}
        checked={draft.required}
        onChange={(on) => update(withEventFormRequired(draft, on))}
      />
    ),
    entries.length > 1 ? (
      <PickRow
        key="choose"
        title={
          mixed ? EVENT_FORM_LABELS.required : EVENT_FORM_LABELS.chooseRequired
        }
        value={required || null}
        placeholder={EVENT_FORM_LABELS.none}
      >
        <View style={styles.choose}>
          {entries.map((entry) => (
            <Checkbox
              track="event-form-screen: name of"
              key={`${entry.kind}:${entry.id ?? ""}`}
              checked={entry.required}
              onCheckedChange={(on) =>
                update(withEventFormEntryRequired(draft, entry, on))
              }
            >
              {nameOf(entry.kind, entry.id)}
            </Checkbox>
          ))}
        </View>
      </PickRow>
    ) : null,
  ];
}

/**
 * More options' Check-in (#7897), web's `CheckInRows`: how many minutes
 * early it opens, then the zone's name and its corners. A corner left
 * blank is skipped, so clearing one takes it off.
 */
function CheckInRows({
  draft,
  update,
}: {
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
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
      <Group>
        <TypeRow
          kind="number"
          title={EVENT_FORM_LABELS.checkInOpens}
          value={draft.checkInOpens}
          onChange={(checkInOpens) => update({ ...draft, checkInOpens })}
        />
      </Group>
      <View style={styles.zoneHead}>
        <Text style={styles.zoneLabel}>{EVENT_FORM_LABELS.zone}</Text>
        <Text style={styles.zoneNote}>{EVENT_FORM_LABELS.zoneNote}</Text>
      </View>
      <Group>
        <TypeRow
          title={EVENT_FORM_LABELS.zoneName}
          value={draft.zoneName}
          placeholder={EVENT_FORM_LABELS.none}
          maxLength={120}
          onChange={(zoneName) => update({ ...draft, zoneName })}
        />
        {draft.zone.flatMap((point, index) => [
          <TypeRow
            key={`lat-${index}`}
            title={EVENT_FORM_LABELS.zoneLat(index + 1)}
            value={point.lat}
            onChange={(value) => setPoint(index, "lat", value)}
          />,
          <TypeRow
            key={`lng-${index}`}
            title={EVENT_FORM_LABELS.zoneLng(index + 1)}
            value={point.lng}
            onChange={(value) => setPoint(index, "lng", value)}
          />,
        ])}
      </Group>
      <View style={styles.more}>
        <LinkButton
          label={EVENT_FORM_LABELS.addZonePoint}
          onPress={() =>
            update({ ...draft, zone: [...draft.zone, { lat: "", lng: "" }] })
          }
        />
      </View>
    </>
  );
}

const CHIP_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2], paddingBottom: space[8] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  findTime: { alignSelf: "flex-start" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  pressed: { opacity: opacity.pressed },
  more: { alignSelf: "flex-start", paddingHorizontal: size.screenInset },
  fixed: { ...text("label"), color: color.textMuted },
  choose: { gap: space[1], padding: space[1.5] },
  zoneLabel: { ...text("body"), color: color.text, flexShrink: 1 },
  zoneHead: { gap: space[1], paddingHorizontal: size.screenInset },
  zoneNote: { ...text("meta"), color: color.textMuted },
});
