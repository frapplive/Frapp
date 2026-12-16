import { codeOf } from "@repo/api-sdk";
import type { TaskFormSeed } from "@repo/chat-core/task-form";
import {
  lastYearBareDay,
  lastYearEventDay,
} from "@repo/formatting";
import {
  LAST_YEAR_COPY,
  aiSuggestionRefusalLine,
  lastYearEventLine,
  lastYearTaskLine,
  taskWhoOf,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import {
  isWaitingTask,
  useAiSuggestions,
  useDismissAiSuggestion,
  type AiSuggestion,
} from "./use-ai-suggestions";

/**
 * "This time last year" in the new look (#7811; Paul's pick on card 380,
 * 2026-12-16: "last-year in Calendar Tasks"): the suggestions drawn from
 * last year's record, an event the chapter held around now
 * (`kind: "event"`) or a task it had done by now (`last_year_on`), listed
 * under Calendar › Tasks' Suggested on both apps. Each is decided where it
 * is listed: Add to calendar (an event) or Create task (a task) opens the
 * form filled in from it, Already planned and Not this year dismiss it.
 * The words are `LAST_YEAR_COPY`'s (`spec/behavior/ai.md` § This time last
 * year).
 */
export interface LastYearRow {
  key: string;
  suggestionId: string;
  kind: "event" | "task";
  title: string;
  /** "Held on April 13, 2026. I don’t see it on this year’s calendar." */
  meta: string;
  /** A task's: New task's form on it (`lastYearTaskSeed`). */
  seed: LastYearTaskSeed | null;
}

/** New task's form on last year's task, and the suggestion it accepts. */
export type LastYearTaskSeed = TaskFormSeed & { suggestionId: string };

type WaitingEvent = AiSuggestion & {
  event: NonNullable<AiSuggestion["event"]>;
};

function isWaitingEvent(item: AiSuggestion): item is WaitingEvent {
  return item.kind === "event" && item.event != null;
}

/** A task drawn from last year's board, not from a meeting's minutes. */
export function isLastYearTask(item: AiSuggestion): boolean {
  return isWaitingTask(item) && !!item.task.last_year_on;
}

/** Whether a listed suggestion is one of last year's, still waiting. */
export function isLastYearSuggestion(item: AiSuggestion): boolean {
  return isWaitingEvent(item) || isLastYearTask(item);
}

/** Last year's waiting suggestions as rows: the events, then the tasks. */
export function lastYearRows(
  suggestions: readonly AiSuggestion[],
): LastYearRow[] {
  const events = suggestions.filter(isWaitingEvent).map(
    (item): LastYearRow => ({
      key: `last-year:${item.id}`,
      suggestionId: item.id,
      kind: "event",
      title: item.event.name,
      meta: lastYearEventLine(lastYearEventDay(item.event), item.event.times),
      seed: null,
    }),
  );
  const tasks = suggestions.filter(isLastYearTask).map((item): LastYearRow => {
    const task = item.task!;
    return {
      key: `last-year:${item.id}`,
      suggestionId: item.id,
      kind: "task",
      title: task.title,
      meta: lastYearTaskLine(lastYearBareDay(task.last_year_on)),
      seed: lastYearTaskSeed(item),
    };
  });
  return [...events, ...tasks];
}

/**
 * New task's form on a task from last year, as Change before creating
 * opens one from the minutes: who and when as last year's task had them.
 */
export function lastYearTaskSeed(item: AiSuggestion): LastYearTaskSeed | null {
  if (!isWaitingTask(item)) return null;
  const who = taskWhoOf(item.task);
  return {
    suggestionId: item.id,
    title: item.task.title,
    description: item.task.description ?? null,
    assigneeIds: who?.kind === "person" ? [who.userId] : [],
    audience: null,
    due: item.task.due_date ?? null,
  };
}

/**
 * One of last year's suggestions by its id, from the officer's waiting
 * list, for the form a row opens (`?lastYear=<id>`): `gone` once it is no
 * longer waiting (decided elsewhere, or never this officer's).
 */
export function useLastYearSuggestion(
  suggestionId: string | null,
):
  | { status: "loading" }
  | { status: "gone" }
  | { status: "ready"; item: AiSuggestion } {
  const list = useAiSuggestions({ enabled: !!suggestionId });
  if (!suggestionId) return { status: "gone" };
  const items = list.data?.items;
  if (!items) return list.isError ? { status: "gone" } : { status: "loading" };
  const item = items.find(
    (entry) => entry.id === suggestionId && isLastYearSuggestion(entry),
  );
  return item ? { status: "ready", item } : { status: "gone" };
}

/** What an answer to a row came to, for the toast. */
export type LastYearOutcome = { ok: boolean; line: string };

/**
 * Already planned and Not this year: each dismisses the suggestion, the
 * first saying the chapter is on it (`already_doing`), so the weekly check
 * learns from it. A refusal that means someone already decided it says so.
 */
export function useLastYearDecide(): {
  pending: string | null;
  alreadyPlanned: (suggestionId: string) => Promise<LastYearOutcome>;
  notThisYear: (suggestionId: string) => Promise<LastYearOutcome>;
} {
  const dismiss = useDismissAiSuggestion();
  const pending = dismiss.isPending
    ? (typeof dismiss.variables === "string"
        ? dismiss.variables
        : (dismiss.variables?.id ?? null))
    : null;
  const decide = async (
    id: string,
    reason: "already_doing" | undefined,
  ): Promise<LastYearOutcome> => {
    try {
      await dismiss.mutateAsync({ id, reason });
      return {
        ok: true,
        line: reason ? LAST_YEAR_COPY.noted : LAST_YEAR_COPY.dismissed,
      };
    } catch (error) {
      const refused = aiSuggestionRefusalLine(codeOf(error));
      return {
        ok: false,
        line: refused ?? errorCopy(error, LAST_YEAR_COPY.decideFailed),
      };
    }
  };
  return {
    pending,
    alreadyPlanned: (id) => decide(id, "already_doing"),
    notThisYear: (id) => decide(id, undefined),
  };
}
