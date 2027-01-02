"use client";

import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { cardFacts } from "@repo/chat-core/card-lines";
import { carriesOver } from "@repo/chat-core/carry-over";
import { formatEventDay } from "@repo/formatting";
import {
  ACT_COPY,
  actConfirmRefusalLine,
  actEventPointsInput,
  actNoteLine,
  actPointsDoneLine,
  actPointsEdits,
  actWhenLine,
  attendanceToWire,
  chapterBaseRoleIds,
  DEFAULT_POINT_WORDS,
  eventInvitees,
  peopleCountLabel,
  TASK_AUDIENCE_SOMEONE,
  withAttendanceOff,
  type EventInviteCandidate,
  type PointWords,
} from "@repo/validation";
import { parseChapterRoles } from "./chapter-roles";
import { chapterEventsOff } from "./event-who-reach";
import { failureLine } from "./error-copy";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useActEventAudience, type ActResponse } from "./use-act";
import {
  settleProposedEvent,
  useAcceptAiSuggestion,
  useDismissAiSuggestion,
  type AiSuggestion,
  type PointsSuggestionEdits,
  type TaskSuggestionEdits,
} from "./use-ai-suggestions";
import type { AskProposalResolution } from "./use-ask";

/**
 * An Ask card's rules, shared by web and the phone (#7367): which edits a
 * Confirm sends, how a card that ended reads, and which errors mean it
 * stopped waiting. What each card shows and holds is
 * `use-ask-card-views.ts`'s, and how it is laid out is each app's. `spec/behavior/ai.md` §
 * Asking Frapp to do something.
 */

type ProposedTask = NonNullable<AiSuggestion["task"]>;
type ProposedPoints = NonNullable<AiSuggestion["points"]>;

/** The proposal is no longer waiting: a day passed, or it was decided elsewhere. */
export function askCardGone(error: unknown): boolean {
  return [
    "ai.suggestion.decided",
    "ai.suggestion.expired",
    "ai.suggestion.not_found",
  ].includes(codeOf(error) ?? "");
}

/** Why a Confirm or Dismiss was refused, in words an officer can act on. */
export function askCardRefusal(
  error: unknown,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return (
    actConfirmRefusalLine(codeOf(error) ?? null, words) ??
    failureLine(error, ACT_COPY.failed)
  );
}

/** What the card was about, in a few words, once it is one line. */
export function askCardHeadline(suggestion: AiSuggestion): string | null {
  if (suggestion.task) return suggestion.task.title;
  if (suggestion.new_event) return suggestion.new_event.name;
  if (suggestion.agenda_items) {
    const { events, event_id } = suggestion.agenda_items;
    return (
      (events.find((event) => event.id === event_id) ?? events[0])?.name ?? null
    );
  }
  if (suggestion.event_change) return suggestion.event_change.event.name;
  return suggestion.points?.reason ?? null;
}

/** What a card that ended says in its top line. */
export function askCardResolutionLine(
  resolution: AskProposalResolution,
): string {
  if (resolution.kind === "done") return resolution.line;
  if (resolution.kind === "cancelled") return ACT_COPY.cancelled;
  switch (resolution.why) {
    case "accepted":
      return ACT_COPY.gone_accepted;
    case "dismissed":
      return ACT_COPY.gone_dismissed;
    case "expired":
      return ACT_COPY.gone_expired;
    case "unavailable":
      return ACT_COPY.gone_unavailable;
    default:
      return ACT_COPY.gone;
  }
}

/** Where each kind of change can be opened, by the screen's own routes. */
export interface AskCardRoutes {
  /** The chapter's points ledger, for a role that reads it; null for none. */
  ledger: string | null;
  /** Directory's standings, which everyone can read; null for none. */
  standings: string | null;
  /** One task. */
  task: (taskId: string) => string;
  /** One task put up for grabs, which nobody has yet. */
  posting: (postingId: string) => string;
  /** The calendar. */
  events: string;
  /** One event. */
  event: (eventId: string) => string;
}

/**
 * Where a finished change can be opened: the event or the task itself.
 * After points are given, the chapter ledger where the new rows are, for a
 * role that reads it (`points:view_all`); else the standings.
 */
export function askCardResultLink(
  resolution: AskProposalResolution,
  canSeeLedger: boolean,
  routes: AskCardRoutes,
): { href: string; label: string } | null {
  if (resolution.kind !== "done") return null;
  switch (resolution.page) {
    case "points":
      if (canSeeLedger && routes.ledger) {
        return { href: routes.ledger, label: ACT_COPY.open_ledger };
      }
      return routes.standings
        ? { href: routes.standings, label: ACT_COPY.open_standings }
        : null;
    case "events":
      return resolution.id
        ? { href: routes.event(resolution.id), label: ACT_COPY.open_event }
        : { href: routes.events, label: ACT_COPY.open_events };
    case "tasks": {
      const { id, shown } = resolution;
      if (!id) return null;
      const open = shown?.task?.audience === TASK_AUDIENCE_SOMEONE;
      return {
        href: open ? routes.posting(id) : routes.task(id),
        label: ACT_COPY.open_task,
      };
    }
    default:
      return null;
  }
}

/** The notes beside a card ("'Jordan' was read as Jordan Ellis..."), as lines. */
export function askCardNoteLines(
  notes: ActResponse["notes"],
  nameOf: (userId: string) => string,
  words: PointWords = DEFAULT_POINT_WORDS,
): string[] {
  return notes.flatMap((note) => {
    const line = actNoteLine(
      {
        type: note.type,
        name: note.name ?? null,
        count: note.count ?? null,
        matched:
          note.type === "matched_name" && note.user_ids?.[0]
            ? nameOf(note.user_ids[0]) || null
            : null,
      },
      words,
    );
    return line ? [line] : [];
  });
}

/** What a Confirm sends with the accept, beside the suggestion's id. */
export interface AskCardEdits {
  points?: PointsSuggestionEdits;
  task?: TaskSuggestionEdits;
  newEventPoints?: number;
  /** An agenda card's picked event (#7997). */
  agendaEventId?: string;
  /** A change to a repeating event: which meetings (#7997). */
  eventChangeScope?: "instance" | "series";
}

/** A field on a card whose value Confirm can't send, with why. */
type AskCardField = "amount" | "reason" | "eventPoints";

/**
 * What reading a card's fields came to: the edits to send, a field to mark
 * with its words, or nobody left on it (`flag`), which the card says in its
 * own place.
 */
export type AskCardRead<T> =
  | { ok: true; edits: T | undefined }
  | { ok: false; field: AskCardField; error: string }
  | { ok: false; flag: "members" };

/** A card field's problem, as the card shows it under the field. */
export type AskCardFieldProblem = { field: AskCardField; error: string } | null;

/**
 * A points card's edits (#5117): the amount and reason typed under Edit,
 * and the members as the card now holds them. Only what changed is sent.
 */
export function askPointsCardEdits(
  points: ProposedPoints,
  input: {
    targets: readonly string[];
    /** Edit was pressed: the amount and reason are fields. */
    editing: boolean;
    amount: string;
    reason: string;
    /** The chapter's word for points, in a refusal (#7551). */
    words?: PointWords;
  },
): AskCardRead<PointsSuggestionEdits> {
  if (input.targets.length === 0) return { ok: false, flag: "members" };
  const changes: PointsSuggestionEdits = {};
  if (input.editing) {
    const read = actPointsEdits(
      points,
      input.amount,
      input.reason,
      input.words,
    );
    if (!read.ok) return { ok: false, field: read.field, error: read.error };
    Object.assign(changes, read.edits);
  }
  const changed =
    input.targets.length !== points.target_user_ids.length ||
    input.targets.some((id) => !points.target_user_ids.includes(id));
  if (changed) changes.target_user_ids = [...input.targets];
  return {
    ok: true,
    edits: Object.keys(changes).length > 0 ? changes : undefined,
  };
}

/** The points a points card shows while its amount is being typed. */
export function askPointsShownAmount(
  points: ProposedPoints,
  editing: boolean,
  amount: string,
): number {
  if (!editing) return points.amount;
  const read = actPointsEdits(points, amount, "-");
  return read.ok ? (read.edits.amount ?? points.amount) : points.amount;
}

/**
 * An event card's points, typed into its empty field when nobody said them
 * and nothing matched (#5148). Undefined when the card had its own.
 */
export function askEventPointsEdit(
  event: NonNullable<AiSuggestion["new_event"]>,
  typed: string,
  words: PointWords = DEFAULT_POINT_WORDS,
): AskCardRead<number> {
  if (event.point_value !== null) return { ok: true, edits: undefined };
  const read = actEventPointsInput(typed, words);
  return read.ok
    ? { ok: true, edits: read.value }
    : { ok: false, field: "eventPoints", error: read.error };
}

/**
 * A task with the card's edits laid over it. A field the edit cleared
 * (null) where the payload has no null leaves the key off, as the server
 * stores it.
 */
export function askCardEditedTask(
  task: ProposedTask,
  edits: TaskSuggestionEdits | undefined,
): ProposedTask {
  if (!edits) return task;
  const {
    audience_tier_id: tier,
    point_reward: points,
    followed_by: from,
    proof_kind: proof,
    recurrence_rule: repeat,
    ...rest
  } = edits;
  const next: ProposedTask = { ...task, ...rest };
  const lay = <
    K extends
      | "audience_tier_id"
      | "point_reward"
      | "followed_by"
      | "proof_kind"
      | "recurrence_rule",
  >(
    key: K,
    value: ProposedTask[K] | null | undefined,
  ) => {
    if (value === null) delete next[key];
    else if (value !== undefined) next[key] = value;
  };
  lay("audience_tier_id", tier);
  lay("point_reward", points);
  lay("followed_by", from);
  lay("proof_kind", proof);
  lay("recurrence_rule", repeat);
  return next;
}

/**
 * The card as it was carried out, with what the member changed on it, so
 * the line it ends as can still say what it was (#5148).
 */
export function askCardShownAfter(
  suggestion: AiSuggestion,
  edits: AskCardEdits,
  targets?: readonly string[],
): AiSuggestion {
  const { points, task, new_event: event } = suggestion;
  return {
    ...suggestion,
    points: points
      ? {
          ...points,
          target_user_ids: targets ? [...targets] : points.target_user_ids,
          amount: edits.points?.amount ?? points.amount,
          reason: edits.points?.reason ?? points.reason,
        }
      : points,
    task: task ? askCardEditedTask(task, edits.task) : task,
    new_event:
      event && edits.newEventPoints !== undefined
        ? { ...event, point_value: edits.newEventPoints, points_from: null }
        : event,
  };
}

type CardDoneMade = { id?: string | null; shown?: AiSuggestion | null };

/** What a card says and links to once it was carried out. */
type AskCardDone = (line: string, page: string, made: CardDoneMade) => void;

/** How a card's ending is told to the screen that holds it. */
export interface AskCardEnds {
  onDone: AskCardDone;
  /** Dismissed: the card as it stood. */
  onCancelled: (shown: AiSuggestion) => void;
  /** The proposal stopped waiting before the member decided. */
  onGone: (shown: AiSuggestion) => void;
}

/** A press the card refused, and which: what Try again presses. */
export type AskCardFailure = ActionFailure & { of: "confirm" | "dismiss" };

/**
 * Ends a proposal whose event its form has saved. A new event is recorded on
 * it. A change, or agenda items, can't be: the server makes those itself when
 * it accepts one, and would make them a second time, so the proposal is taken
 * down.
 */
export async function settleAskForm(
  mutations: Parameters<typeof settleProposedEvent>[0],
  suggestion: AiSuggestion,
  eventId: string | null,
): Promise<void> {
  if (suggestion.new_event) {
    return settleProposedEvent(mutations, suggestion.id, eventId);
  }
  await mutations.dismiss.mutateAsync(suggestion.id).catch(() => undefined);
}

/**
 * One waiting card's decisions (#7367): Confirm with the edits its fields
 * hold, Dismiss, and recording an event its Edit made in the event form.
 * `failure` is why a press was refused, for the card to say in an error
 * toast; a card that stopped waiting ends as gone instead.
 */
export function useAskProposalCard(
  suggestion: AiSuggestion,
  given: AskCardEnds,
  /** The chapter's word for points (#7551); today's Ask keeps "points". */
  words: PointWords = DEFAULT_POINT_WORDS,
) {
  // A card that ended is drawn as its fold from then on: what was kept for
  // it while it waited goes.
  const ends: AskCardEnds = {
    onDone: (line, page, made) => {
      forgetAskCard(suggestion.id);
      given.onDone(line, page, made);
    },
    onCancelled: (shown) => {
      forgetAskCard(suggestion.id);
      given.onCancelled(shown);
    },
    onGone: (shown) => {
      forgetAskCard(suggestion.id);
      given.onGone(shown);
    },
  };
  const accept = useAcceptAiSuggestion();
  const dismiss = useDismissAiSuggestion();
  const [failure, setFailure] = useState<AskCardFailure | null>(null);
  // Held from the press to the card's end, past the mutation itself, so a
  // second press can't land while the card is ending.
  const [deciding, setDeciding] = useState(false);
  // Confirm itself is on its way, as against Dismiss or a form's record.
  const [confirming, setConfirming] = useState(false);
  const busy = deciding || accept.isPending || dismiss.isPending;

  async function confirm(
    edits: AskCardEdits,
    targets?: readonly string[],
  ): Promise<void> {
    setFailure(null);
    setDeciding(true);
    setConfirming(true);
    try {
      const decision = await accept.mutateAsync({
        id: suggestion.id,
        ...edits,
      });
      const shown = askCardShownAfter(suggestion, edits, targets);
      const { points, task, agenda_items: agenda } = suggestion;
      if (agenda) {
        const eventId = edits.agendaEventId ?? agenda.event_id;
        ends.onDone(ACT_COPY.done_agenda, "events", {
          id: eventId,
          shown: {
            ...shown,
            agenda_items: { ...agenda, event_id: eventId },
          },
        });
      } else if (suggestion.event_change) {
        ends.onDone(ACT_COPY.done_event_change, "events", {
          id: suggestion.event_change.event.id,
          shown,
        });
      } else if (points) {
        const outcome = decision.result?.outcome;
        ends.onDone(
          actPointsDoneLine(
            edits.points?.amount ?? points.amount,
            outcome?.adjusted ??
              targets?.length ??
              points.target_user_ids.length,
            outcome?.skipped ?? 0,
            words,
          ),
          "points",
          { shown },
        );
      } else if (task) {
        ends.onDone(ACT_COPY.created, "tasks", {
          id: decision.result?.id ?? null,
          shown,
        });
      } else {
        ends.onDone(ACT_COPY.created, "events", {
          id: decision.result?.id ?? null,
          shown,
        });
      }
    } catch (error) {
      // A card that stopped waiting says so in its place, with no buttons.
      if (askCardGone(error)) ends.onGone(suggestion);
      else {
        setFailure({
          ...actionFailure(error, askCardRefusal(error, words)),
          of: "confirm",
        });
      }
    } finally {
      setDeciding(false);
      setConfirming(false);
    }
  }

  async function dismissCard(): Promise<void> {
    setFailure(null);
    setDeciding(true);
    try {
      await dismiss.mutateAsync(suggestion.id);
    } catch (error) {
      // Already decided elsewhere: it may have been confirmed, so the card
      // does not say dismissed.
      if (codeOf(error) === "ai.suggestion.decided") {
        ends.onGone(suggestion);
        return;
      }
      // Already gone is what Dismiss wanted.
      if (!askCardGone(error)) {
        setFailure({
          ...actionFailure(error, askCardRefusal(error, words)),
          of: "dismiss",
        });
        return;
      }
    } finally {
      setDeciding(false);
    }
    ends.onCancelled(suggestion);
  }

  /**
   * The form Edit opened is the confirm: it made or changed the event through
   * the event's own route, and the proposal is settled after it. The event is
   * saved either way, so the card says so either way. What the form saved is
   * the form's, so the card keeps only the event it was for.
   */
  async function recordMadeEvent(eventId: string | null): Promise<void> {
    setDeciding(true);
    await settleAskForm({ accept, dismiss }, suggestion, eventId);
    setDeciding(false);
    const line = suggestion.agenda_items
      ? ACT_COPY.done_agenda
      : suggestion.event_change
        ? ACT_COPY.done_event_change
        : ACT_COPY.created;
    ends.onDone(line, "events", { id: eventId });
  }

  /**
   * A task made in the full task form, whose Create task is the confirm:
   * the form's own fields are the edits, so the card shows the task the form
   * made. A refusal is thrown back for the form to show.
   */
  async function acceptFromForm(
    task: TaskSuggestionEdits | undefined,
  ): Promise<void> {
    setDeciding(true);
    let made: string | null;
    try {
      const decision = await accept.mutateAsync({ id: suggestion.id, task });
      made = decision.result?.id ?? null;
    } finally {
      setDeciding(false);
    }
    ends.onDone(ACT_COPY.created, "tasks", {
      id: made,
      shown: askCardShownAfter(suggestion, { task }),
    });
  }

  return {
    busy,
    /** Confirm is on its way: only the named action dims. */
    accepting: confirming || accept.isPending,
    failure,
    confirm,
    dismiss: dismissCard,
    recordMadeEvent,
    acceptFromForm,
  };
}

/**
 * The event pick a `needs_event` answer waits on ("everyone who came"): the
 * pick is sent, and the answer is a new proposal for the same turn. The
 * conversation's other waiting cards stay.
 */
export function useAskEventPick(
  proposal: ActResponse,
  onProposal: (proposal: ActResponse) => void,
) {
  const audience = useActEventAudience();
  const [failure, setFailure] = useState<
    (ActionFailure & { eventId: string }) | null
  >(null);
  async function pick(eventId: string): Promise<void> {
    const choice = proposal.event_choice;
    if (!choice || audience.isPending) return;
    setFailure(null);
    try {
      onProposal(
        await audience.mutateAsync({
          eventId,
          amount: choice.amount,
          reason: choice.reason,
          keepEarlier: true,
        }),
      );
    } catch (error) {
      setFailure({
        ...actionFailure(error, failureLine(error, ACT_COPY.failed)),
        eventId,
      });
    }
  }
  return {
    busy: audience.isPending,
    failure,
    /** The same event, picked again after it failed. */
    retry: () => {
      if (failure) void pick(failure.eventId);
    },
    pick,
  };
}

/**
 * Everyone an event card brings in, by user id (#6626, #6359), by the event
 * page's own rule (`eventInvitees`), so the card's count and the made event's
 * Who's coming never disagree: Everyone leaves out whom the chapter's Events
 * switches do (#8816), read from `rolesData` (`GET /v1/roles`), and brings in
 * nobody until that has loaded. Null for a card with no invite list (one made
 * before #5853) or one on the calendar only, which nobody attends.
 */
export function askEventPeople(
  event: NonNullable<AiSuggestion["new_event"]>,
  members: readonly EventInviteCandidate[],
  rolesData: unknown,
): string[] | null {
  const attendance = event.attendance;
  if (!attendance || attendance.calendarOnly) return null;
  const off = chapterEventsOff(rolesData);
  if (!off) return [];
  const asked = {
    ...attendanceToWire(withAttendanceOff(attendance, off)),
    base_role_ids: chapterBaseRoleIds(parseChapterRoles(rolesData)),
  };
  return eventInvitees(asked, members).map((member) => member.user_id);
}

/**
 * Who an event card invites, in words: the card's own line where it sets
 * anyone apart, with how many that comes to once it is known; else everyone,
 * required or not.
 */
export function askEventInvitedLine(
  event: NonNullable<AiSuggestion["new_event"]>,
  people: readonly string[] | null,
): string {
  const { attendance, attendance_line: line, is_mandatory: must } = event;
  const apart =
    !attendance ||
    attendance.calendarOnly ||
    attendance.everyone === "not_invited" ||
    Object.keys(attendance.roles).length > 0 ||
    Object.keys(attendance.people ?? {}).length > 0;
  if (!apart || !line) {
    return must ? ACT_COPY.everyone_required : ACT_COPY.everyone_optional;
  }
  return cardFacts(line, !!people?.length && peopleCountLabel(people.length));
}

/**
 * What an officer changed on a waiting card, kept past the card itself
 * (#7367): the conversation outlives its page, so a card drawn again (a
 * source followed and come back from) must not put back a member who was
 * taken off, or Confirm would give them the points. Kept by the suggestion's
 * id for the life of the app, as the legacy cards' stores did.
 */
const KEPT_CARD_STATE = new Map<string, unknown>();
carriesOver("ask-cards", {
  take: () => [...KEPT_CARD_STATE],
  give: (kept) => {
    for (const [field, value] of kept as [string, unknown][])
      KEPT_CARD_STATE.set(field, value);
  },
});

/** Forgets what was kept for a card: it ended, so nothing will draw it again. */
export function forgetAskCard(suggestionId: string): void {
  for (const key of KEPT_CARD_STATE.keys()) {
    if (key.startsWith(`${suggestionId}:`)) KEPT_CARD_STATE.delete(key);
  }
}

/** `useState` for one of a waiting card's fields, kept by its id. */
export function useAskCardKept<T>(
  suggestionId: string,
  field: string,
  initial: T | (() => T),
): [T, (next: T | ((was: T) => T)) => void] {
  const key = `${suggestionId}:${field}`;
  const [value, setValue] = useState<T>(() =>
    KEPT_CARD_STATE.has(key)
      ? (KEPT_CARD_STATE.get(key) as T)
      : typeof initial === "function"
        ? (initial as () => T)()
        : initial,
  );
  const set = (next: T | ((was: T) => T)) =>
    setValue((was) => {
      const now =
        typeof next === "function" ? (next as (was: T) => T)(was) : next;
      KEPT_CARD_STATE.set(key, now);
      return now;
    });
  return [value, set];
}

type EditedEvent = NonNullable<AiSuggestion["agenda_items"]>["events"][number];
type EventChangeRow = NonNullable<
  AiSuggestion["event_change"]
>["changes"][number];

/** An edited event's day, as its card names it: "Saturday, January 9". */
export function askEditedEventDay(event: EditedEvent): string {
  const timing = event.start_date ? "all_day" : "timed";
  return formatEventDay({ ...event, timing }) ?? "";
}

/** One row of a change card: what it is, what goes, what comes (#7997). */
export interface AskEventChangeLine {
  field: EventChangeRow["field"];
  label: string;
  /** Struck through; null when nothing goes (notes added to, or empty). */
  before: string | null;
  /** In green: the new value, or only what is added to the notes. */
  after: string | null;
  /** The notes as they stand, shown above what is added. */
  kept: string | null;
}

function changeValue(
  field: EventChangeRow["field"],
  value: string | null,
): string | null {
  if (value === null) return null;
  if (field !== "start_time" && field !== "end_time") return value;
  return actWhenLine(value);
}

/** A change card's rows, in the card's order. */
export function askEventChangeLines(
  change: NonNullable<AiSuggestion["event_change"]>,
): AskEventChangeLine[] {
  return change.changes.map((row) =>
    row.field === "notes" && row.added
      ? {
          field: row.field,
          label: ACT_COPY.field_change.notes,
          before: null,
          after: row.added,
          kept: row.before,
        }
      : {
          field: row.field,
          label: ACT_COPY.field_change[row.field],
          before: changeValue(row.field, row.before),
          after: changeValue(row.field, row.after),
          kept: null,
        },
  );
}
