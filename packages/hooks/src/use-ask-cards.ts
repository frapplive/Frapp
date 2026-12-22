"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
 * cached one read before the answer made its cards, or one a read cut short
 * (its last screen left mid-read, or `cancelQueries`) put back. So for a
 * missing card the server is asked where it stands now
 * (`GET /v1/ai/suggestions/states`), and `ends` holds what it says. A card
 * still waiting comes back whole and is drawn live from that, whatever the
 * list said. One being confirmed somewhere right now is asked about again a
 * few times; still unsettled, it counts as unread (`failed`), with `retry`,
 * and never folds.
 *
 * `settled` turns true once every id is either on the list or in `ends`. A
 * card in `ends` folds whatever the others are doing: draw it from `ends`
 * before looking at `settled`.
 * `failed` says a card could not be read, which is not the same as a card
 * being gone.
 */
/** How many times a card the server says still waits is asked about. */
const STATES_REREADS = 6;
const STATES_REREAD_MS = 5_000;

/** The states read for one answer's missing cards; not under the lists'. */
function askCardStatesKey(chapterId: string | null | undefined, ids: string) {
  return ["ai", "ask-card-states", chapterId, ids] as const;
}

/**
 * `now` with what one states answer for `openKey` says ended; `now` itself
 * when it says nothing new. A card it leaves out is no longer the asker's.
 */
function endsWith(
  now: ReadonlyMap<string, AskCardEnding>,
  openKey: string,
  items: readonly { id: string; state: AskCardState }[],
): ReadonlyMap<string, AskCardEnding> {
  const told = new Map(items.map((item) => [item.id, item.state]));
  let next: Map<string, AskCardEnding> | null = null;
  for (const id of openKey.split(",")) {
    if (now.has(id)) continue;
    const state = told.get(id);
    if (state === "pending") continue;
    next ??= new Map(now);
    next.set(id, state ?? "gone");
  }
  return next ?? now;
}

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
  const queryClient = useQueryClient();
  const wanted = ids.length > 0;
  const source = { type: "request", id: me ?? "" } as const;
  const list = useAiSuggestions({ source, enabled: wanted && !!me });
  // How many times the list has been written, by a read or by an edit here. A
  // count and not a time: two reads can land in the same millisecond. A read
  // cut short doesn't add to it.
  const listReads = () =>
    queryClient.getQueryState(aiSuggestionKeys.list(chapterId, source))
      ?.dataUpdateCount ?? 0;
  const listed = useMemo(() => {
    const map = new Map<string, AiSuggestion>();
    for (const item of list.data?.items ?? []) {
      if (ids.includes(item.id)) map.set(item.id, item);
    }
    return map;
  }, [list.data, ids]);

  const missing = useMemo(
    () => ids.filter((id) => !listed.has(id)).sort(),
    [ids, listed],
  );

  // Ends are kept once known, so a fold doesn't flicker back to a card
  // while the next read of the list or the states is under way, and a card
  // that has ended is not asked about again.
  const [ends, setEnds] = useState<ReadonlyMap<string, AskCardEnding>>(
    () => new Map(),
  );
  const open = useMemo(
    () => missing.filter((id) => !ends.has(id)),
    [missing, ends],
  );
  const openKey = open.join(",");

  // The list may have been cached before this answer made its cards: read
  // it again, once, for each set of ids that is not all there. What that
  // read hands back is never taken as the answer (a cancelled read hands
  // back the old list); the list's own state is.
  const { refetch: refetchList } = list;
  const listReady = list.isSuccess && !list.isFetching;
  const listedOnce = useRef<string | null>(null);
  const [listedFor, setListedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!openKey || !listReady) return;
    if (listedOnce.current === openKey) return;
    listedOnce.current = openKey;
    // Settled either way: a read cut short still lets the states be asked.
    void refetchList().finally(() => setListedFor(openKey));
  }, [openKey, listReady, refetchList]);

  // Where each card still missing after that stands now. Kept apart from
  // the suggestion lists' keys, whose cache edits (`useDropFromLists`)
  // would take a decided card out of this answer and so call it gone. A
  // card the server says still waits (one being confirmed on another
  // device, say) is asked about again a few times.
  const states = useQuery({
    queryKey: askCardStatesKey(chapterId, openKey),
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/ai/suggestions/states", {
        signal,
        params: { query: { ids: openKey } },
      });
      if (isAiNotAvailable(result.error)) {
        return { items: [], listReads: listReads() };
      }
      throwUnlessOk(result);
      if (!result.data) throw new Error("The AI route returned no body.");
      return { items: result.data.items, listReads: listReads() };
    },
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.dataUpdateCount < STATES_REREADS &&
      query.state.data?.items.some(
        (item) => item.state === "pending" && !item.suggestion,
      )
        ? STATES_REREAD_MS
        : false,
    // Not held back while the list is being read: that would ask again after
    // each read of the list, and each answer reads the list again.
    enabled: !!openKey && !!chapterId && listedFor === openKey,
  });

  // A card the server says still waits comes back whole when the asker can
  // act on it, and is drawn live from that. One that came back without it
  // (being confirmed somewhere right now) was missing from a list read
  // before that answer: read the list once more after each such answer.
  // Missing from a list read after it, the card is unread, not gone.
  const byId = useMemo(() => {
    const map = new Map(listed);
    for (const item of states.data?.items ?? []) {
      if (item.suggestion && open.includes(item.id) && !map.has(item.id)) {
        map.set(item.id, item.suggestion);
      }
    }
    return map;
  }, [listed, states.data, open]);
  const waitingKey = useMemo(
    () =>
      (states.data?.items ?? [])
        .filter(
          (item) =>
            item.state === "pending" &&
            !item.suggestion &&
            open.includes(item.id),
        )
        .map((item) => item.id)
        .join(","),
    [states.data, open],
  );
  const listReadSince = !!states.data && listReads() !== states.data.listReads;
  useEffect(() => {
    if (waitingKey && listReady && !listReadSince) void refetchList();
  }, [waitingKey, listReady, listReadSince, refetchList]);
  const stuck = !!waitingKey && listReady && listReadSince;

  // Each states answer, once: what it says ended is kept (adjusted while
  // rendering, as React's "storing information from previous renders" does).
  const statesAt = states.dataUpdatedAt;
  const [readStatesAt, setReadStatesAt] = useState(0);
  if (states.data && openKey && statesAt !== readStatesAt) {
    setReadStatesAt(statesAt);
    const next = endsWith(ends, openKey, states.data.items);
    if (next !== ends) setEnds(next);
  }

  const { refetch: refetchStates } = states;
  const retry = useCallback(() => {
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
