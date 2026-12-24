"use client";

import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { dueEntryFields, dueEntryPassed } from "@repo/formatting";
import {
  ACT_COPY,
  actConfirmRefusalLine,
  actEventPointsInput,
  actNoteLine,
  actPointsDoneLine,
  actPointsEdits,
  actWhenLine,
  actWhenParts,
  attendanceToWire,
  chapterBaseRoleIds,
  DEFAULT_POINT_WORDS,
  eventInvitees,
  meetingDueLabel,
  sameTaskWho,
  taskWhoSuggestionFields,
  TASK_TITLE_MAX_LENGTH,
  withAttendanceOff,
  type EventInviteCandidate,
  type PointWords,
  type TaskProofKind,
  type TaskWho,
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

/** The accept route's limit on a task suggestion's details. */
export const ASK_TASK_DETAILS_MAX_LENGTH = 2000;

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
  /** Activity, where tasks live since #5948. */
  activity: string;
  /** What the link to `activity` says, where it isn't Activity. */
  activityLabel?: string;
  /** The calendar. */
  events: string;
  /** One event. */
  event: (eventId: string) => string;
}

/**
 * Where a finished change can be opened: the event itself, else its page.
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
    case "tasks":
      return {
        href: routes.activity,
        label: routes.activityLabel ?? ACT_COPY.open_activity,
      };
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
export type AskCardField =
  "amount" | "reason" | "taskName" | "taskPoints" | "eventPoints";

/**
 * What reading a card's fields came to: the edits to send, a field to mark
 * with its words, or something still missing (`flag`) that the card says
 * in its own place: no members, nobody to give the task to, a due time gone
 * by.
 */
export type AskCardRead<T> =
  | { ok: true; edits: T | undefined }
  | { ok: false; field: AskCardField; error: string }
  | { ok: false; flag: AskCardFlag };

/** Something missing that a card says in its own place. */
export type AskCardFlag = "members" | "who" | "due";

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

/** A task card as its fields hold it, for {@link askTaskCardEdits}. */
export interface AskTaskCardInput {
  who: TaskWho | null;
  /** The card's own who, as the proposal named it. */
  suggestedWho: TaskWho | null;
  /** A due entry (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`), or "" for none. */
  due: string;
  /** The proposal's own due entry: kept even once its time has passed (#4512). */
  suggestedDue: string;
  /** Edit was pressed: the name, details, points and proof are fields. */
  editing: boolean;
  taskName: string;
  details: string;
  taskPoints: string;
  proof: TaskProofKind;
  /** The group it is from as shown (none for up for grabs or a repeat). */
  from: string | null;
  /** The repeat as shown: the proposal's rule moved to the due day, or null. */
  repeatRule: string | null;
  now?: Date;
  /** The chapter's word for points, in a refusal (#7551). */
  words?: PointWords;
}

/**
 * A task card's edits (#5117, 2026-11-22): only what differs from the
 * proposal is sent. "Who" is one answer, so a changed pick sends every
 * who-field. A task can be confirmed with no due date (#5761), never with a
 * newly picked due time that has gone by.
 */
export function askTaskCardEdits(
  task: ProposedTask,
  input: AskTaskCardInput,
): AskCardRead<TaskSuggestionEdits> {
  const changes: TaskSuggestionEdits = {};
  if (input.editing) {
    const name = input.taskName.trim().slice(0, TASK_TITLE_MAX_LENGTH);
    if (!name) {
      return { ok: false, field: "taskName", error: ACT_COPY.no_task_name };
    }
    if (name !== task.title) changes.title = name;
    const said =
      input.details.trim().slice(0, ASK_TASK_DETAILS_MAX_LENGTH) || null;
    if (said !== (task.description ?? null)) changes.description = said;
    // Blank is no points; anything else reads as an event's points do.
    const read = input.taskPoints.trim()
      ? actEventPointsInput(input.taskPoints, input.words)
      : ({ ok: true, value: 0 } as const);
    if (!read.ok) return { ok: false, field: "taskPoints", error: read.error };
    const pointsNow = read.value > 0 ? read.value : null;
    if (pointsNow !== (task.point_reward ?? null)) {
      changes.point_reward = pointsNow;
    }
    if (input.proof !== (task.proof_kind ?? "none")) {
      changes.proof_kind = input.proof;
    }
  }
  if (input.from !== (task.followed_by ?? null)) {
    changes.followed_by = input.from;
  }
  if (task.recurrence_rule && input.repeatRule !== task.recurrence_rule) {
    changes.recurrence_rule = input.repeatRule;
  }
  if (!input.who) return { ok: false, flag: "who" };
  if (dueEntryPassed(input.due, input.now ?? new Date(), input.suggestedDue)) {
    return { ok: false, flag: "due" };
  }
  if (!sameTaskWho(input.who, input.suggestedWho)) {
    Object.assign(changes, taskWhoSuggestionFields(input.who));
  }
  const fields = input.due ? dueEntryFields(input.due) : null;
  const dueDate = fields?.due_date ?? null;
  const dueAt = fields?.due_at ?? null;
  if (dueDate !== (task.due_date ?? null) || dueAt !== (task.due_at ?? null)) {
    changes.due_date = dueDate;
    changes.due_at = dueAt;
  }
  return {
    ok: true,
    edits: Object.keys(changes).length > 0 ? changes : undefined,
  };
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
export type AskCardDone = (
  line: string,
  page: string,
  made: CardDoneMade,
) => void;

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
        ends.onDone(ACT_COPY.done_task, "tasks", { shown });
      } else {
        ends.onDone(ACT_COPY.done_event, "events", {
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
   * Create in the event form is the confirm: the form made the event through
   * its own route, and the proposal records it (or is taken down). The event
   * is made either way, so the card says so either way. What the form made
   * is the form's, so the card keeps only its name.
   */
  async function recordMadeEvent(eventId: string | null): Promise<void> {
    setDeciding(true);
    await settleProposedEvent({ accept, dismiss }, suggestion.id, eventId);
    setDeciding(false);
    ends.onDone(ACT_COPY.done_event, "events", { id: eventId });
  }

  /**
   * A task made in the full task form, whose Create task is the confirm:
   * the form's own fields are the edits. A refusal is thrown back for the
   * form to show; who and when are the form's, so the card keeps its name.
   */
  async function acceptFromForm(
    task: TaskSuggestionEdits | undefined,
  ): Promise<void> {
    setDeciding(true);
    try {
      await accept.mutateAsync({ id: suggestion.id, task });
    } finally {
      setDeciding(false);
    }
    ends.onDone(ACT_COPY.done_task, "tasks", {});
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

/** Who an event card invites, as its Invited row draws it (R11Card, #6626). */
export interface AskEventInvitees {
  /** The roles and tiers it names, in the chapter's names. */
  roles: { id: string; name: string }[];
  /** Everyone it brings in, by user id, in the members' order. */
  people: string[];
  /** Everyone invited must come. */
  allRequired: boolean;
}

/**
 * The roles an event card names and the people each brings in (#6626,
 * #6359), by the event page's own rule (`eventInvitees`), so the card's
 * count and the made event's Who's coming never disagree: Everyone leaves
 * out whom the chapter's Events switches do (#8816), read from `rolesData`
 * (`GET /v1/roles`), and names nobody until that has loaded. Null for a card with no invite
 * list (one made before #5853) or one on the calendar only, which the card
 * says in words instead ({@link askEventInvitedLine}).
 */
export function askEventInvitees(
  event: NonNullable<AiSuggestion["new_event"]>,
  members: readonly EventInviteCandidate[],
  roleName: (roleId: string) => string | null,
  rolesData: unknown,
): AskEventInvitees | null {
  const attendance = event.attendance;
  if (!attendance || attendance.calendarOnly) return null;
  const invited = (status: string) => status !== "not_invited";
  const roles = Object.entries(attendance.roles)
    .filter(([, status]) => invited(status))
    .flatMap(([id]) => {
      const name = roleName(id);
      return name ? [{ id, name }] : [];
    });
  const statuses = [
    ...(invited(attendance.everyone) ? [attendance.everyone] : []),
    ...Object.values(attendance.roles).filter(invited),
    ...Object.values(attendance.people ?? {}).filter(invited),
  ];
  const off = chapterEventsOff(rolesData);
  const asked = off
    ? {
        ...attendanceToWire(withAttendanceOff(attendance, off)),
        base_role_ids: chapterBaseRoleIds(parseChapterRoles(rolesData)),
      }
    : null;
  return {
    roles,
    people: asked
      ? eventInvitees(asked, members).map((member) => member.user_id)
      : [],
    allRequired:
      statuses.length > 0 && statuses.every((status) => status === "required"),
  };
}

/**
 * Who an event card invites, in words: the card's own line, or for a card
 * made before invite lists (#5853), everyone, required or not.
 */
export function askEventInvitedLine(
  event: NonNullable<AiSuggestion["new_event"]>,
): string {
  return (
    event.attendance_line ??
    (event.is_mandatory
      ? ACT_COPY.everyone_required
      : ACT_COPY.everyone_optional)
  );
}

/**
 * A task card's due, with its time when it has one: "Friday, 9:00 PM".
 */
export function askTaskDueLine(task: {
  due_date?: string | null;
  due_at?: string | null;
}): string {
  const day = meetingDueLabel(task.due_date ?? null);
  if (!day || !task.due_at) return day;
  const at = new Date(task.due_at);
  if (Number.isNaN(at.getTime())) return day;
  return `${day}, ${at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

/**
 * What an officer changed on a waiting card, kept past the card itself
 * (#7367): the conversation outlives its page, so a card drawn again (a
 * source followed and come back from) must not put back a member who was
 * taken off, or Confirm would give them the points. Kept by the suggestion's
 * id for the life of the app, as the legacy cards' stores did.
 */
const KEPT_CARD_STATE = new Map<string, unknown>();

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
  const dated = !!event.start_date;
  return (
    actWhenParts(event.start_time, event.end_time, undefined, {
      timing: dated ? "all_day" : "timed",
      start_date: event.start_date,
      end_date: event.end_date,
    })?.date ?? ""
  );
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
  return actWhenLine(value, "");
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
