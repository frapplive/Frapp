"use client";

import { cardFacts } from "@repo/chat-core/card-lines";
import type { SymbolName } from "@repo/theme/symbols";
import {
  ACT_COPY,
  actAttendanceLine,
  actEventPointsLine,
  actPointsFromLine,
  actPointsHeadline,
  actPointsTotalLine,
  actRepeatParts,
  actTaskFactLines,
  DEFAULT_POINT_WORDS,
  TASK_NO_DUE_DATE_LABEL,
  taskWhoOf,
  type ActTaskFactKind,
  type PointWords,
} from "@repo/validation";
import { eventUntil } from "./calendar-view";
import { eventOwnTicket, type EventOwnTicket } from "./event-ticket";
import { taskDueLine } from "./task-card";
import { followerName, whoLabel, type WhoDirectory } from "./task-who-picker";
import type { AiSuggestion } from "./use-ai-suggestions";
import {
  askEditedEventDay,
  askEventChangeLines,
  askEventInvitedLine,
  askEventPeople,
  type AskEventChangeLine,
} from "./use-ask-proposal-card";
import { useEventTypes } from "./use-event-types";
import { useMembers } from "./use-members";
import { useNowDate } from "./use-now";
import { usePointWords } from "./use-point-words";
import { useRoles } from "./use-roles";
import { useWhoDirectory } from "./use-who-directory";

/**
 * What a card in Frapp Intelligence looks like (#9151): the thing itself, as
 * it is drawn everywhere else. A suggested task is a task card and a
 * suggested event is a ticket, with what else there is to say of each under
 * it, while it waits and once it is made. Points, an agenda and a change to
 * an event are task cards too: each is something asked for. Web and the phone
 * draw this with `@repo/ui`'s `TaskCard` and `Ticket`.
 */

/** One more thing to say of it, under its line. */
export interface AskCardDetail {
  symbol: SymbolName;
  words?: string;
  /** What goes, struck, and what comes. */
  was?: string | null;
  now?: string | null;
  /** Words with a line of their own. */
  long?: boolean;
}

export type AskCardFace =
  | {
      shape: "task";
      /** Whose face is on its end, where it is one person's. */
      userId?: string;
      /** What stands on its end otherwise. */
      symbol: SymbolName;
      title: string;
      line?: string;
      details: AskCardDetail[];
    }
  | { shape: "event"; ticket: EventOwnTicket; details: AskCardDetail[] };

const TASK_FACT_SYMBOLS: Record<ActTaskFactKind, SymbolName> = {
  repeat: "repeat",
  points: "points",
  proof: "camera",
  steps: "task",
  from: "people",
};

const long = (words: string | null | undefined): AskCardDetail[] =>
  words ? [{ symbol: "description", words, long: true }] : [];

export function askTaskFace(
  task: NonNullable<AiSuggestion["task"]>,
  directory: WhoDirectory,
  words: PointWords = DEFAULT_POINT_WORDS,
  now: Date = new Date(),
): AskCardFace {
  const who = taskWhoOf(task);
  const label = whoLabel(who, directory);
  const alone = who?.kind === "person";
  const facts = actTaskFactLines(
    task,
    followerName(task.followed_by ?? null, directory),
    words,
  );
  return {
    shape: "task",
    userId: alone ? who.userId : undefined,
    symbol: who && !alone ? "people" : "person",
    title: task.title,
    line:
      taskDueLine(task.due_at ?? task.due_date, "TODO", now)?.text ??
      TASK_NO_DUE_DATE_LABEL,
    details: [
      ...(label
        ? [{ symbol: alone ? "person" : "people", words: label } as const]
        : []),
      ...facts.map(({ kind, text }) => ({
        symbol:
          kind === "proof" && task.proof_kind === "link"
            ? ("link" as const)
            : TASK_FACT_SYMBOLS[kind],
        words: text,
      })),
      ...long(task.description),
    ],
  };
}

export function askEventFace(
  event: NonNullable<AiSuggestion["new_event"]>,
  {
    type,
    people,
    words = DEFAULT_POINT_WORDS,
    now,
  }: {
    type: { name: string; color_key?: string | null } | null;
    /** Everyone it invites, once that is known. */
    people: readonly string[] | null;
    words?: PointWords;
    now: Date;
  },
): AskCardFace {
  const repeat = actRepeatParts(event.recurrence_rule, event.start_time);
  const points = event.point_value;
  // Copied from an earlier event, both say where from in the same words.
  const from = [
    ...new Set(
      [event.attendance_from, event.points_from].map(actPointsFromLine),
    ),
  ].filter(Boolean);
  return {
    shape: "event",
    ticket: eventOwnTicket(
      event,
      {
        color: type?.color_key,
        before: event.end_guessed
          ? ACT_COPY.about_an_hour
          : eventUntil(event, false, now),
      },
      now,
    ),
    details: [
      ...(type ? [{ symbol: "tag", words: type.name } as const] : []),
      {
        symbol: "people",
        words: askEventInvitedLine(event, people),
      },
      ...(points !== null && !event.calendar_only
        ? [
            {
              symbol: "points",
              words: actEventPointsLine(points, !!event.recurrence_rule, words),
            } as const,
          ]
        : []),
      ...(repeat
        ? [
            {
              symbol: "repeat",
              words: cardFacts(repeat.line, repeat.count),
            } as const,
          ]
        : []),
      ...from.map((line) => ({ symbol: "copy", words: line }) as const),
      ...long(event.description),
    ],
  };
}

export function askPointsFace(
  points: NonNullable<AiSuggestion["points"]>,
  words: PointWords = DEFAULT_POINT_WORDS,
): AskCardFace {
  const { amount, target_user_ids: targets, reason } = points;
  const came = actAttendanceLine(points.event_name, points.event_start_time);
  return {
    shape: "task",
    userId: targets.length === 1 ? targets[0] : undefined,
    symbol: "points",
    title: actPointsHeadline(amount, targets.length, words),
    line: actPointsTotalLine(amount, targets.length, words) || undefined,
    details: [
      ...(came ? [{ symbol: "event", words: came } as const] : []),
      ...long(reason),
    ],
  };
}

export function askAgendaFace(
  agenda: NonNullable<AiSuggestion["agenda_items"]>,
): AskCardFace {
  const event =
    agenda.events.find(({ id }) => id === agenda.event_id) ?? agenda.events[0];
  return {
    shape: "task",
    symbol: "addToAgenda",
    title: event?.name ?? ACT_COPY.card_agenda_title,
    line: event && askEditedEventDay(event),
    details: agenda.items.map((words) => ({
      symbol: "plus",
      words,
      long: true,
    })),
  };
}

const CHANGE_SYMBOLS: Record<AskEventChangeLine["field"], SymbolName> = {
  name: "edit",
  description: "description",
  location: "place",
  notes: "document",
  start_time: "time",
  end_time: "time",
};

export function askEventChangeFace(
  change: NonNullable<AiSuggestion["event_change"]>,
): AskCardFace {
  return {
    shape: "task",
    symbol: "edit",
    title: change.event.name,
    line: askEditedEventDay(change.event),
    details: askEventChangeLines(change).flatMap(
      ({ field, label, before, after, kept }): AskCardDetail[] => {
        const symbol = CHANGE_SYMBOLS[field];
        return [
          ...(kept ? [{ symbol, words: kept, long: true }] : []),
          // Notes are only added to under those that stay: a sign of its own.
          {
            symbol: kept ? "plus" : symbol,
            words: label,
            was: before,
            now: after,
            long: true,
          },
        ];
      },
    ),
  };
}

const NO_MEMBERS: never[] = [];

/** A card's face, with the names, types and people it needs read. */
export function useAskCardFace(suggestion: AiSuggestion): AskCardFace | null {
  const words = usePointWords();
  const now = useNowDate();
  const { task, points, new_event: event } = suggestion;
  const listed = !!event?.attendance && !event.attendance.calendarOnly;
  const directory = useWhoDirectory({
    groups: true,
    enabled: !!task,
  }).directory;
  const types = useEventTypes({ enabled: !!event }).data;
  const members = useMembers({ enabled: listed }).data ?? NO_MEMBERS;
  const roles = useRoles({ enabled: listed }).data;

  if (task) return askTaskFace(task, directory, words, now);
  if (points) return askPointsFace(points, words);
  if (event) {
    return askEventFace(event, {
      type: types?.find(({ id }) => id === event.event_type_id) ?? null,
      people: askEventPeople(
        event,
        members.flatMap((member) =>
          member.user_id ? [{ ...member, user_id: member.user_id }] : [],
        ),
        roles,
      ),
      words,
      now,
    });
  }
  if (suggestion.agenda_items) return askAgendaFace(suggestion.agenda_items);
  if (suggestion.event_change)
    return askEventChangeFace(suggestion.event_change);
  return null;
}
