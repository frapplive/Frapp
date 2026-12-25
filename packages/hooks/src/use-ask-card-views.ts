"use client";

import { useMemo, useState } from "react";
import { eventFormDraftOfProposal } from "@repo/chat-core/event-form";
import {
  ACT_COPY,
  actActionLabel,
  actInvitedCountLine,
  actMissingLine,
  actPointsAction,
  actPointsCopy,
  actPointsHeadline,
  actPointsTotalLine,
  actRepeatParts,
  actWhenParts,
  can,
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
  askEventInvitedLine,
  askEventInvitees,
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
import { useEventTypes } from "./use-event-types";
import {
  useChapterRoster,
  useMemberDisplayNames,
  useMembers,
} from "./use-members";
import { usePointWords } from "./use-point-words";
import { useRoles } from "./use-roles";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { useWhoDirectory } from "./use-who-directory";

/**
 * What an Ask card shows and holds, for web's and the phone's
 * `frapp/ask/ask-card.tsx`, which only draw it. What a Confirm sends is
 * `use-ask-proposal-card.ts`'s. The task card is each app's own: web edits
 * it in place and the phone opens New task.
 */

/** A card under an answer with nothing to say beside it. */
const NO_NOTES: ActResponse["notes"] = [];
/** Before the members are read. */
const NO_MEMBERS: never[] = [];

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

/**
 * A card that ended, folded to one line (R11Card): what was done, the
 * thing's name, and where to open it. One that stopped waiting still says
 * what it was about.
 */
export function useAskCardFold(
  { headline, resolution }: AskCardEnd,
  routes: AskCardRoutes,
): {
  kind: AskProposalResolution["kind"];
  line: string;
  name: string | null;
  link: { href: string; label: string } | null;
} {
  const permissions = useMyPermissions().data?.permissions;
  return {
    kind: resolution.kind,
    line: askCardResolutionLine(resolution),
    name: resolution.shown ? askCardHeadline(resolution.shown) : headline,
    link: askCardResultLink(
      resolution,
      !!permissions && can("points:view_all", permissions),
      routes,
    ),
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
    points,
    title:
      shown < 0 ? copy.card_points_title_take : copy.card_points_title_give,
    headline: actPointsHeadline(shown, targets.length, words),
    total: actPointsTotalLine(shown, targets.length, words),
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

/** Make an event (`suggestion.new_event`). */
export function useAskEventCard({ suggestion, card }: CardInput) {
  const words = usePointWords();
  const event = suggestion.new_event!;
  const types = useEventTypes().data ?? [];
  const type = types.find((one) => one.id === event.event_type_id) ?? null;
  const listed = !!event.attendance;
  const members = useMembers({ enabled: listed }).data ?? NO_MEMBERS;
  const roles = useRoles({ enabled: listed });
  // The roles' names, from the same reads New task's Who picker makes.
  const sets = useWhoDirectory({ enabled: listed }).directory.sets;
  const invitees = askEventInvitees(
    event,
    members.flatMap((member) =>
      member.user_id ? [{ ...member, user_id: member.user_id }] : [],
    ),
    (roleId) => sets.get(roleId)?.name ?? null,
    roles.data,
  );
  // Points typed into the card's empty field (#5148), carried into Edit.
  const [points, setPoints] = useAskCardKept(suggestion.id, "eventPoints", "");
  const [problem, setProblem] = useState<string | null>(null);
  const when = actWhenParts(event.start_time, event.end_time, undefined, event);
  const noTime = event.timing === "time_tbd";
  return {
    event,
    kind: type?.name ?? ACT_COPY.card_event_title,
    colour: type?.color_key ?? null,
    when: when ? (noTime ? when.date : `${when.date} · ${when.times}`) : null,
    noTime,
    /** Why it can't be made yet, on its greyed action. */
    unmet: noTime ? ACT_COPY.time_first : null,
    repeat: actRepeatParts(event.recurrence_rule, event.start_time),
    /** Who is invited by name; `null` says `invitedLine` instead. */
    invitees,
    invitedLine: invitees
      ? invitees.people.length > 0
        ? actInvitedCountLine(invitees.people.length, invitees.allRequired)
        : event.attendance_line
      : askEventInvitedLine(event),
    /** The card's points field, where the request named none. */
    points: {
      needed: event.point_value === null,
      value: points,
      problem,
      type: (next: string) => {
        setPoints(next);
        setProblem(null);
      },
    },
    /** What the event form opens on, with the points typed so far. */
    formSeed: () => ({
      key: `ask:${suggestion.id}`,
      draft: eventFormDraftOfProposal(event, points),
    }),
    confirm: async () => {
      if (noTime) return;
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
    items: agenda.items,
    itemsLabel:
      agenda.items.length === 1 ? ACT_COPY.field_item : ACT_COPY.field_items,
    picked: picked
      ? { id: picked.id, line: `${picked.name} · ${askEditedEventDay(picked)}` }
      : null,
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
    change,
    eventLine: `${change.event.name} · ${askEditedEventDay(change.event)}`,
    /** This event or every one, on an event that repeats. */
    scope,
    setScope,
    confirm: () =>
      card.confirm(change.repeats ? { eventChangeScope: scope } : {}),
  };
}
