import { useMemo, useRef, useState } from "react";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { postFromForm } from "@repo/chat-core/create-form";
import {
  eventCardOutcomeCopy,
  localDateTimeToIso,
  type DispatchResult,
  type EventInput,
} from "@repo/chat-core/dispatch";
import {
  calendarFormKey,
  checkEventForm,
  EVENT_FORM_LABELS,
  eventFormCardFor,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormNoCardLine,
  eventFormSave,
  eventFormSeriesLine,
  withEventFormChanges,
  withEventFormOff,
  withEventFormStoredOff,
  type EventFormBody,
  type EventFormDraft,
  type EventFormDraftedChange,
  type EventFormField,
  type EventFormSave,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import {
  ACT_COPY,
  can,
  COMPOSER_CARD_WORDS,
  CREATE_CARD_WORDS,
  leavesAfterSave,
  rebuildsSeries,
  repeatEditSeriesOf,
  saveRequestFor,
  type EventEditPatch,
  type EventEditScope,
  type EventEditTarget,
  toastLine,
} from "@repo/validation";
import { eventFormComposerCard } from "./composer-form-cards";
import { useCreateDraft } from "./create-drafts";
import { canTryAgain, errorCopy, failureLine } from "./error-copy";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import type { EditableEvent } from "./event-edit-target";
import { useChapterEventsOff } from "./event-who-reach";
import { useEventTypes } from "./use-event-types";
import {
  EVENT_CREATE_UNCONFIRMED,
  useCreateEvent,
  useUpdateEvent,
} from "./use-events";
import { useActiveChapterId } from "./use-frapp-client";
import { useNow } from "./use-now";
import { usePointWords } from "./use-point-words";
import { useViewerUserId } from "./use-user";

/** What `createEventFromForm` sends: the form's body, with its card's keys. */
export type EventFormCreateBody = EventFormBody & {
  channel_id?: string;
  client_message_id?: string;
};

/** How a New event create ended. */
export interface EventFormCreateOutcome {
  /** What failed when the form stays open, or `null` when it closes. */
  problem: ActionFailure | null;
  /** The new event's id, when the server answered with one. */
  eventId: string | null;
}

/** Who may set Required and points (#3709), and whether writes are held. */
export interface EventFormGrants {
  setsRequirements: boolean;
  hold: string | null;
  loading: boolean;
}

/** A field-level validation problem shown under the form row. */
export type EventFormProblem = {
  field: EventFormField;
  text: string;
} | null;

/** The app's toast sink, as New event and Edit event call it. */
export type EventFormToast = (note: {
  line: string;
  track?: string;
  lasting?: boolean;
}) => void;

/** The shared part of a conversation's chat context passed to New event. */
export interface EventFormSharedChat {
  channelId: string;
  post: (input: EventInput) => Promise<DispatchResult>;
  stage?: (card: ComposerCard | null) => void;
  editing?: EventFormDraft;
}

/**
 * Who may set Required and points (#3709), and what holds the commit: an
 * optional plus-menu hold first, then the chapter's subscription hold (#841).
 */
export function eventFormGrants(
  permissions: readonly string[] | undefined,
  paid: { hold: string | null; loading: boolean },
  plus?: { refused: string | null; loading: boolean },
): EventFormGrants {
  return {
    setsRequirements: can("events:update", permissions),
    hold: plus?.refused ?? paid.hold,
    loading: (plus?.loading ?? false) || paid.loading,
  };
}

/**
 * The new app's New event create that `useCreateEvent` makes itself, on web
 * (`apps/web/frapp/events/event-form.tsx`) and the phone
 * (`apps/mobile/frapp/events/event-form-screen.tsx`), so the two can't
 * drift. A Find a time's Make the event (`template`, #7590) posts its
 * event's card with the create, keyed so the conversation's placeholder becomes it
 * (`trackEventCard`), as legacy's editor does:
 *
 * - created, its card posted: the placeholder becomes the card;
 * - created, its card not posted (`card_posted: false`): the placeholder
 *   becomes the durable row (`lost()`) and the toast says so;
 * - refused: the placeholder goes (`failed()`) and the form says why;
 * - the answer lost (`EVENT_CREATE_UNCONFIRMED`): the outcome is unknown, so
 *   the placeholder goes (`failed()`, as legacy and chat-core's `postEvent`
 *   do for any throw), and a lasting toast says to check the calendar rather
 *   than inviting a second (#1717). The form closes.
 */
export async function createEventFromForm(
  body: EventFormBody,
  {
    cardIn,
    template,
    create,
    toast,
  }: {
    /** The conversation the event's card would go to, or `null`. */
    cardIn: string | null;
    template?: EventFormTemplateOpening;
    create: (body: EventFormCreateBody) => Promise<unknown>;
    toast: EventFormToast;
  },
): Promise<EventFormCreateOutcome> {
  const card = cardIn ? eventFormCardFor(body) : null;
  const tracked =
    template && cardIn && card === "card"
      ? template.track(cardIn, body.name)
      : null;
  try {
    const created = (await create(
      tracked && cardIn
        ? {
            ...body,
            channel_id: cardIn,
            client_message_id: tracked.clientMessageId,
          }
        : body,
    )) as { id?: unknown; card_posted?: unknown } | null | undefined;
    const cardLost = tracked !== null && created?.card_posted === false;
    if (cardLost) tracked.lost();
    toast({
      line:
        card === "notPostable"
          ? eventFormNoCardLine(body.name)
          : (eventCardOutcomeCopy(body.name, { cardLost }) ??
            EVENT_FORM_LABELS.created(body.name)),
      track: "Event created",
    });
    return {
      problem: null,
      eventId: typeof created?.id === "string" ? created.id : null,
    };
  } catch (error) {
    tracked?.failed();
    if (error instanceof Error && error.message === EVENT_CREATE_UNCONFIRMED) {
      toast({ line: EVENT_CREATE_UNCONFIRMED, lasting: true });
      return { problem: null, eventId: null };
    }
    return {
      problem: actionFailure(
        error,
        failureLine(error, CREATE_CARD_WORDS.postFailed),
      ),
      eventId: null,
    };
  }
}

type UpdateEventMutation = {
  mutateAsync: (
    args: Parameters<ReturnType<typeof useUpdateEvent>["mutateAsync"]>[0],
  ) => Promise<unknown>;
};

/**
 * Why an event's edit failed. `refused` names what to change, so it is only
 * for an edit the server refused; one that failed on the way says to try
 * again.
 */
export function eventEditErrorCopy(error: unknown, refused: string): string {
  if (canTryAgain(error)) return failureLine(error, EVENT_FORM_LABELS.notSaved);
  // `refused` says both what failed and why, so a known reason replaces it.
  const reason = errorCopy(error, refused);
  return reason === refused
    ? refused
    : toastLine(EVENT_FORM_LABELS.notSaved, reason);
}

/**
 * Shared save sequence for editing an event (#8141), used by Edit event's
 * form on web and the phone and by in-place head editing (`useEventHeadEdit`).
 * Returns whether the meeting on screen may be gone after a series save
 * (`leave`), and the event what was saved is on now: a series made again is
 * the one the server answers with. Failures are left for the caller to map
 * and handle.
 */
export async function saveEventEdit({
  target,
  patch,
  scope,
  update,
}: {
  target: EventEditTarget<EditableEvent>;
  patch: EventEditPatch;
  scope: EventEditScope;
  update: UpdateEventMutation;
}): Promise<{ leave: boolean; eventId: string | null }> {
  const request = saveRequestFor(target, patch, scope);
  const saved = (await update.mutateAsync({
    id: request.id,
    body: { ...request.body, scope: request.scope } as Parameters<
      ReturnType<typeof useUpdateEvent>["mutateAsync"]
    >[0]["body"],
  })) as { id?: unknown } | undefined;
  const savedId = typeof saved?.id === "string" ? saved.id : null;
  return {
    leave: leavesAfterSave(request, target, savedId),
    eventId: rebuildsSeries(request) ? savedId : target.event.id,
  };
}

/**
 * Shared controller for New event on web (`apps/web/frapp/events/event-form.tsx`)
 * and the phone (`apps/mobile/frapp/events/event-form-screen.tsx`).
 */
export function useNewEventForm({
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
  report,
  lineTrack,
}: {
  chat?: EventFormSharedChat;
  prefill?: Parameters<typeof eventFormDraftFrom>[0];
  template?: EventFormTemplateOpening;
  seed?: { draft: EventFormDraft; key: string };
  /** Grown in place inside a card, whose Cancel keeps what was typed. */
  fromCard: boolean;
  viewerId: string | null;
  grants: EventFormGrants;
  onClose: () => void;
  /** Where the window goes once the event is made, in place of `onClose`. */
  onCreated?: (eventId: string | null) => void;
  /**
   * What the event made means to what the form was opened from, which hears
   * it wherever the member is by then.
   */
  settle?: (eventId: string | null, name: string) => void;
  toast: EventFormToast;
  report: (error: unknown) => void;
  lineTrack: string;
}) {
  const chapterId = useActiveChapterId();
  const create = useCreateEvent();
  // The new event's id and name, once it is made.
  const createdId = useRef<string | null>(null);
  const createdName = useRef("");
  const kept = useCreateDraft<EventFormDraft>(
    {
      viewerId,
      channelId:
        seed?.key ??
        template?.key ??
        chat?.channelId ??
        calendarFormKey(chapterId, prefill?.date, Boolean(prefill?.name)),
      onDone: () => (onCreated ? onCreated(createdId.current) : onClose()),
      settle: () => settle?.(createdId.current, createdName.current),
      editing: chat?.editing,
    },
    "event",
    () => seed?.draft ?? template?.draft ?? eventFormDraftFrom(prefill),
  );
  // Read over the kept draft, never written to it: opening the form isn't a
  // change, and the roles may load, or a switch flip, while it is open.
  const off = useChapterEventsOff();
  const draft = useMemo(
    () => withEventFormOff(kept.draft, off),
    [kept.draft, off],
  );
  const [problem, setProblem] = useState<EventFormProblem>(null);
  const editing = chat?.editing !== undefined;
  const words = usePointWords();
  const typeId = draft.eventTypeId ?? null;
  const types = useEventTypes({ enabled: Boolean(chat?.stage && typeId) });
  // From a conversation an event that can carry a card waits in the
  // composer; one that can't (dated, calendar-only, kept to some) is made.
  const preview = chat?.stage
    ? checkEventForm(draft, {
        now: new Date(),
        setsRequirements: grants.setsRequirements,
      })
    : null;
  const stagesCard =
    preview !== null &&
    (!preview.ok || eventFormCardFor(preview.value) === "card");

  const submit = () => {
    const checked = checkEventForm(draft, {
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
      const waiting = eventFormComposerCard(
        input,
        draft.attendance,
        type
          ? { name: type.name, color_key: type.color_key ?? null }
          : undefined,
        words,
        new Date(),
      );
      kept.stage(() => stage({ ...waiting, draft }));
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
            report,
            lasting: (line) => toast({ line, track: lineTrack, lasting: true }),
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
        // Made at once from Edit event: the card it was leaves the box.
        if (editing) chat?.stage?.(null);
        createdId.current = outcome.eventId;
        createdName.current = body.name;
      }
      return outcome.problem;
    });
  };

  return {
    draft,
    update: (next: EventFormDraft) => {
      setProblem(null);
      kept.update(next);
    },
    problem,
    pending: kept.posting,
    restored: kept.restored,
    discard: kept.discard,
    failure: kept.failure,
    // From a card, Cancel keeps what was typed for its next Edit, so
    // there is nothing to warn about losing.
    changed: fromCard ? false : kept.changed,
    hold:
      template?.hold ??
      (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null),
    heading: editing
      ? COMPOSER_CARD_WORDS.editTitle.event
      : fromCard
        ? ACT_COPY.editing
        : EVENT_FORM_LABELS.newTitle,
    actionLabel: fromCard
      ? ACT_COPY.create_event
      : stagesCard
        ? editing
          ? COMPOSER_CARD_WORDS.update
          : COMPOSER_CARD_WORDS.addToMessage
        : EVENT_FORM_LABELS.create,
    editing,
    submit,
    close: () => {
      // Closing Edit event drops its changes; the waiting card stays.
      if (!fromCard) kept.drop();
      onClose();
    },
  };
}

/**
 * Shared controller for Edit event on web (`apps/web/frapp/events/event-form.tsx`)
 * and the phone (`apps/mobile/frapp/events/event-form-screen.tsx`).
 */
export function useEditEventForm({
  target,
  drafted,
  onClose,
  onSaved,
  settle,
  grants,
  toast,
}: {
  target: EventEditTarget<EditableEvent>;
  /**
   * A change Frapp Intelligence drafted, for the form to open with. It is
   * kept under `key`, apart from what the member was changing themselves.
   */
  drafted?: { key: string; changes: readonly EventFormDraftedChange[] };
  onClose: () => void;
  onSaved: (leave: boolean) => void;
  /**
   * What the save means to what the form was opened from, which hears it
   * wherever the member is by then: the event it is on (`saveEventEdit`).
   */
  settle?: (eventId: string | null) => void;
  grants: EventFormGrants;
  toast: EventFormToast;
}) {
  const viewerId = useViewerUserId();
  const update = useUpdateEvent();
  const saved = useRef<Awaited<ReturnType<typeof saveEventEdit>>>({
    leave: false,
    eventId: null,
  });
  const kept = useCreateDraft<EventFormDraft>(
    {
      viewerId,
      channelId: [`edit:${target.event.id}`, drafted?.key]
        .filter(Boolean)
        .join(":"),
      onDone: () => onSaved(saved.current.leave),
      settle: () => settle?.(saved.current.eventId),
    },
    "event",
    () =>
      withEventFormChanges(
        eventFormDraftOf(target.event, target.seriesRule),
        drafted?.changes ?? [],
        target.event.notes ?? null,
      ),
  );
  const off = useChapterEventsOff();
  const draft = useMemo(
    () => withEventFormStoredOff(kept.draft, target.event.attendance, off),
    [kept.draft, target.event.attendance, off],
  );
  const [problem, setProblem] = useState<EventFormProblem>(null);
  const [asking, setAsking] = useState<Extract<
    EventFormSave,
    { kind: "save" }
  > | null>(null);

  const send = (
    outcome: Extract<EventFormSave, { kind: "save" }>,
    scope: EventEditScope,
  ) => {
    void kept.send(async () => {
      try {
        saved.current = await saveEventEdit({
          target,
          patch: outcome.patch,
          scope,
          update,
        });
        toast({ line: EVENT_FORM_LABELS.saved });
        return null;
      } catch (error) {
        return actionFailure(
          error,
          eventEditErrorCopy(
            error,
            scope === "series" && outcome.scope === "ask"
              ? EVENT_FORM_LABELS.seriesRefused
              : EVENT_FORM_LABELS.cantSave,
          ),
        );
      }
    });
  };

  const submit = () => {
    const outcome = eventFormSave(target, draft, {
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
  const start = localDateTimeToIso(draft.date, draft.startTime || "00:00");
  const series = repeatEditSeriesOf(
    target,
    start ? new Date(start) : new Date(target.event.start_time),
    now,
  );

  return {
    draft,
    update: (next: EventFormDraft) => {
      setProblem(null);
      kept.update(next);
    },
    problem,
    pending: kept.posting,
    restored: kept.restored,
    discard: kept.discard,
    failure: kept.failure,
    changed: kept.changed,
    series,
    submit,
    close: () => {
      kept.drop();
      onClose();
    },
    asking: asking !== null,
    seriesLine: eventFormSeriesLine(draft),
    cancelAsking: () => setAsking(null),
    pickScope: (scope: EventEditScope) => {
      const outcome = asking;
      setAsking(null);
      if (outcome) send(outcome, scope);
    },
  };
}
