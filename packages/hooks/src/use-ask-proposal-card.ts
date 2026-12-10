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
  sameTaskWho,
  taskWhoSuggestionFields,
  TASK_TITLE_MAX_LENGTH,
  type TaskProofKind,
  type TaskWho,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { useActEventAudience, type ActResponse } from "./use-act";
import {
  settleProposedEvent,
  useAcceptAiSuggestion,
  useDismissAiSuggestion,
  type AiSuggestion,
  type PointsSuggestionEdits,
  type TaskSuggestionEdits,
} from "./use-ai-suggestions";
import type { WhoDirectory } from "./task-who-picker";
import type { AskProposalResolution } from "./use-ask";

/**
 * An Ask card's logic, shared by every screen that draws one (#7367): the
 * legacy cards on web and the phone, and the new tree's `frapp/ask/ask-card`
 * on both. What a card says and how it is laid out stays with each screen;
 * which edits a Confirm sends, how a card that ended reads, and which errors
 * mean it stopped waiting are decided once, here. `spec/behavior/ai.md` §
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
export function askCardRefusal(error: unknown): string {
  return (
    actConfirmRefusalLine(codeOf(error) ?? null) ??
    errorCopy(error, ACT_COPY.failed)
  );
}

/** What the card was about, in a few words, once it is one line. */
export function askCardHeadline(suggestion: AiSuggestion): string | null {
  if (suggestion.task) return suggestion.task.title;
  if (suggestion.new_event) return suggestion.new_event.name;
  return suggestion.points?.reason ?? null;
}

/** What a card that ended says in its top line. */
export function askCardResolutionLine(
  resolution: AskProposalResolution,
): string {
  if (resolution.kind === "done") return resolution.line;
  return resolution.kind === "gone" ? ACT_COPY.gone : ACT_COPY.cancelled;
}

/** Where each kind of change can be opened, by the screen's own routes. */
export interface AskCardRoutes {
  /** The chapter's points ledger, for a role that reads it. */
  ledger: string;
  /** Directory's standings, which everyone can read. */
  standings: string;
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
      return canSeeLedger
        ? { href: routes.ledger, label: ACT_COPY.open_ledger }
        : { href: routes.standings, label: ACT_COPY.open_standings };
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
): string[] {
  return notes.flatMap((note) => {
    const line = actNoteLine({
      type: note.type,
      name: note.name ?? null,
      count: note.count ?? null,
      matched:
        note.type === "matched_name" && note.user_ids?.[0]
          ? nameOf(note.user_ids[0]) || null
          : null,
    });
    return line ? [line] : [];
  });
}

/** What a Confirm sends with the accept, beside the suggestion's id. */
export interface AskCardEdits {
  points?: PointsSuggestionEdits;
  task?: TaskSuggestionEdits;
  newEventPoints?: number;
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
  | { ok: false; flag: "members" | "who" | "due" };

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
  },
): AskCardRead<PointsSuggestionEdits> {
  if (input.targets.length === 0) return { ok: false, flag: "members" };
  const changes: PointsSuggestionEdits = {};
  if (input.editing) {
    const read = actPointsEdits(points, input.amount, input.reason);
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
      ? actEventPointsInput(input.taskPoints)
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
): AskCardRead<number> {
  if (event.point_value !== null) return { ok: true, edits: undefined };
  const read = actEventPointsInput(typed);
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

/**
 * One waiting card's decisions (#7367): Confirm with the edits its fields
 * hold, Dismiss, and recording an event its Edit made in the event form.
 * `problem` is the line the card shows under its details when a press was
 * refused; a card that stopped waiting ends as gone instead.
 */
export function useAskProposalCard(
  suggestion: AiSuggestion,
  ends: AskCardEnds,
) {
  const accept = useAcceptAiSuggestion();
  const dismiss = useDismissAiSuggestion();
  const [problem, setProblem] = useState<string | null>(null);
  // Held from the press to the card's end, past the mutation itself, so a
  // second press can't land while the card is ending.
  const [deciding, setDeciding] = useState(false);
  const busy = deciding || accept.isPending || dismiss.isPending;

  async function confirm(
    edits: AskCardEdits,
    targets?: readonly string[],
  ): Promise<void> {
    setProblem(null);
    setDeciding(true);
    try {
      const decision = await accept.mutateAsync({
        id: suggestion.id,
        ...edits,
      });
      const shown = askCardShownAfter(suggestion, edits, targets);
      const { points, task } = suggestion;
      if (points) {
        const outcome = decision.result?.outcome;
        ends.onDone(
          actPointsDoneLine(
            edits.points?.amount ?? points.amount,
            outcome?.adjusted ??
              targets?.length ??
              points.target_user_ids.length,
            outcome?.skipped ?? 0,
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
      else setProblem(askCardRefusal(error));
    } finally {
      setDeciding(false);
    }
  }

  async function dismissCard(): Promise<void> {
    setProblem(null);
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
        setProblem(askCardRefusal(error));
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
    /** Confirm is on its way: only the named action dims (P4). */
    accepting: accept.isPending,
    problem,
    setProblem,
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
  const [problem, setProblem] = useState<string | null>(null);
  async function pick(eventId: string): Promise<void> {
    const choice = proposal.event_choice;
    if (!choice || audience.isPending) return;
    setProblem(null);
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
      setProblem(errorCopy(error, ACT_COPY.failed));
    }
  }
  return { busy: audience.isPending, problem, pick };
}

/** Who an event card invites, as its Invited row draws it (R11Card, #6626). */
export interface AskEventInvitees {
  /** The roles and tiers it names, in the chapter's names. */
  roles: { id: string; name: string }[];
  /** Everyone it brings in, by user id, in the directory's order. */
  people: string[];
  /** Everyone invited must come. */
  allRequired: boolean;
}

/**
 * The roles an event card names and the people each brings in (#6626,
 * #6359), read against the chapter's directory. Null for a card with no
 * invite list (one made before #5853) or one on the calendar only, which
 * the card says in words instead.
 */
export function askEventInvitees(
  event: NonNullable<AiSuggestion["new_event"]>,
  directory: WhoDirectory,
): AskEventInvitees | null {
  const attendance = event.attendance;
  if (!attendance || attendance.calendarOnly) return null;
  const invited = (status: string) => status !== "not_invited";
  const roles = Object.entries(attendance.roles)
    .filter(([, status]) => invited(status))
    .flatMap(([id]) => {
      const set = directory.sets.get(id);
      return set ? [{ id, name: set.name }] : [];
    });
  const ids = new Set<string>();
  if (invited(attendance.everyone)) {
    for (const id of directory.activeIds) ids.add(id);
  }
  // A role set apart as not invited takes its members back out of
  // everyone, an invited role brings its members in, and one named
  // person's own answer beats both.
  const roleEntries = Object.entries(attendance.roles);
  for (const [roleId, status] of roleEntries) {
    if (invited(status)) continue;
    for (const id of directory.sets.get(roleId)?.memberIds ?? [])
      ids.delete(id);
  }
  for (const [roleId, status] of roleEntries) {
    if (!invited(status)) continue;
    for (const id of directory.sets.get(roleId)?.memberIds ?? []) ids.add(id);
  }
  for (const [userId, status] of Object.entries(attendance.people ?? {})) {
    if (invited(status)) ids.add(userId);
    else ids.delete(userId);
  }
  const statuses = [
    ...(invited(attendance.everyone) ? [attendance.everyone] : []),
    ...Object.values(attendance.roles).filter(invited),
    ...Object.values(attendance.people ?? {}).filter(invited),
  ];
  return {
    roles,
    people: directory.activeIds.filter((id) => ids.has(id)),
    allRequired:
      statuses.length > 0 && statuses.every((status) => status === "required"),
  };
}
