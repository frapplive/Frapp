"use client";

import { useMemo, useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { suggestTaskDue } from "@repo/formatting";
import {
  AI_SUGGESTION_COPY,
  SIMILAR_TASK_COPY,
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
  useAcceptAiSuggestion,
  useAiSuggestions,
  useDismissAiSuggestion,
  useSendAiSuggestionToNextAgenda,
  useUndoAiSuggestionNextAgenda,
  type AiSuggestionGuess,
  type TaskSuggestionEdits,
  type WaitingTaskSuggestion,
} from "./use-ai-suggestions";
import { useCurrentChapter } from "./use-chapters";
import { useMemberDisplayNames, useMembers } from "./use-members";
import type { TaskPickedWho } from "./task-who-finder";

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
 * with null for nobody yet, so the card and the draft's Tasks tab read and
 * word it one way.
 */
export type SuggestedTaskWho = Exclude<TaskPickedWho, { kind: "nobody" }> | null;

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
      who?.kind === "invited" ? "invited" : who?.kind === "set" ? who.set : null,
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
export function suggestedTaskGuessed(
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
  },
): TaskSuggestionEdits {
  return {
    title: body.title,
    description: body.description ?? null,
    ...(who.audience === "invited"
      ? {}
      : taskWhoSuggestionFields({
          kind: "each",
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
  | { ok: true; line: string; detail?: string }
  | { ok: false; line: string; detail: string };

/** Add to next meeting's agenda's outcome, with its Undo. */
export type SuggestedTaskAgendaOutcome =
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
  /** The open task it reads like, while the officer hasn't said (#5562). */
  twin: ExistingTask | null;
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
  toAgenda: () => Promise<SuggestedTaskAgendaOutcome>;
  /** Already a task: the suggestion is that task, and its item follows it. */
  sameAsTwin: () => Promise<SuggestedTaskOutcome>;
  /** Create anyway. */
  notTwin: () => void;
}

/**
 * The card for one meeting's waiting suggestions, or null with nothing
 * waiting (the server lists them only for someone who could create them,
 * so nobody else gets a card).
 */
export function useSuggestedTaskCard(
  meeting: { id: string; event_start_time: string } | null,
): SuggestedTaskCard | null {
  const list = useAiSuggestions({
    source: meeting ? { type: "meeting", id: meeting.id } : undefined,
    enabled: !!meeting,
  });
  const items = useMemo(
    () => (meeting ? (list.data?.items ?? []).filter(isWaitingTask) : []),
    [list.data, meeting],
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
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<Record<string, SuggestedTaskPick>>({});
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

  async function run<T>(work: () => Promise<T>): Promise<T> {
    setBusyId(item.id);
    try {
      return await work();
    } finally {
      setBusyId(null);
    }
  }

  return {
    at,
    count: items.length,
    item,
    title: item.task.title,
    context: suggestionContext(item.task.description, item.quote),
    who: values.who,
    whoLabel: suggestedTaskWhoLabel(values.who, nameOf),
    whoGuessed: values.whoGuessed,
    due: values.due,
    dueGuessed: values.dueGuessed,
    flagged: flagged.has(item.id) && !values.who,
    busy: busyId !== null,
    creating: creatingId === item.id,
    twin: similar.twinOf(item.id),
    canAgenda:
      eventsOn && item.source.type === "meeting" && !item.task.last_year_on,
    previous: at > 0 ? () => setIndex(at - 1) : null,
    next: at < items.length - 1 ? () => setIndex(at + 1) : null,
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
    dismiss: () =>
      run(async (): Promise<SuggestedTaskOutcome | null> => {
        try {
          await dismiss.mutateAsync({ id: item.id });
          return null;
        } catch (error) {
          return {
            ok: false,
            line: AI_SUGGESTION_COPY.dismissFailed,
            detail: suggestedTaskRefusal(error),
          };
        }
      }),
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
    sameAsTwin: () =>
      run(async (): Promise<SuggestedTaskOutcome> => {
        const twin = similar.twinOf(item.id);
        if (!twin)
          return {
            ok: false,
            line: SIMILAR_TASK_COPY.linkFailed,
            detail: AI_SUGGESTION_COPY.tryAgain,
          };
        try {
          await accept.mutateAsync({
            id: item.id,
            task: { existing_task_id: twin.id },
          });
          return {
            ok: true,
            line: SIMILAR_TASK_COPY.linked,
            detail: twin.title,
          };
        } catch (error) {
          return {
            ok: false,
            line: SIMILAR_TASK_COPY.linkFailed,
            detail: suggestedTaskRefusal(error),
          };
        }
      }),
    notTwin: () => similar.keep(item.id),
  };
}
