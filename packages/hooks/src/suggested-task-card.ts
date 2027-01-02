"use client";

import { useMemo, useState } from "react";
import { codeOf } from "@repo/api-sdk";
import {
  eventFormDraftFrom,
  withEventFormStart,
  type EventFormDraft,
} from "@repo/chat-core/event-form";
import { carriesOver } from "@repo/chat-core/carry-over";
import { suggestTaskDue } from "@repo/formatting";
import {
  AI_SUGGESTION_COPY,
  EVENT_CREATE_PERMISSIONS,
  SIMILAR_TASK_COPY,
  SUGGESTION_KIND_COPY,
  canAll,
  eventNameFrom,
  sameDayEvent,
  type ComingUpEventCandidate,
  actionItemWhoLabel,
  actionItemWhoOf,
  aiSuggestionRefusalLine,
  isModuleEnabled,
  memberLabel,
  nextAgendaOutcomeLines,
  suggestTaskOwner,
  suggestionContext,
  taskWhoSuggestionFields,
  type TaskWhoSet,
} from "@repo/validation";
import { type ExistingTask, useSimilarTasks } from "./similar-tasks";
import {
  isWaitingTask,
  settleProposedEvent,
  useAcceptAiSuggestion,
  useAiSuggestions,
  useDismissAiSuggestion,
  useSuggestionDecided,
  useSendAiSuggestionToNextAgenda,
  useUndoAiSuggestionNextAgenda,
  type AiSuggestionDismissReason,
  type AiSuggestionGuess,
  type TaskSuggestionEdits,
  type WaitingTaskSuggestion,
  type SuggestionDecided,
} from "./use-ai-suggestions";
import { readComingUpEvents } from "./coming-up-tracking";
import { useChatOnly } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import { useEvents } from "./use-events";
import { useMeeting } from "./use-meetings";
import { useMemberDisplayNames, useMembers } from "./use-members";
import type { TaskPickedWho } from "./task-who-finder";
import { useMyPermissions } from "./use-user";

/**
 * The suggested-task card at the top of posted minutes in the new look
 * (cutover 3B7, #7289; `spec/behavior/meetings.md` § Suggested tasks and
 * § Tasks made at posting), shared by web
 * (`apps/web/frapp/events/suggested-task-card.tsx`) and the phone
 * (`apps/mobile/frapp/events/suggested-task-card.tsx`) so the two name the
 * same people and send the same accept.
 *
 * One suggestion at a time, in the minutes' order, with "1 of 3". The card
 * reads who the minutes said, all of it (#6631): several members by name,
 * and `meeting_invited` as "Everyone invited". Accepting as shown sends no
 * who-field, so the server gives it to exactly those people, or to everyone
 * the meeting invites at that moment. Only where the minutes named nobody
 * does Frapp fill in its dashed guess (`suggestTaskOwner`), and a day a
 * week after the meeting where they named no day. Any pick on the card
 * replaces what the minutes said.
 */

/**
 * Who the card shows for a suggestion: an action item's who
 * (`ActionItemWho`), or a set the officer picked on the card (2026-12-17),
 * with null for nobody yet, so the card and the draft's own page read and
 * word it one way.
 */
export type SuggestedTaskWho = Exclude<
  TaskPickedWho,
  { kind: "nobody" }
> | null;

/**
 * The card's who as the task form opens with it (Change before creating):
 * its people, or Everyone invited or a set kept until a pick replaces it
 * (#7533).
 */
export function suggestedTaskFormWho(who: SuggestedTaskWho): {
  assigneeIds: string[];
  audience: "invited" | TaskWhoSet | null;
} {
  return {
    assigneeIds: who?.kind === "people" ? who.userIds : [],
    audience:
      who?.kind === "invited"
        ? "invited"
        : who?.kind === "set"
          ? who.set
          : null,
  };
}

/** What the officer changed on a card before deciding it. */
export interface SuggestedTaskPick {
  /**
   * People picked on the card, or a set (the chapter, a tier, a role or a
   * class) in their place; absent while untouched.
   */
  who?: string[] | TaskWhoSet;
  /** A day picked on the card; absent while untouched. */
  due?: string;
}

/** What Frapp filled in where the minutes said nothing. */
export interface SuggestedTaskGuess {
  userId: string | null;
  due: string | null;
}

/** Which the card makes of a suggestion (#8159): a task, or an event. */
export type SuggestionKind = "task" | "event";

/** An event the chapter has, as Coming up reads it: what the match row shows. */
type ExistingEvent = ComingUpEventCandidate;

/**
 * What the suggestion reads like (#5562, #8159): an open task on the Task
 * side, or that day's event on the Event side. The card shows it as one
 * quiet row with Same task or Same event.
 */
type SuggestionMatch =
  | { kind: "task"; task: ExistingTask }
  | { kind: "event"; event: ExistingEvent };

/** What the officer picked on the Event side; absent while untouched. */
interface SuggestedEventPick {
  day?: string;
  /** `HH:MM`, the start the Time chip picked. */
  time?: string;
}

/**
 * Which side a suggestion's card starts on: Event when the minutes wrote its
 * item as an event to create (`event` on the payload), else Task.
 */
function suggestionStartKind(
  task: WaitingTaskSuggestion["task"],
): SuggestionKind {
  return task.event ? "event" : "task";
}

/**
 * The Event side's name and day: the minutes' own when they wrote the item
 * as an event (the day then dashed, since Frapp read it), else the line with
 * its ask taken off and the task's day, and the officer's pick over both.
 */
function suggestedEventValues(
  task: WaitingTaskSuggestion["task"],
  pick: SuggestedEventPick | undefined,
): {
  name: string;
  day: string | null;
  dayGuessed: boolean;
  time: string | null;
} {
  const said = task.event;
  const name = said?.name ?? eventNameFrom(task.title);
  const fromMinutes = said ? said.date : task.due_date;
  return {
    name,
    day: pick?.day ?? fromMinutes ?? null,
    dayGuessed: pick?.day === undefined && !!said?.date,
    time: pick?.time ?? null,
  };
}

/**
 * What Create event opens New event on (#8159): the name, the day, the
 * time the card picked or none (so its Create stays grey until one is set),
 * and the description: the minutes' context and, when the app has one, a
 * link back to them. Kept under the suggestion's key with its day and time,
 * so going back to the minutes keeps what was typed, and a new pick on the
 * card opens on that pick rather than on the kept draft.
 */
function suggestedEventSeed(
  suggestionId: string,
  values: { name: string; day: string | null; time: string | null },
  context: string | null,
  minutesLink: string | null,
  now: Date = new Date(),
): { draft: EventFormDraft; key: string } {
  const draft = eventFormDraftFrom(
    {
      name: values.name,
      ...(values.day ? { date: values.day } : {}),
      description: [context, minutesLink].filter(Boolean).join("\n\n"),
    },
    now,
  );
  const untimed = { ...draft, startTime: "", endTime: "" };
  return {
    key: `suggestion-event:${suggestionId}:${values.day ?? ""}:${values.time ?? ""}`,
    draft: values.time ? withEventFormStart(untimed, values.time) : untimed,
  };
}

/** Who the suggestion itself names, as the minutes said it. */
export function suggestedTaskWhoOf(
  task: WaitingTaskSuggestion["task"],
): SuggestedTaskWho {
  // Read as the action item it came from. A role's or group's audience
  // never comes from minutes, and its people aren't the item's.
  const who = actionItemWhoOf({
    owner_user_id: task.assignee_id ?? null,
    assignee_ids: task.audience ? null : (task.assignee_ids ?? null),
    audience: task.meeting_invited ? "invited" : null,
  });
  return who.kind === "nobody" ? null : who;
}

/**
 * Frapp's guess for what the minutes left out: the one member the item names
 * as its doer, only where it names nobody, and a week after the meeting
 * where it names no day.
 */
export function suggestedTaskGuess(
  item: WaitingTaskSuggestion,
  members: Parameters<typeof suggestTaskOwner>[1],
  meetingStart: string | null | undefined,
  now: Date = new Date(),
): SuggestedTaskGuess {
  const named = suggestedTaskWhoOf(item.task) !== null || !!item.task.audience;
  return {
    userId:
      named || item.task.last_year_on
        ? null
        : suggestTaskOwner(item.quote ?? item.task.title, members),
    due: item.task.due_date ? null : suggestTaskDue(meetingStart, now),
  };
}

/** The card as it stands: the officer's pick, else the minutes', else Frapp's guess. */
export function suggestedTaskValues(
  item: WaitingTaskSuggestion,
  pick: SuggestedTaskPick | undefined,
  guess: SuggestedTaskGuess,
): {
  who: SuggestedTaskWho;
  /** The who is Frapp's guess: dashed, and said so. */
  whoGuessed: boolean;
  due: string | null;
  dueGuessed: boolean;
} {
  const said = suggestedTaskWhoOf(item.task);
  const picked = pick?.who;
  const who: SuggestedTaskWho =
    picked !== undefined
      ? !Array.isArray(picked)
        ? { kind: "set", set: picked }
        : picked.length > 0
          ? { kind: "people", userIds: picked }
          : null
      : (said ??
        (guess.userId ? { kind: "people", userIds: [guess.userId] } : null));
  const whoGuessed = pick?.who === undefined && !said && !!guess.userId;
  const due = pick?.due ?? item.task.due_date ?? guess.due ?? null;
  const dueGuessed =
    pick?.due === undefined && !item.task.due_date && !!guess.due;
  return { who, whoGuessed, due, dueGuessed };
}

/**
 * What Create task sends: no who-field when the card shows what the
 * minutes said (several members, or everyone invited, #6631), the officer's
 * pick in place of it when they made one, and Frapp's guess only as the
 * card showed it. `null` when there is nobody to give it to yet.
 */
export function suggestedTaskAccept(
  item: WaitingTaskSuggestion,
  pick: SuggestedTaskPick | undefined,
  guess: SuggestedTaskGuess,
): { task?: TaskSuggestionEdits; guessed?: AiSuggestionGuess } | null {
  const values = suggestedTaskValues(item, pick, guess);
  if (!values.who) return null;
  const edits: TaskSuggestionEdits = {};
  if (pick?.who !== undefined || values.whoGuessed) {
    const target =
      values.who.kind === "set"
        ? values.who.set
        : {
            kind: "people" as const,
            userIds: values.who.kind === "people" ? values.who.userIds : [],
          };
    Object.assign(edits, taskWhoSuggestionFields({ kind: "each", target }));
  }
  if (values.due !== (item.task.due_date ?? null)) {
    edits.due_date = values.due;
    edits.due_at = null;
  }
  const guessed = suggestedTaskGuessed(guess);
  return {
    ...(Object.keys(edits).length > 0 ? { task: edits } : {}),
    ...(guessed ? { guessed } : {}),
  };
}

/**
 * What the card guessed, as an accept reports it for the change log
 * (2026-12-01), so an overridden guess is told apart from a kept one.
 */
function suggestedTaskGuessed(
  guess: SuggestedTaskGuess,
): AiSuggestionGuess | undefined {
  const guessed: AiSuggestionGuess = {
    ...(guess.userId ? { assignee_id: guess.userId } : {}),
    ...(guess.due ? { due_date: guess.due } : {}),
  };
  return Object.keys(guessed).length > 0 ? guessed : undefined;
}

/**
 * Change before creating's accept: exactly what the task form holds, every
 * field the form shows sent, so a value the form left empty is cleared
 * rather than kept from the suggestion. Web's and the phone's forms both
 * send this. While the form keeps Everyone invited (#7533) no who-field
 * goes, so the server gives it to everyone the meeting invites at accept,
 * as Create task as shown does.
 */
export function suggestionEditsFromForm(
  body: {
    title: string;
    description?: string;
    due_date?: string;
    due_at?: string;
    point_reward?: number;
    proof_kind?: TaskSuggestionEdits["proof_kind"];
    recurrence_rule?: string;
  },
  who: {
    assigneeIds: readonly string[];
    /** `"invited"` while the form keeps Everyone invited, or a set picked. */
    audience: "invited" | TaskWhoSet | null;
    /** One task, for whichever of them claims it. */
    upForGrabs?: boolean;
  },
): TaskSuggestionEdits {
  return {
    title: body.title,
    description: body.description ?? null,
    ...(who.audience === "invited"
      ? {}
      : taskWhoSuggestionFields({
          kind: who.upForGrabs ? "someone" : "each",
          target: who.audience ?? {
            kind: "people",
            userIds: [...who.assigneeIds],
          },
        })),
    due_date: body.due_date ?? null,
    due_at: body.due_at ?? null,
    point_reward: body.point_reward ?? null,
    proof_kind: body.proof_kind ?? null,
    recurrence_rule: body.recurrence_rule ?? null,
  };
}

/**
 * The who chip's words: names, "Everyone invited", or null for Who?. A set
 * is named by the chip itself, which reads the chapter's sets; here it
 * reads null.
 */
export function suggestedTaskWhoLabel(
  who: SuggestedTaskWho,
  nameOf: (userId: string) => string,
): string | null {
  if (who?.kind === "set") return null;
  return actionItemWhoLabel(who ?? { kind: "nobody" }, nameOf);
}

/** Why an accept or dismiss was refused, in words an officer can act on. */
export function suggestedTaskRefusal(error: unknown): string {
  return aiSuggestionRefusalLine(codeOf(error)) ?? AI_SUGGESTION_COPY.tryAgain;
}

/** What a press on the card came to, for the app to say. */
export type SuggestedTaskOutcome =
  | {
      ok: true;
      line: string;
      detail?: string;
      /** What the toast's Open opens: the task or event it is now. */
      open?: { kind: "task" | "event"; id: string };
    }
  | { ok: false; line: string; detail: string };

/** Add to next meeting's agenda's outcome, with its Undo. */
type SuggestedTaskAgendaOutcome =
  | {
      ok: true;
      line: string;
      detail: string | null;
      /** The meeting it went to, when the officer may see it. */
      meetingId: string | null;
      undo: () => Promise<SuggestedTaskOutcome>;
    }
  | { ok: false; line: string; detail: string };

export interface SuggestedTaskCard {
  /** The card on show, from 0, and how many wait. */
  at: number;
  count: number;
  item: WaitingTaskSuggestion;
  title: string;
  /** The item's context, three muted lines at most (`suggestionContext`). */
  context: string | null;
  who: SuggestedTaskWho;
  whoLabel: string | null;
  whoGuessed: boolean;
  due: string | null;
  dueGuessed: boolean;
  /** Create task was pressed with nobody on it: Who? asks in the warning tone. */
  flagged: boolean;
  /** A press on this card is on its way. */
  busy: boolean;
  creating: boolean;
  /** Task or Event (#8159), as the switch holds it. */
  kind: SuggestionKind;
  setKind: (kind: SuggestionKind) => void;
  /** Whether the officer may make it an event: Events on, and allowed to. */
  canEvent: boolean;
  /** The Event side's name, day, and whether Frapp read the day. */
  eventName: string;
  eventDay: string | null;
  eventDayGuessed: boolean;
  pickEventDay: (day: string) => void;
  /** The start the Time chip picked (`HH:MM`), or null. */
  eventTime: string | null;
  pickEventTime: (time: string) => void;
  /** New event's draft for Create event, with a link back to the minutes. */
  eventSeed: (minutesLink: string | null) => {
    draft: EventFormDraft;
    key: string;
  };
  /**
   * What it reads like on the side shown (#5562, #8159): an open task, or
   * that day's event. Null with none, or on the Event side with no day.
   */
  match: SuggestionMatch | null;
  /** Add to next meeting's agenda is offered (Events on). */
  canAgenda: boolean;
  previous: (() => void) | null;
  next: (() => void) | null;
  /**
   * Who the card's chip picked: people, nobody, or Everyone invited, which
   * puts back who the minutes said. Both apps' chips hand theirs straight
   * here, so the same tap means the same on each.
   */
  pickWho: (who: TaskPickedWho) => void;
  pickDue: (day: string) => void;
  create: () => Promise<SuggestedTaskOutcome | null>;
  /** What the card guessed, sent with any accept for the change log. */
  guessed: AiSuggestionGuess | undefined;
  /** Change before creating's own accept, with exactly what the form holds. */
  createWith: (task: TaskSuggestionEdits) => Promise<void>;
  dismiss: () => Promise<SuggestedTaskOutcome | null>;
  /**
   * Dismissed because the job is finished, which later drafts learn from
   * (`spec/behavior/meetings.md` § Suggested tasks).
   */
  alreadyDone: () => Promise<SuggestedTaskOutcome | null>;
  toAgenda: () => Promise<SuggestedTaskAgendaOutcome>;
  /** Same task or Same event: the suggestion is that, and its item follows it. */
  sameAsMatch: () => Promise<SuggestedTaskOutcome>;
  /**
   * After New event made the event from Create event: the suggestion is
   * that event, and the card moves on. When the suggestion can't record it
   * (it expired, or someone else decided it), it is dismissed instead, so
   * it is never offered again for an event already made.
   */
  madeEvent: (
    eventId: string | null,
    name: string,
  ) => Promise<SuggestedTaskOutcome>;
}

/**
 * The card for one meeting's waiting suggestions, or null with nothing
 * waiting (the server lists them only for someone who could create them,
 * so nobody else gets a card). `only` is the id of the one to show, for the
 * form it is changed in: null once it waits no more.
 */
export function useSuggestedTaskCard(
  given: { id: string; event_start_time: string } | null,
  only?: string,
): SuggestedTaskCard | null {
  // Nothing to decide while the chapter is chat only (#8877).
  const meeting = useChatOnly() ? null : given;
  const list = useAiSuggestions({
    source: meeting ? { type: "meeting", id: meeting.id } : undefined,
    enabled: !!meeting,
  });
  const items = useMemo(
    () =>
      (meeting ? (list.data?.items ?? []) : [])
        .filter(isWaitingTask)
        .filter((item) => only === undefined || item.id === only),
    [list.data, meeting, only],
  );
  const membersQuery = useMembers({ enabled: items.length > 0 });
  const members = useMemo(
    () => (membersQuery.data ?? []).filter((member) => member.user_id),
    [membersQuery.data],
  );
  const { nameFor } = useMemberDisplayNames();
  const chapter = useCurrentChapter().data;
  const eventsOn =
    !!chapter && isModuleEnabled(chapter.enabled_modules, "events");
  const accept = useAcceptAiSuggestion();
  const dismiss = useDismissAiSuggestion();
  const toNextAgenda = useSendAiSuggestionToNextAgenda();
  const undoNextAgenda = useUndoAiSuggestionNextAgenda();
  const similar = useSimilarTasks(items);
  const permissions = useMyPermissions().data?.permissions;
  const canEvent =
    eventsOn &&
    canAll(
      EVENT_CREATE_PERMISSIONS,
      permissions as readonly string[] | undefined,
    );
  // Kept for the meeting across the card leaving the page (its minutes go
  // once two more things are opened over them, or another page is), so coming
  // back finds it where it was.
  const scope = meeting?.id ?? null;
  const [kinds, setKinds] = useKept<Record<string, SuggestionKind>>(
    scope,
    "kinds",
    {},
  );
  const [eventPicks, setEventPicks] = useKept<
    Record<string, SuggestedEventPick>
  >(scope, "eventPicks", {});
  // Read with the card, for whoever may make events, so a match row is in
  // place before Event is tapped rather than landing under the pointer.
  const eventsQuery = useEvents({ enabled: canEvent && items.length > 0 });
  const events = useMemo(
    () => readComingUpEvents(eventsQuery.data),
    [eventsQuery.data],
  );
  const [index, setIndex] = useKept<number>(scope, "index", 0);
  const [picks, setPicks] = useKept<Record<string, SuggestedTaskPick>>(
    scope,
    "picks",
    {},
  );
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  const meetingStart = meeting?.event_start_time ?? null;
  const guesses = useMemo(
    () =>
      new Map(
        items.map((item) => [
          item.id,
          suggestedTaskGuess(item, members, meetingStart),
        ]),
      ),
    [items, members, meetingStart],
  );

  if (items.length === 0) return null;
  // The same place in the list once the one before it is decided and drops
  // out, so the next slides in under the officer.
  const at = Math.min(index, items.length - 1);
  const item = items[at]!;
  const guess = guesses.get(item.id) ?? { userId: null, due: null };
  const pick = picks[item.id];
  const values = suggestedTaskValues(item, pick, guess);
  const nameOf = (userId: string) => memberLabel(nameFor(userId), userId);
  const kind: SuggestionKind = canEvent
    ? (kinds[item.id] ?? suggestionStartKind(item.task))
    : "task";
  const event = suggestedEventValues(item.task, eventPicks[item.id]);
  const context = suggestionContext(item.task.description, item.quote);
  const twin = similar.twinOf(item.id);
  const dayEvent =
    kind === "event" && event.day
      ? sameDayEvent(event.name, event.day, events)
      : null;
  const match: SuggestionMatch | null =
    kind === "task"
      ? twin
        ? { kind: "task", task: twin }
        : null
      : dayEvent
        ? { kind: "event", event: dayEvent }
        : null;

  async function run<T>(work: () => Promise<T>): Promise<T> {
    setBusyId(item.id);
    try {
      return await work();
    } finally {
      setBusyId(null);
    }
  }

  /** Off the list without making anything, and why when the member said. */
  const takeDown = (reason?: AiSuggestionDismissReason) =>
    run(async (): Promise<SuggestedTaskOutcome | null> => {
      try {
        await dismiss.mutateAsync({ id: item.id, reason });
        return null;
      } catch (error) {
        return {
          ok: false,
          line: AI_SUGGESTION_COPY.dismissFailed,
          detail: suggestedTaskRefusal(error),
        };
      }
    });

  return {
    at,
    count: items.length,
    item,
    title: item.task.title,
    context,
    who: values.who,
    whoLabel: suggestedTaskWhoLabel(values.who, nameOf),
    whoGuessed: values.whoGuessed,
    due: values.due,
    dueGuessed: values.dueGuessed,
    flagged: flagged.has(item.id) && !values.who,
    busy: busyId !== null,
    creating: creatingId === item.id,
    kind,
    setKind: (next) => setKinds((now) => ({ ...now, [item.id]: next })),
    canEvent,
    eventName: event.name,
    eventDay: event.day,
    eventDayGuessed: event.dayGuessed,
    pickEventDay: (day) =>
      setEventPicks((now) => ({
        ...now,
        [item.id]: { ...now[item.id], day },
      })),
    eventTime: event.time,
    pickEventTime: (time) =>
      setEventPicks((now) => ({
        ...now,
        [item.id]: { ...now[item.id], time },
      })),
    eventSeed: (minutesLink) =>
      suggestedEventSeed(item.id, event, context, minutesLink),
    match,
    canAgenda:
      eventsOn && item.source.type === "meeting" && !item.task.last_year_on,
    // Held while a press is on its way: the list closes up under the card
    // once it lands, so a page turned meanwhile would skip a suggestion.
    previous: at > 0 && busyId === null ? () => setIndex(at - 1) : null,
    next:
      at < items.length - 1 && busyId === null ? () => setIndex(at + 1) : null,
    pickWho: (who) => {
      const picked: string[] | TaskWhoSet | null =
        who.kind === "invited"
          ? null
          : who.kind === "set"
            ? who.set
            : who.kind === "people"
              ? who.userIds
              : [];
      setPicks((now) => {
        const rest: SuggestedTaskPick = { ...now[item.id] };
        delete rest.who;
        return {
          ...now,
          [item.id]: picked === null ? rest : { ...rest, who: picked },
        };
      });
    },
    pickDue: (day) =>
      setPicks((now) => ({ ...now, [item.id]: { ...now[item.id], due: day } })),
    create: async () => {
      const body = suggestedTaskAccept(item, pick, guess);
      if (!body) {
        setFlagged((now) => new Set(now).add(item.id));
        return null;
      }
      setCreatingId(item.id);
      try {
        return await run(async (): Promise<SuggestedTaskOutcome> => {
          try {
            await accept.mutateAsync({ id: item.id, ...body });
            return {
              ok: true,
              line: AI_SUGGESTION_COPY.created,
              detail: item.task.title,
            };
          } catch (error) {
            return {
              ok: false,
              line: AI_SUGGESTION_COPY.acceptFailed,
              detail: suggestedTaskRefusal(error),
            };
          }
        });
      } finally {
        setCreatingId(null);
      }
    },
    guessed: suggestedTaskGuessed(guess),
    createWith: async (task) => {
      await accept.mutateAsync({
        id: item.id,
        task,
        guessed: suggestedTaskGuessed(guess),
      });
    },
    dismiss: () => takeDown(),
    alreadyDone: () => takeDown("already_done"),
    toAgenda: () =>
      run(async (): Promise<SuggestedTaskAgendaOutcome> => {
        const id = item.id;
        try {
          const outcome = await toNextAgenda.mutateAsync(id);
          const lines = nextAgendaOutcomeLines(outcome);
          return {
            ok: true,
            line: lines.title,
            detail: lines.body,
            meetingId: outcome.meeting?.id ?? null,
            undo: async () => {
              try {
                await undoNextAgenda.mutateAsync(id);
                return { ok: true, line: AI_SUGGESTION_COPY.undone };
              } catch (error) {
                return {
                  ok: false,
                  line: AI_SUGGESTION_COPY.undoFailed,
                  detail: suggestedTaskRefusal(error),
                };
              }
            },
          };
        } catch (error) {
          return {
            ok: false,
            line: AI_SUGGESTION_COPY.toAgendaFailed,
            detail: suggestedTaskRefusal(error),
          };
        }
      }),
    sameAsMatch: () =>
      run(async (): Promise<SuggestedTaskOutcome> => {
        const failed =
          match?.kind === "event"
            ? SIMILAR_TASK_COPY.linkEventFailed
            : SIMILAR_TASK_COPY.linkFailed;
        if (!match)
          return {
            ok: false,
            line: failed,
            detail: AI_SUGGESTION_COPY.tryAgain,
          };
        try {
          if (match.kind === "task") {
            await accept.mutateAsync({
              id: item.id,
              task: { existing_task_id: match.task.id },
            });
            return {
              ok: true,
              line: SIMILAR_TASK_COPY.linked,
              detail: match.task.title,
              open: { kind: "task", id: match.task.id },
            };
          }
          await accept.mutateAsync({
            id: item.id,
            task: { existing_event_id: match.event.id },
          });
          return {
            ok: true,
            line: SIMILAR_TASK_COPY.linkedEvent,
            detail: match.event.name,
            open: { kind: "event", id: match.event.id },
          };
        } catch (error) {
          return {
            ok: false,
            line: failed,
            detail: suggestedTaskRefusal(error),
          };
        }
      }),
    madeEvent: (eventId, name) =>
      run(async (): Promise<SuggestedTaskOutcome> => {
        // The event is made either way: the suggestion names it, or is taken
        // down so its card never offers to make it again.
        await settleProposedEvent(
          { accept, dismiss },
          item.id,
          eventId,
          "task",
        );
        return {
          ok: true,
          line: SUGGESTION_KIND_COPY.createdEvent(name),
          ...(eventId ? { open: { kind: "event" as const, id: eventId } } : {}),
        };
      }),
  };
}

/** What a form filled in from one of a meeting's suggestions waits for. */
export type MeetingSuggestion =
  | { status: "loading" }
  /** It waits no more, or never did. */
  | { status: "gone" }
  | { status: "error" }
  | {
      status: "ready";
      card: SuggestedTaskCard;
      /** It was decided since, by the form's own Create too. */
      decided: SuggestionDecided;
    };

/**
 * One of a meeting's waiting suggestions by its id, as its card stands on
 * the minutes, for the form an address opens on it. It is kept as the form
 * opened on it, with whether it was `decided` since: the form's own Create
 * takes it off the list, and only the form knows that was its own.
 */
export function useMeetingSuggestion(
  meetingId: string,
  suggestionId: string,
): MeetingSuggestion {
  const meeting = useMeeting(meetingId);
  const list = useAiSuggestions({
    source: { type: "meeting", id: meetingId },
  });
  const card = useSuggestedTaskCard(meeting.data ?? null, suggestionId);
  // Who Frapp guesses it is for is read from the members.
  const guesses = !useMembers().isPending;
  const [found, setFound] = useState<SuggestedTaskCard | null>(null);
  const decided = useSuggestionDecided(suggestionId, !list.data || !!card);
  if (card && guesses && !found) setFound(card);
  if (found) return { status: "ready", card: found, decided };
  if (card) return { status: "loading" };
  if (meeting.data && list.data) return { status: "gone" };
  return { status: meeting.isError || list.isError ? "error" : "loading" };
}

/**
 * What the card holds for one meeting, kept beyond its own mount: its
 * minutes leave the page once two more things are opened over them, or
 * another page is, and coming back should find the card as it was (on the
 * suggestion, the side and the picks). In memory only.
 */
const KEPT = new Map<string, Record<string, unknown>>();
carriesOver("suggested-task-cards", {
  take: () => [...KEPT],
  give: (kept) => {
    for (const [scope, card] of kept as [string, Record<string, unknown>][])
      KEPT.set(scope, card);
  },
});

/** Forgets every meeting's kept card, as a spec starts. */
export function forgetKeptSuggestionCards(): void {
  KEPT.clear();
}

function useKept<T>(
  scope: string | null,
  name: string,
  initial: T,
): [T, (next: T | ((now: T) => T)) => void] {
  const [value, setValue] = useState<T>(() =>
    scope && KEPT.get(scope)?.[name] !== undefined
      ? (KEPT.get(scope)![name] as T)
      : initial,
  );
  const set = (next: T | ((now: T) => T)) =>
    setValue((now) => {
      const value =
        typeof next === "function" ? (next as (now: T) => T)(now) : next;
      if (scope) KEPT.set(scope, { ...KEPT.get(scope), [name]: value });
      return value;
    });
  return [value, set];
}
