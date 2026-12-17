import { type ReactNode, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import { postFromForm } from "@repo/chat-core/create-form";
import {
  localDateTimeToIso,
  type DispatchResult,
  type EventInput,
} from "@repo/chat-core/dispatch";
import {
  checkEventForm,
  EVENT_FORM_LABELS,
  eventFormCardFor,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormUnmet,
  calendarFormKey,
  eventFormSave,
  eventFormSeriesLine,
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
  withEventFormRequired,
  withEventFormStart,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  type EventFormDraft,
  type EventFormField,
  type EventFormSave,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import {
  useCreateEvent,
  useEventTypes,
  useMyPermissions,
  useNow,
  useUpdateEvent,
  useViewerUserId,
  useActiveChapterId,
} from "@repo/hooks";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import {
  useEventEditTarget,
  type EditableEvent,
} from "@repo/hooks/event-edit-target";
import { useWhoChoices, type WhoChoice } from "@repo/hooks/event-who-choices";
import { errorCopy } from "@repo/hooks/error-copy";
import { createEventFromForm } from "@repo/hooks/event-form-create";
import {
  ACT_COPY,
  can,
  CREATE_CARD_WORDS,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  eventTakesAttendance,
  eventTypeColorKeyOrNull,
  type EventTiming,
  leavesAfterSave,
  repeatEditSeriesOf,
  saveRequestFor,
  type EventEditScope,
  type EventEditTarget,
  type RepeatEditSeries,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import {
  ChoiceRow,
  FormTitle,
  PickRow,
  ProblemLine,
  SwitchRow,
  TypeRow,
} from "../calendar/form-rows";
import { RepeatRow } from "../calendar/repeat-row";
import { SeriesQuestion } from "../calendar/series-question";
import { WhenRow } from "../calendar/when-row";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  eventComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { eventCardFacts, eventCardType } from "@repo/chat-core/card-lines";
import { FindTimeScreen, type PostFindTime } from "../chat/find-time-form";
import { color, eventTypeColor, radius, size, space, text } from "../theme";
import { SHOWS_IN_AUTO, useShowsInOptions } from "@repo/hooks/channel-meeting";
import { Button } from "../ui/button";
import { Chip, EventDot } from "../ui/chip";
import { Checkbox } from "../ui/checkbox";
import { Group, Row } from "../ui/row";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import { usePointWords } from "@repo/hooks/use-point-words";
import { formProblemText } from "@repo/chat-core/points-input";

type Problem = { field: EventFormField; text: string } | null;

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
  stage?: (card: ComposerCard) => void;
  /** The waiting card's draft, opened again by its pencil: Edit event. */
  editing?: EventFormDraft;
};

/** What the create starts from: a day, a name. */
export type EventFormPrefill = Parameters<typeof eventFormDraftFrom>[0];

/**
 * New event on the phone (R15Calendar, "New event on the phone: the same
 * fields in the same order, as rows"; cutover 3A9, #7008), web's
 * `NewEventPane` (`apps/web/frapp/events/event-form.tsx`) as a pushed
 * screen: Cancel, the title and Create on top, the name first and large,
 * the type chips, then the rows, each opening its own picker or sheet.
 * Create stays grey until there is a name and a time; everything else wrong
 * is said under its group when it is pressed. Both apps hold
 * `@repo/chat-core/event-form`'s draft and ask it everything.
 *
 * Opened from Calendar's New (`/event-new`), a posted meeting's Add to
 * Calendar (`?day=`), or chat's plus (`chat`), where a card is posted when
 * the event can carry one (`eventFormCardFor`), as web decides. A Find a
 * time's Schedule opens it filled in (`template`, `?schedule=`), under that
 * card's own key, posting the event's card to that conversation; its
 * `onCreated` then links the event to the card, as web's does.
 */
export function NewEventScreen({
  chat,
  prefill,
  template,
  onClose,
  onCreated,
  seed,
  seedIn = "card",
}: {
  chat?: EventFormChat;
  prefill?: EventFormPrefill;
  /** Opened filled in by a Find a time's Schedule (#7590). */
  template?: EventFormTemplateOpening;
  onClose: () => void;
  /**
   * After a create lands, in place of `onClose`, with the new event's id
   * and its name.
   */
  onCreated?: (eventId: string | null, name: string) => void;
  /**
   * Opened from an Ask card's Edit (#7367), as web's `NewEventPane`: the
   * card's event as the draft, kept under the card's own key, and Cancel
   * keeps what was typed for the next Edit.
   */
  seed?: { draft: EventFormDraft; key: string };
  /**
   * Where a seeded form comes from: an Ask card's Edit (`card`), or a
   * suggested task's Create event (`screen`, #8159), which is New event
   * itself, filled in. Either way the draft is kept under the seed's key.
   */
  seedIn?: "card" | "screen";
}) {
  const fromCard = !!seed && seedIn === "card";
  const ownViewerId = useViewerUserId();
  const viewerId = chat ? chat.viewerId : ownViewerId;
  const chapterId = useActiveChapterId();
  const create = useCreateEvent();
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
  const grants = useEventFormGrants(chat?.hold);
  const [problem, setProblem] = useState<Problem>(null);
  // Find a time swapped in place of the form (#7490); both drafts are kept.
  const [findingTime, setFindingTime] = useState(false);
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
      const input: EventInput = {
        ...body,
        start_time: body.start_time,
        end_time: body.end_time,
      };
      void kept.send(() =>
        postFromForm(
          () => chat.post(input),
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
      heading={
        editing
          ? COMPOSER_CARD_WORDS.editTitle.event
          : fromCard
            ? ACT_COPY.editing
            : EVENT_FORM_LABELS.newTitle
      }
      onFindTime={
        chat?.findTime && !seed && !editing
          ? () => setFindingTime(true)
          : undefined
      }
      actionLabel={
        editing
          ? COMPOSER_CARD_WORDS.update
          : fromCard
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
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      // From a card, Cancel keeps what was typed for its next Edit, so
      // there is nothing to warn about losing.
      changed={seed ? false : kept.changed}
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
}) {
  const permissions = useMyPermissions().data?.permissions;
  const paid = usePaidWriteHold();
  return {
    setsRequirements: can("events:update", permissions),
    hold: plus?.refused ?? paid.hold,
    loading: (plus?.loading ?? false) || paid.loading,
  };
}

type Grants = ReturnType<typeof useEventFormGrants>;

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
        header={
          <Header
            lead="close"
            title={EVENT_FORM_LABELS.editTitle}
            onLead={onClose}
          />
        }
      >
        <View style={styles.form}>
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
  const viewerId = useViewerUserId();
  const update = useUpdateEvent();
  const grants = useEventFormGrants();
  // A save hands its answer to `onSaved` rather than `onClose`.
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
  const [asking, setAsking] = useState<Extract<
    EventFormSave,
    { kind: "save" }
  > | null>(null);

  const send = (
    outcome: Extract<EventFormSave, { kind: "save" }>,
    scope: EventEditScope,
  ) => {
    const request = saveRequestFor(target, outcome.patch, scope);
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
          scope === "series" && outcome.scope === "ask"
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
      question={
        <SeriesQuestion
          open={asking !== null}
          line={eventFormSeriesLine(kept.draft)}
          thisDay={target.event.start_time}
          onCancel={() => setAsking(null)}
          onPick={(scope) => {
            const outcome = asking;
            setAsking(null);
            if (outcome) send(outcome, scope);
          }}
        />
      }
    />
  );
}

/** Who's row: Everyone, then each role and person named, in that order. */
function whoLine(
  draft: EventFormDraft,
  who: ReturnType<typeof useWhoChoices>,
): string | null {
  if (!eventFormWhoEditable(draft)) return EVENT_FORM_LABELS.calendarOnlyWho;
  const listed = eventFormWho(draft.attendance);
  const names = [
    ...(listed.everyone ? [EVENT_FORM_LABELS.everyone(who.memberCount)] : []),
    ...listed.roles.map((id) => who.nameOf("role", id)),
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
  problem: Problem;
  grants: Grants;
  series?: RepeatEditSeries;
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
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
  const showsInOptions = useShowsInOptions();
  const types = useEventTypes().data ?? [];
  const who = useWhoChoices();
  const unmet = grants.hold ?? hold ?? eventFormUnmet(draft);
  // A refused points field says so in the chapter's word (#7551).
  const problemOf = (...fields: EventFormField[]) =>
    problem && fields.includes(problem.field)
      ? formProblemText(problem, words)
      : null;
  const pickedType = types.find((type) => type.id === draft.eventTypeId);
  const colour = eventTypeColorKeyOrNull(pickedType?.color_key);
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
  const sets = grants.setsRequirements && takes;

  return (
    <Screen
      header={
        <Header
          lead="cancel"
          title={heading}
          onLead={() => guard.attempt(onClose)}
          action={
            <Button
              variant="main"
              size="base"
              label={actionLabel}
              unmet={unmet}
              pending={pending || grants.loading}
              onPress={onAction}
            />
          }
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          <FormTitle
            display
            // The cursor starts in the name only while there is none.
            autoFocus={!draft.name.trim()}
            value={draft.name}
            onChange={(name) => update({ ...draft, name })}
            label={EVENT_FORM_LABELS.name}
            maxLength={EVENT_NAME_MAX_LENGTH}
          />
          {/* The type's colour under the name: the colour follows the type. */}
          <View
            style={[
              styles.rule,
              colour ? { backgroundColor: eventTypeColor[colour] } : null,
            ]}
          />
          {problemOf("name") ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {problemOf("name")}
            </Text>
          ) : null}
          {types.length > 0 ? (
            <View
              accessibilityLabel={EVENT_FORM_LABELS.types}
              style={styles.chips}
            >
              {types.map((type) => {
                const dot = eventTypeColorKeyOrNull(type.color_key);
                return (
                  <Chip
                    key={type.id}
                    label={type.name}
                    pressed={draft.eventTypeId === type.id}
                    lead={dot ? <EventDot type={dot} /> : undefined}
                    onPress={() =>
                      update(
                        withEventFormType(draft, type, grants.setsRequirements),
                      )
                    }
                  />
                );
              })}
            </View>
          ) : null}
          {failure ? (
            <Text accessibilityRole="alert" style={styles.failure}>
              {failure}
            </Text>
          ) : null}
          {onFindTime ? (
            <View style={styles.findTime}>
              <LinkButton
                label={EVENT_FORM_LABELS.findTime}
                onPress={onFindTime}
              />
            </View>
          ) : null}
        </View>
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
              value={whoLine(draft, who)}
              placeholder={EVENT_FORM_LABELS.addWho}
            >
              <WhoFinder
                label={EVENT_FORM_LABELS.addWho}
                choices={who.choices}
                loading={who.loading}
                picked={picked}
                everyone={{
                  label: EVENT_FORM_LABELS.everyone(who.memberCount),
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
                  {whoLine(draft, who) ?? EVENT_FORM_LABELS.addWho}
                </Text>
              }
            />
          )}
        </Group>
        <ProblemLine problem={problemOf("where", "who")} />
        <Group>
          {sets ? (
            <RequiredRows
              draft={draft}
              update={update}
              nameOf={(kind, id) =>
                kind === "everyone"
                  ? EVENT_FORM_LABELS.everyone(null)
                  : who.nameOf(kind, id ?? "")
              }
            />
          ) : null}
          {sets ? (
            <TypeRow
              numeric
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

/** When's three shapes (#7897), web's `TIMING_OPTIONS`. */
const TIMING_OPTIONS: readonly { value: EventTiming; label: string }[] = [
  { value: "timed", label: EVENT_FORM_LABELS.timed },
  { value: "all_day", label: EVENT_FORM_LABELS.allDay },
  { value: "time_tbd", label: EVENT_FORM_LABELS.timeTbd },
];

/**
 * Required (#7897), web's `RequiredControl`: one switch while everyone
 * invited is treated alike, and "Choose who must come", entry by entry. An
 * event required for some and not others says who and draws no switch.
 */
function RequiredRows({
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
  const required = entries
    .filter((entry) => entry.required)
    .map((entry) => nameOf(entry.kind, entry.id))
    .join(", ");
  return (
    <>
      {mixed ? null : (
        <SwitchRow
          title={EVENT_FORM_LABELS.required}
          checked={draft.required}
          onChange={(on) => update(withEventFormRequired(draft, on))}
        />
      )}
      {entries.length > 1 ? (
        <PickRow
          title={
            mixed
              ? EVENT_FORM_LABELS.required
              : EVENT_FORM_LABELS.chooseRequired
          }
          value={mixed ? required : null}
          placeholder={mixed ? undefined : EVENT_FORM_LABELS.none}
        >
          <View style={styles.choose}>
            {entries.map((entry) => (
              <Checkbox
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
      ) : null}
    </>
  );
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
          numeric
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

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[2], paddingBottom: space[8] },
  inset: { gap: space[3], paddingHorizontal: size.screenInset },
  findTime: { alignSelf: "flex-start" },
  rule: {
    height: space[0.5],
    borderRadius: radius.bar,
    backgroundColor: color.line,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  failure: { ...text("meta"), color: color.bad },
  more: { alignSelf: "flex-start", paddingHorizontal: size.screenInset },
  fixed: { ...text("label"), color: color.textMuted },
  choose: { gap: space[1], padding: space[1.5] },
  zoneLabel: { ...text("body"), color: color.text, flexShrink: 1 },
  zoneHead: { gap: space[1], paddingHorizontal: size.screenInset },
  zoneNote: { ...text("meta"), color: color.textMuted },
});
