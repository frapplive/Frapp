"use client";

import {
  queryOptions,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { throwUnlessOk, type components } from "@repo/api-sdk";
import { isAiNotAvailable } from "./use-ai";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { invalidatePointReads } from "./use-points";
import { openTaskKeys } from "./use-open-tasks";
import { ACTION_ITEM_TASKS, taskKeys } from "./use-tasks";
import { eventsQueryKey } from "./use-events";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/**
 * AI suggestions (#4309, #4313, `spec/behavior/ai.md` § Suggestions): the
 * proposals an officer accepts, changes or dismisses, shared by web and
 * mobile. Suggested tasks from posted minutes are the first kind.
 *
 * The server lists only what the caller could accept now, so a member with
 * no permission, or a server with no AI (404 `ai.not_available`),
 * reads an empty list and a screen draws nothing.
 */

/** `data.target.screen` of the one push a batch of suggestions sends. */
export const AI_SUGGESTIONS_NOTIFICATION_SCREEN = "ai_suggestions";

export type AiSuggestion = components["schemas"]["AiSuggestionDto"];
type AiSuggestionSourceType = AiSuggestion["source"]["type"];
/** An officer's changes to a suggested task, sent with Accept. */
export type TaskSuggestionEdits =
  components["schemas"]["TaskSuggestionEditsDto"];
/** An officer's changes to a proposed points change, sent with Confirm. */
export type PointsSuggestionEdits =
  components["schemas"]["PointsSuggestionEditsDto"];
/**
 * What a card filled in where the suggestion said nothing (Frapp's guess at
 * who and when), sent with Accept so the change log can tell a kept guess
 * from an overridden one (2026-12-01). Never changes what is made.
 */
export type AiSuggestionGuess = components["schemas"]["AiSuggestionGuessDto"];
/** Why a suggestion is dismissed, when the member says. */
export type AiSuggestionDismissReason = NonNullable<
  components["schemas"]["DismissAiSuggestionDto"]["reason"]
>;
export type AiSuggestionDecision =
  components["schemas"]["AiSuggestionDecisionDto"];

/** A suggested task still waiting, with its task to show. */
export type WaitingTaskSuggestion = AiSuggestion & {
  task: NonNullable<AiSuggestion["task"]>;
};

/** Whether a listed suggestion is a task still waiting to be decided. */
export function isWaitingTask(
  item: AiSuggestion,
): item is WaitingTaskSuggestion {
  return item.kind === "task" && item.task !== null;
}

export interface AiSuggestionSourceRef {
  type: AiSuggestionSourceType;
  id: string;
}

export interface AiSuggestionList {
  items: AiSuggestion[];
  has_more: boolean;
}

const EMPTY: AiSuggestionList = { items: [], has_more: false };

export const aiSuggestionKeys = {
  /** Every suggestions list of a chapter: the whole one and each source's. */
  all: (chapterId: string | null | undefined) =>
    ["ai", "suggestions", chapterId] as const,
  list: (
    chapterId: string | null | undefined,
    source?: AiSuggestionSourceRef,
  ) =>
    [
      "ai",
      "suggestions",
      chapterId,
      source ? `${source.type}:${source.id}` : "all",
    ] as const,
};

function bodyOf<T>(data: T | undefined): T {
  if (data === undefined) throw new Error("The AI route returned no body.");
  return data;
}

/**
 * The read useAiSuggestions makes of the whole list, for a screen that loads
 * it ahead (#9459), and of one source's.
 */
export function aiSuggestionsQuery(
  client: FrappClient,
  chapterId: string | null,
  source?: AiSuggestionSourceRef,
) {
  return queryOptions({
    queryKey: aiSuggestionKeys.list(chapterId, source),
    queryFn: async ({ signal }): Promise<AiSuggestionList> => {
      const result = await client.GET("/v1/ai/suggestions", {
        signal,
        params: {
          query: source
            ? { source_type: source.type, source_id: source.id }
            : {},
        },
      });
      if (isAiNotAvailable(result.error)) return EMPTY;
      throwUnlessOk(result);
      return bodyOf(result.data);
    },
    staleTime: 30_000,
    // One source's goes with its page, as before.
    ...(source ? {} : { gcTime: KEPT_WHILE_OPEN }),
  });
}

/**
 * The waiting suggestions the caller could accept, newest first: all of
 * them (the Suggested list), or one source's (the list on posted minutes).
 */
export function useAiSuggestions(options?: {
  source?: AiSuggestionSourceRef;
  enabled?: boolean;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...aiSuggestionsQuery(client, chapterId, options?.source),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** Takes decided suggestions out of every cached list, before the refetch. */
function useDropFromLists() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return (ids: readonly string[], made: boolean) => {
    const gone = new Set(ids);
    queryClient.setQueriesData<AiSuggestionList>(
      { queryKey: aiSuggestionKeys.all(chapterId) },
      (list) =>
        list
          ? { ...list, items: list.items.filter((item) => !gone.has(item.id)) }
          : list,
    );
    void queryClient.invalidateQueries({
      queryKey: aiSuggestionKeys.all(chapterId),
    });
    if (made) {
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
      // A "someone" suggestion is posted to Up for grabs.
      void queryClient.invalidateQueries({ queryKey: openTaskKeys.all });
      // An accepted points change or event (#718) lands on those pages.
      void invalidatePointReads(queryClient);
      void queryClient.invalidateQueries({
        queryKey: eventsQueryKey(chapterId),
      });
    }
  };
}

/**
 * Accepts one suggestion, with the officer's changes when they made any. The
 * server checks their permission again and makes the task as them.
 */
export function useAcceptAiSuggestion() {
  const client = useFrappClient();
  const drop = useDropFromLists();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["ai-suggestions", "accept"],
    // A second accept answers 409 while the first is still being made.
    retry: false,
    mutationFn: async ({
      id,
      task,
      guessed,
      points,
      eventId,
      newEventId,
      newEventPoints,
      agendaEventId,
      eventChangeScope,
    }: {
      id: string;
      task?: TaskSuggestionEdits;
      /** What the card guessed, for the change log only. */
      guessed?: AiSuggestionGuess;
      points?: PointsSuggestionEdits;
      /**
       * For a suggested event (#3930): the event the officer just added
       * through the event form. The accept records it and makes nothing.
       */
      eventId?: string;
      /**
       * For an event Ask proposed (#5117): the event the member added from
       * the card's Edit, through the event form. The accept records it and
       * makes nothing.
       */
      newEventId?: string;
      /**
       * For an event Ask proposed with no points (#5148): the points typed
       * into the card's empty field.
       */
      newEventPoints?: number;
      /** For agenda items Ask proposed (#7997): the event picked on the card. */
      agendaEventId?: string;
      /** For a change to a repeating event (#7997): which meetings. */
      eventChangeScope?: "instance" | "series";
    }): Promise<AiSuggestionDecision> => {
      let body;
      if (agendaEventId) body = { agenda_items: { event_id: agendaEventId } };
      else if (eventChangeScope) {
        body = { event_change: { scope: eventChangeScope } };
      } else if (newEventId) body = { new_event: { event_id: newEventId } };
      else if (newEventPoints !== undefined) {
        body = { new_event: { point_value: newEventPoints } };
      } else if (eventId) body = { event: { event_id: eventId } };
      else {
        body = {
          ...(task ? { task } : {}),
          ...(points ? { points } : {}),
          ...(guessed && Object.keys(guessed).length > 0 ? { guessed } : {}),
        };
      }
      const result = await client.POST("/v1/ai/suggestions/{id}/accept", {
        params: { path: { id } },
        body,
      });
      throwUnlessOk(result);
      return bodyOf(result.data);
    },
    onSuccess: (_decision, { id }) => {
      drop([id], true);
      // A task made from an action item gives its minutes a checkbox.
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey.at(-1) === ACTION_ITEM_TASKS,
      });
    },
    // Refused: someone else decided it, it expired, or its minutes changed.
    onError: () =>
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
      }),
  });
}

/**
 * Settles an event Ask proposed once the member made it in the event form
 * from the card's Edit (#5117): records it on the proposal, or, if that
 * can't land (the proposal expired, the network dropped, or the form's answer
 * carried no id), takes the proposal down, so it is never drawn again with a
 * Confirm that would make the event a second time. The event is made either
 * way, so nothing here is the member's to fix and nothing is thrown. A
 * proposal that can't be taken down either was already decided, or expires
 * the next day.
 */
export async function settleProposedEvent(
  mutations: {
    accept: ReturnType<typeof useAcceptAiSuggestion>;
    dismiss: ReturnType<typeof useDismissAiSuggestion>;
  },
  suggestionId: string,
  eventId: string | null,
  /**
   * How the suggestion names the event: an Ask proposal's `new_event`, or a
   * suggested task made into an event (`existing_event_id`, #8159).
   */
  as: "new_event" | "task" = "new_event",
): Promise<void> {
  if (eventId) {
    try {
      await mutations.accept.mutateAsync(
        as === "task"
          ? { id: suggestionId, task: { existing_event_id: eventId } }
          : { id: suggestionId, newEventId: eventId },
      );
      return;
    } catch {
      // Taken down below.
    }
  }
  await mutations.dismiss.mutateAsync(suggestionId).catch(() => undefined);
}

export function useDismissAiSuggestion() {
  const client = useFrappClient();
  const drop = useDropFromLists();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["ai-suggestions", "dismiss"],
    mutationFn: async (
      target: string | { id: string; reason?: AiSuggestionDismissReason },
    ): Promise<AiSuggestionDecision> => {
      const { id, reason } =
        typeof target === "string" ? { id: target, reason: undefined } : target;
      const result = await client.POST("/v1/ai/suggestions/{id}/dismiss", {
        params: { path: { id } },
        body: reason ? { reason } : {},
      });
      throwUnlessOk(result);
      return bodyOf(result.data);
    },
    onSuccess: (_decision, target) =>
      drop([typeof target === "string" ? target : target.id], false),
    onError: () =>
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
      }),
  });
}

/**
 * How a suggestion stopped waiting while a form was open on it: `here` by
 * this member's own press, whose card says so, or `elsewhere`, by another
 * officer. `null` while it waits.
 */
export type SuggestionDecided = "here" | "elsewhere" | null;

/** {@link SuggestionDecided}, of the suggestion a form opened on. */
export function useSuggestionDecided(
  suggestionId: string | null,
  waits: boolean,
): SuggestionDecided {
  // A press still out counts: its answer empties the lists before it is done.
  const here = useMutationState({
    filters: {
      mutationKey: ["ai-suggestions"],
      predicate: ({ state: { status, variables } }) =>
        status !== "error" &&
        (typeof variables === "string"
          ? variables
          : (variables as { id: string } | undefined)?.id) === suggestionId,
    },
    select: () => true,
  });
  if (waits) return null;
  return here.length > 0 ? "here" : "elsewhere";
}

/**
 * Add to next meeting's agenda (#5790): a suggested task from minutes goes
 * onto the next matching meeting's agenda instead of becoming a task (or
 * under Suggested there, or waits for that meeting to be created; the answer
 * says which). It leaves the lists like a dismissal, and the events' agendas
 * and Suggested lists are read again.
 */
export function useSendAiSuggestionToNextAgenda() {
  const client = useFrappClient();
  const drop = useDropFromLists();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["ai-suggestions", "next-agenda"],
    mutationFn: async (id: string) => {
      const result = await client.POST("/v1/ai/suggestions/{id}/next-agenda", {
        params: { path: { id } },
      });
      throwUnlessOk(result);
      return bodyOf(result.data);
    },
    onSuccess: (_outcome, id) => {
      drop([id], false);
      void queryClient.invalidateQueries({
        queryKey: eventsQueryKey(chapterId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["agenda-suggestions", chapterId],
      });
    },
    onError: () =>
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
      }),
  });
}

/**
 * Undo of Add to next meeting's agenda (#5790): the item comes back off the
 * meeting and the suggestion is waiting again, so every list reads again.
 */
export function useUndoAiSuggestionNextAgenda() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["ai-suggestions", "next-agenda-undo"],
    mutationFn: async (id: string) => {
      const result = await client.POST(
        "/v1/ai/suggestions/{id}/next-agenda/undo",
        { params: { path: { id } } },
      );
      throwUnlessOk(result);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
      });
      void queryClient.invalidateQueries({
        queryKey: eventsQueryKey(chapterId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["agenda-suggestions", chapterId],
      });
    },
  });
}
