"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import type { AskCardState } from "@repo/validation";
import {
  aiSuggestionKeys,
  useAiSuggestions,
  type AiSuggestion,
} from "./use-ai-suggestions";
import { isAiNotAvailable } from "./use-ai";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useViewerUserId } from "./use-user";

/**
 * How a card the asker's waiting list lacks ended, as the server says
 * (`GET /v1/ai/suggestions/states`, #7740): decided, run out, out of the
 * asker's reach, or `gone` when the server no longer holds it for them at all.
 */
export type AskCardEnding = Exclude<AskCardState, "pending"> | "gone";

/**
 * The cards under an Ask answer (#4904, `spec/behavior/ai.md` § Frapp Intelligence):
 * the suggestions `answer.proposals` names, read from the asker's own waiting
 * requests (`GET /v1/ai/suggestions` for source `request`, whose id is the
 * asker). There is no route for one suggestion by id.
 *
 * Pass only the ids still waiting on this screen. A card missing from the
 * list is never called gone from the list alone (#7740): the list can be a
 * cached one read before the answer made its cards, and a read cancelled by
 * another screen's refresh hands back that old list as if it had worked. So
 * for a missing card the server is asked where it stands now, and `ends`
 * holds what it says. A card it says is still waiting is read for once more;
 * still missing after that, the card counts as unread (`failed`), with
 * `retry`, and never folds.
 *
 * `settled` turns true once every id is either on the list or in `ends`, and
 * stays so through later reads, so a line already shown does not flicker.
 * `failed` says a card could not be read, which is not the same as a card
 * being gone.
 */
export function useAskCards(ids: readonly string[]): {
  byId: ReadonlyMap<string, AiSuggestion>;
  ends: ReadonlyMap<string, AskCardEnding>;
  settled: boolean;
  failed: boolean;
  retry: () => void;
} {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const me = useViewerUserId();
  const wanted = ids.length > 0;
  const list = useAiSuggestions({
    source: { type: "request", id: me ?? "" },
    enabled: wanted && !!me,
  });
  const byId = useMemo(() => {
    const map = new Map<string, AiSuggestion>();
    for (const item of list.data?.items ?? []) {
      if (ids.includes(item.id)) map.set(item.id, item);
    }
    return map;
  }, [list.data, ids]);

  const missing = useMemo(
    () => ids.filter((id) => !byId.has(id)).sort(),
    [ids, byId],
  );
  const missingKey = missing.join(",");

  // The list may have been cached before this answer made its cards: read
  // it again, once, for each set of ids that is not all there. What that
  // read hands back is never taken as the answer (a cancelled read hands
  // back the old list); the list's own state is.
  const { refetch: refetchList } = list;
  const listReady = list.isSuccess && !list.isFetching;
  const listedOnce = useRef<string | null>(null);
  useEffect(() => {
    if (!missingKey || !listReady) return;
    if (listedOnce.current === missingKey) return;
    listedOnce.current = missingKey;
    void refetchList();
  }, [missingKey, listReady, refetchList]);

  // Where each card still missing after that stands now. Keyed under the
  // chapter's suggestions, so a decision anywhere reads it again.
  const states = useQuery({
    queryKey: [...aiSuggestionKeys.all(chapterId), "ask-states", missingKey],
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/ai/suggestions/states", {
        signal,
        params: { query: { ids: missingKey } },
      });
      if (isAiNotAvailable(result.error)) return { items: [] };
      throwUnlessOk(result);
      if (!result.data) throw new Error("The AI route returned no body.");
      return result.data;
    },
    staleTime: 0,
    enabled:
      !!missingKey &&
      !!chapterId &&
      listReady &&
      listedOnce.current === missingKey,
  });

  // A card the server says still waits was missing from a list read before
  // that answer: read the list once more. Missing again from a list read
  // after it, the card is unread, not gone.
  const waitingIds = useMemo(() => {
    const out: string[] = [];
    for (const item of states.data?.items ?? []) {
      if (item.state === "pending" && missing.includes(item.id)) {
        out.push(item.id);
      }
    }
    return out;
  }, [states.data, missing]);
  const waitingKey = waitingIds.join(",");
  const statesAt = states.dataUpdatedAt;
  const relisted = useRef<string | null>(null);
  useEffect(() => {
    if (!waitingKey || !listReady || list.dataUpdatedAt > statesAt) return;
    const key = `${waitingKey}@${statesAt}`;
    if (relisted.current === key) return;
    relisted.current = key;
    void refetchList();
  }, [waitingKey, listReady, list.dataUpdatedAt, statesAt, refetchList]);
  const stuck = !!waitingKey && listReady && list.dataUpdatedAt > statesAt;

  // Ends are kept once known, so a fold doesn't flicker back to a card
  // while the next read of the list or the states is under way.
  const [ends, setEnds] = useState<ReadonlyMap<string, AskCardEnding>>(
    () => new Map(),
  );
  const statesData = states.data;
  const statesFresh = states.isSuccess && !states.isFetching;
  useEffect(() => {
    if (!statesData || !statesFresh || !missingKey) return;
    const told = new Map(statesData.items.map((item) => [item.id, item.state]));
    setEnds((now) => {
      let next: Map<string, AskCardEnding> | null = null;
      for (const id of missingKey.split(",")) {
        if (now.has(id)) continue;
        const state = told.get(id);
        if (state === "pending") continue;
        next ??= new Map(now);
        next.set(id, state ?? "gone");
      }
      return next ?? now;
    });
  }, [statesData, statesFresh, missingKey]);

  const { refetch: refetchStates } = states;
  const retry = useCallback(() => {
    relisted.current = null;
    void refetchList().then(() => refetchStates());
  }, [refetchList, refetchStates]);

  const settled = wanted && ids.every((id) => byId.has(id) || ends.has(id));
  return {
    byId,
    ends,
    settled,
    failed: !settled && (list.isError || states.isError || stuck),
    retry,
  };
}
