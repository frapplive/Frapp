"use client";

import { useMemo, useState } from "react";
import { eventFormDraftOfProposal } from "@repo/chat-core/event-form";
import type { TaskFormSeed } from "@repo/chat-core/task-form";
import {
  ACT_COPY,
  actActionLabel,
  actEventPointsInput,
  actMissingLine,
  actPointsAction,
  actPointsCopy,
  can,
  firstNameOf,
  TASK_AUDIENCE_SOMEONE,
  taskWhoOf,
  type AskAnswer,
} from "@repo/validation";
import type { ActResponse } from "./use-act";
import type { AiSuggestion } from "./use-ai-suggestions";
import type { AskCardEnd, AskProposalResolution } from "./use-ask";
import { useAskCards } from "./use-ask-cards";
import {
  askCardHeadline,
  askCardNoteLines,
  askCardResolutionLine,
  askCardResultLink,
  askEditedEventDay,
  askCardShownAfter,
  askEventPointsEdit,
  askPointsCardEdits,
  askPointsShownAmount,
  useAskCardKept,
  useAskEventPick,
  useAskProposalCard,
  type AskCardEnds,
  type AskCardFailure,
  type AskCardFieldProblem,
  type AskCardRoutes,
} from "./use-ask-proposal-card";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import { usePointWords } from "./use-point-words";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * What an Ask card holds and does, for web's and the phone's
 * `frapp/ask/ask-card.tsx`, which only draw it. What it looks like is
 * `ask-card-face.ts`'s, and what a Confirm sends is
 * `use-ask-proposal-card.ts`'s.
 */

/** A card under an answer with nothing to say beside it. */
const NO_NOTES: ActResponse["notes"] = [];

/** A card still waiting, and what each way it can end records. */
export interface AskWaitingCard {
  suggestion: AiSuggestion;
  notes: ActResponse["notes"];
  ends: AskCardEnds;
}

/** What each end of a card records, as the one resolution it comes to. */
function endsWith(
  record: (resolution: AskProposalResolution) => void,
): AskCardEnds {
  return {
    onDone: (line, page, made) => record({ kind: "done", line, page, ...made }),
    onCancelled: (shown) => record({ kind: "cancelled", shown }),
    onGone: (shown) => record({ kind: "gone", shown }),
  };
}

/** What a turn's own proposal is drawn as. */
export type AskTurnCard =
  | { kind: "fold"; end: AskCardEnd }
  | { kind: "card"; card: AskWaitingCard }
  | {
      kind: "pickEvent";
      events: NonNullable<ActResponse["event_choice"]>["events"];
      busy: boolean;
      pick: (eventId: string) => void;
    }
  | { kind: "noAction"; labels: string[] }
  | { kind: "missing"; line: string };

/**
 * A turn's own card: the proposal the member's words came back as, the
 * choice of event a points request waits on, or what was left unsaid.
 */
export function useAskTurnCard({
  proposal,
  resolution,
  onProposal,
  onResolved,
}: {
  proposal: ActResponse;
  /** Set once the card was confirmed or dismissed. */
  resolution: AskProposalResolution | null;
  /** The event pick answered with a new proposal for this turn. */
  onProposal: (proposal: ActResponse) => void;
  onResolved: (resolution: AskProposalResolution) => void;
}): {
  view: AskTurnCard;
  /** Why the event pick was refused, for the app's toast, and its retry. */
  pickFailure: ReturnType<typeof useAskEventPick>["failure"];
  retryPick: () => void;
} {
  const words = usePointWords();
  const eventPick = useAskEventPick(proposal, onProposal);
  const { suggestion, event_choice: choice } = proposal;
  const view = (): AskTurnCard => {
    if (resolution) {
      const headline = suggestion ? askCardHeadline(suggestion) : null;
      return { kind: "fold", end: { headline, resolution } };
    }
    if (proposal.status === "proposed" && suggestion) {
      return {
        kind: "card",
        card: { suggestion, notes: proposal.notes, ends: endsWith(onResolved) },
      };
    }
    if (proposal.status === "needs_event" && choice) {
      return {
        kind: "pickEvent",
        events: choice.events,
        busy: eventPick.busy,
        pick: (eventId) => void eventPick.pick(eventId),
      };
    }
    if (proposal.status === "no_action") {
      const labels = proposal.available_actions.flatMap((action) => {
        const label = actActionLabel(action, words);
        return label ? [label] : [];
      });
      return { kind: "noAction", labels };
    }
    // `unclear`. A card is never `unavailable` or `refused`: those end a
    // turn as an answer.
    return { kind: "missing", line: actMissingLine(proposal.missing, words) };
  };
  return {
    view: view(),
    pickFailure: eventPick.failure,
    retryPick: eventPick.retry,
  };
}

/** One card under an answer, as it is drawn. */
export type AskAnswerCard = { id: string } & (
  | { kind: "fold"; end: AskCardEnd }
  | { kind: "card"; card: AskWaitingCard }
  /** The read failed: the card may well still be waiting. */
  | { kind: "unread" }
  /** Not read yet: it holds a card's height, so the thread doesn't jump. */
  | { kind: "reading" }
);

/**
 * The cards an answer came with (`answer.proposals`, #4904), in order: each
 * waits for its own named action. One the server no longer holds says so in
 * its place, and one not read yet is never called gone.
 */
export function useAskAnswerCards({
  ids,
  notes,
  ended,
  onEnded,
}: {
  ids: readonly string[];
  /** What each card says beside it, by its id (#6645). */
  notes?: AskAnswer["proposal_notes"];
  /** How each card that is no longer waiting ended, by its id. */
  ended: Readonly<Record<string, AskCardEnd>>;
  onEnded: (suggestionId: string, end: AskCardEnd) => void;
}): { cards: AskAnswerCard[]; retry: () => void } {
  const waiting = useMemo(() => ids.filter((id) => !ended[id]), [ids, ended]);
  const read = useAskCards(waiting);
  const cards = ids.map((id): AskAnswerCard => {
    const end = ended[id];
    if (end) return { id, kind: "fold", end };
    const suggestion = read.byId.get(id);
    if (suggestion) {
      const headline = askCardHeadline(suggestion);
      const ends = endsWith((resolution) =>
        onEnded(id, { resolution, headline }),
      );
      return {
        id,
        kind: "card",
        card: { suggestion, notes: notes?.[id] ?? NO_NOTES, ends },
      };
    }
    // What the server said became of it (#7740), whatever the others are
    // doing.
    const why = read.ends.get(id);
    if (!why && !read.settled) {
      return { id, kind: read.failed ? "unread" : "reading" };
    }
    const resolution: AskProposalResolution = why
      ? { kind: "gone", why }
      : { kind: "gone" };
    return { id, kind: "fold", end: { headline: null, resolution } };
  });
  return { cards, retry: read.retry };
}

/** Who hears of what a card made, as it says under itself. */
function toldOf(
  shown: AiSuggestion,
  viewerId: string | null,
  nameOf: (userId: string) => string | null,
): string | null {
  const { task, new_event: event } = shown;
  if (event) {
    return event.calendar_only || event.attendance?.calendarOnly
      ? null
      : ACT_COPY.told_invited;
  }
  // One up for grabs is nobody's yet.
  if (!task || task.audience === TASK_AUDIENCE_SOMEONE) return null;
  const who = taskWhoOf(task);
  if (who?.kind !== "person") return who && ACT_COPY.told_them;
  const name = who.userId === viewerId ? null : firstNameOf(nameOf(who.userId));
  return name && ACT_COPY.told(name);
}

/** What a card that ended is drawn as. */
export type AskEndedCard = {
  link: { href: string; label: string } | null;
} & (
  | {
      /** Made: the card stays, with what was done said under it. */
      kind: "made";
      shown: AiSuggestion;
      line: string;
    }
  /** An event its form made, read as it is on the calendar. */
  | { kind: "event"; eventId: string; name: string | null; line: string }
  /** It came to nothing, or this device no longer has it: one line. */
  | {
      kind: "line";
      ended: AskProposalResolution["kind"];
      line: string;
      name: string | null;
    }
);

/**
 * A card that ended. One that was carried out keeps its card and says what
 * was done, and who heard; any other is one line: what became of it, and
 * what it was about.
 */
export function useAskEndedCard(
  { headline, resolution }: AskCardEnd,
  routes: AskCardRoutes,
): AskEndedCard {
  const permissions = useMyPermissions().data?.permissions;
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const link = askCardResultLink(
    resolution,
    !!permissions && can("points:view_all", permissions),
    routes,
  );
  const line = askCardResolutionLine(resolution);
  const { shown } = resolution;
  if (resolution.kind === "done") {
    if (shown) {
      const told = toldOf(shown, viewerId, nameFor);
      const said = told ? `${line} ${told}` : line;
      return { kind: "made", shown, line: said, link };
    }
    if (resolution.page === "events" && resolution.id) {
      const { id: eventId } = resolution;
      return { kind: "event", eventId, name: headline, line, link };
    }
  }
  return {
    kind: "line",
    ended: resolution.kind,
    line,
    name: shown ? askCardHeadline(shown) : headline,
    link,
  };
}

/** A waiting card's own state, shared by whichever kind of card it is. */
export function useAskWaitingCard({ suggestion, notes, ends }: AskWaitingCard) {
  const words = usePointWords();
  const card = useAskProposalCard(suggestion, ends, words);
  const { nameFor, typistLabelFor } = useMemberDisplayNames();
  // A member with no name set, or before the roster is read, reads as the
  // timeline names them; only one the read roster doesn't hold has left.
  const nameOf = (userId: string) =>
    nameFor(userId) ?? typistLabelFor(userId) ?? ACT_COPY.former_member;
  return {
    suggestion,
    card,
    /** The lines said beside the card. */
    notes: askCardNoteLines(notes, nameOf, words),
    nameOf,
  };
}

/** What every kind of card is handed. */
export type AskCardState = ReturnType<typeof useAskWaitingCard>;
type CardInput = Pick<AskCardState, "suggestion" | "card">;

/** What Try again repeats after a card's failure: the press that failed. */
export const askCardRetry = (
  failure: AskCardFailure | null,
  dismiss: () => void,
  confirm: () => void,
) => (failure?.of === "dismiss" ? dismiss : confirm);

/** Report this on a waiting card: who may, and whether they have. */
export function useAskCardReport() {
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const permissions = useMyPermissions().data?.permissions;
  return {
    offered: !!permissions && can("ai:use", permissions),
    open,
    setOpen,
    reported,
    onReported: () => setReported(true),
  };
}

/** Give or take points (`suggestion.points`). */
export function useAskPointsCard({ suggestion, card }: CardInput) {
  const words = usePointWords();
  const points = suggestion.points!;
  const me = useViewerUserId();
  const roster = useChapterRoster().data;
  // Kept past the card, so a member taken off stays off.
  const [targets, setTargets] = useAskCardKept<string[]>(
    suggestion.id,
    "targets",
    points.target_user_ids,
  );
  const [editing, setEditing] = useAskCardKept(suggestion.id, "editing", false);
  const [amount, setAmount] = useAskCardKept(
    suggestion.id,
    "amount",
    String(points.amount),
  );
  const [reason, setReason] = useAskCardKept(
    suggestion.id,
    "reason",
    points.reason,
  );
  const [problem, setProblem] = useState<AskCardFieldProblem>(null);
  const [flagged, setFlagged] = useState(false);
  const shown = askPointsShownAmount(points, editing, amount);
  const copy = actPointsCopy(words);
  const problemOf = (field: "amount" | "reason") =>
    problem?.field === field ? problem.error : null;
  return {
    /** The card as it stands, with what was typed on it. */
    shown: askCardShownAfter(
      suggestion,
      { points: { amount: shown, ...(editing ? { reason } : {}) } },
      targets,
    ),
    action: actPointsAction(shown, words),
    targets,
    addable: (roster ?? [])
      .map((row) => row.user_id)
      .filter((id): id is string => !!id && id !== me && !targets.includes(id)),
    remove: (userId: string) =>
      setTargets((list) => list.filter((other) => other !== userId)),
    add: (userId: string) => {
      setTargets((list) => [...list, userId]);
      setFlagged(false);
    },
    /** Confirm was pressed with nobody on the card. */
    flagged,
    editing,
    edit: () => setEditing(true),
    amount: {
      label: copy.field_amount,
      hint: copy.amount_hint,
      value: amount,
      problem: problemOf("amount"),
      type: (next: string) => {
        setAmount(next);
        setProblem(null);
      },
    },
    reason: {
      value: reason,
      problem: problemOf("reason"),
      type: (next: string) => {
        setReason(next);
        setProblem(null);
      },
    },
    confirm: async () => {
      const read = askPointsCardEdits(points, {
        targets,
        editing,
        amount,
        reason,
        words,
      });
      if (!read.ok) {
        if ("flag" in read) setFlagged(true);
        else setProblem({ field: read.field, error: read.error });
        return;
      }
      await card.confirm(read.edits ? { points: read.edits } : {}, targets);
    },
  };
}

/** Give someone a task (`suggestion.task`). */
export function useAskTaskCard({ suggestion, card }: CardInput) {
  const task = suggestion.task!;
  const who = taskWhoOf(task);
  const people =
    who?.kind === "person"
      ? [who.userId]
      : who?.target.kind === "people"
        ? who.target.userIds
        : [];
  const set =
    who && who.kind !== "person" && who.target.kind !== "people"
      ? who.target
      : null;
  return {
    shown: suggestion,
    /** Nobody said who it is for: the card asks, and waits. */
    needsWho: !who,
    unmet: who ? null : ACT_COPY.who_first,
    /** What Edit's form opens on: the card as it stands. */
    formSeed: (): TaskFormSeed => ({
      keptAs: `ask:${suggestion.id}`,
      title: task.title,
      description: task.description ?? null,
      assigneeIds: people,
      audience: set,
      upForGrabs: who?.kind === "someone",
      due: task.due_date ?? null,
      dueAt: task.due_at ?? null,
      recurrenceRule: task.recurrence_rule ?? null,
      pointReward: task.point_reward ?? null,
      proofKind: task.proof_kind ?? null,
      followedBy: task.followed_by ?? null,
    }),
    confirm: async () => {
      if (who) await card.confirm({});
    },
  };
}

/** What coming is worth, to press: the usual few, or a number typed. */
const POINT_CHOICES = ["0", "5", "10", "25"] as const;
const OTHER_POINTS = "other";

/** Points picked or typed over an event's card (#5148), which Edit opens with. */
export const useAskEventPoints = (suggestionId: string) =>
  useAskCardKept(suggestionId, "eventPoints", "");

/** Make an event (`suggestion.new_event`). */
export function useAskEventCard({ suggestion, card }: CardInput) {
  const words = usePointWords();
  const event = suggestion.new_event!;
  const [points, setPoints] = useAskEventPoints(suggestion.id);
  const [typing, setTyping] = useAskCardKept(
    suggestion.id,
    "eventPointsTyped",
    false,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const copy = actPointsCopy(words);
  const needsTime = event.timing === "time_tbd";
  const needsPoints = event.point_value === null;
  const typed = actEventPointsInput(points, words);
  const set = (next: string) => {
    setPoints(next);
    setProblem(null);
  };
  return {
    /** The card as it stands, with the points picked for it. */
    shown: askCardShownAfter(
      suggestion,
      needsPoints && typed.ok ? { newEventPoints: typed.value } : {},
    ),
    /** Nobody gave it an hour: the card asks, and waits. */
    needsTime,
    /** Why it can't be made yet, on its greyed action. */
    unmet: needsTime
      ? ACT_COPY.time_first
      : needsPoints && !points
        ? copy.points_first
        : null,
    /** What coming is worth, where nobody said: asked over the card. */
    points: needsPoints
      ? {
          asks: copy.ask_points,
          choices: [
            ...POINT_CHOICES.map((value) => ({
              value,
              label: value === "0" ? ACT_COPY.no_points : value,
            })),
            { value: OTHER_POINTS, label: ACT_COPY.other_points },
          ],
          picked: typing ? OTHER_POINTS : points || null,
          pick: (value: string) => {
            setTyping(value === OTHER_POINTS);
            set(value === OTHER_POINTS ? "" : value);
          },
          /** The number to type, once Other is pressed. */
          field: typing
            ? { label: copy.points_label, value: points, problem, type: set }
            : null,
        }
      : null,
    /** What the event form opens on, with the points given so far. */
    formSeed: () => ({
      key: `ask:${suggestion.id}`,
      draft: eventFormDraftOfProposal(event, points),
    }),
    confirm: async () => {
      if (needsTime) return;
      const read = askEventPointsEdit(event, points, words);
      if (!read.ok) {
        if ("error" in read) setProblem(read.error);
        return;
      }
      await card.confirm(
        read.edits !== undefined ? { newEventPoints: read.edits } : {},
      );
    },
  };
}

/** Items for an existing event's agenda, and which event (#7997). */
export function useAskAgendaCard({ suggestion, card }: CardInput) {
  const agenda = suggestion.agenda_items!;
  const [eventId, setEventId] = useAskCardKept(
    suggestion.id,
    "agendaEvent",
    agenda.event_id,
  );
  const picked =
    agenda.events.find((event) => event.id === eventId) ?? agenda.events[0];
  return {
    /** The card as it stands, on the event picked. */
    shown: {
      ...suggestion,
      agenda_items: { ...agenda, event_id: picked?.id ?? agenda.event_id },
    },
    pickedId: picked?.id ?? null,
    pick: setEventId,
    /** The events it could go on; none when there is only one. */
    choices:
      agenda.events.length > 1
        ? agenda.events.map((event) => ({
            value: event.id,
            label: event.name,
            detail: askEditedEventDay(event),
          }))
        : null,
    confirm: () =>
      card.confirm(
        picked && picked.id !== agenda.event_id
          ? { agendaEventId: picked.id }
          : {},
      ),
  };
}

/** A change to an existing event (#7997). */
export function useAskEventChangeCard({ suggestion, card }: CardInput) {
  const change = suggestion.event_change!;
  const [scope, setScope] = useAskCardKept<"instance" | "series">(
    suggestion.id,
    "changeScope",
    change.scope,
  );
  return {
    shown: suggestion,
    eventId: change.event.id,
    /** This event or every one, where it repeats and the change can. */
    scope: change.repeats ? scope : null,
    setScope,
    confirm: () =>
      card.confirm(change.repeats ? { eventChangeScope: scope } : {}),
  };
}
