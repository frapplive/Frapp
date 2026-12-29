"use client";

import { useQuery } from "@tanstack/react-query";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { isRateLimited, waitOutRateLimit } from "./rate-limit-waits";
import { searchPaceOf } from "./search-pace";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

// Spec default: global search ignores queries shorter than 3 characters
// (spec/behavior/search.md). Gate the request so short queries never hit the API.
export const SEARCH_MIN_QUERY_LENGTH = 3;

/** A source name as it appears in `x-search-timeout-sources` and in the search payload's own keys. */
export type SearchSource = "backwork" | "events" | "members" | "messages";

/**
 * Search payload plus the per-source timeout signal (spec/behavior/search.md
 * "Server-side timeout"). The 500ms budget applies per source, not to the
 * request as a whole, so a slow chat scan degrades alone — `timedOut` can be
 * true while `payload` still carries real hits from the other three sources.
 * The client is required to render "we stopped looking here" differently
 * from "we found nothing"; dropping these headers (as a bare `data` return
 * used to) makes the two indistinguishable.
 */
export interface SearchResponse<T> {
  payload: T;
  timedOut: boolean;
  timedOutSources: SearchSource[];
}

function isSearchSource(value: string): value is SearchSource {
  return (
    value === "backwork" ||
    value === "events" ||
    value === "members" ||
    value === "messages"
  );
}

type MessageHit = {
  created_at?: string | null;
  author_name?: string | null;
  sender_name?: string | null;
};

/**
 * The API answers hits in conversations between chapters apart, for an
 * installed app that has none. Here they are one list, newest first as each
 * half comes, and a sender no roster here holds is named as the server says.
 */
function withBetweenHits(payload: unknown): unknown {
  const answer = payload as {
    messages?: MessageHit[];
    between_messages?: MessageHit[];
  } | null;
  if (!Array.isArray(answer?.messages)) return payload;
  const { between_messages: between = [], ...rest } = answer;
  const messages = [...answer.messages, ...between].map((hit) =>
    hit.sender_name
      ? { ...hit, author_name: hit.author_name ?? hit.sender_name }
      : hit,
  );
  if (between.length > 0) {
    messages.sort(
      (a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""),
    );
  }
  return { ...rest, messages };
}

/** What a message can carry, as `GET /v1/search`'s `has` names it. */
type SearchHasTrait = "file" | "image" | "link" | "poll";

/**
 * Narrowing for the `messages` source (spec/behavior/search.md § Single-channel
 * scope and § Message filters). Any of them makes the search messages-only.
 */
export interface SearchFilters {
  /** One chat channel. On its own it still needs three characters of text. */
  channelId?: string;
  /** Messages from this sender only. */
  fromUserId?: string;
  /** Sent at or after this instant: ISO 8601 with an explicit offset, never a bare date. */
  after?: string;
  /** Sent strictly before this instant, in the same form. */
  before?: string;
  /** Carries every listed trait. */
  has?: readonly SearchHasTrait[];
}

/** True when a sender, date or content filter is set. A channel alone is not one. */
function hasMessageFilter(filters: SearchFilters | undefined): boolean {
  return Boolean(
    filters &&
    (filters.fromUserId ||
      filters.after ||
      filters.before ||
      (filters.has && filters.has.length > 0)),
  );
}

/**
 * The API's own rule for what it will search (`search.service.ts`): three or
 * more characters, or no text at all beside a sender, date or content filter.
 * One or two characters are refused either way, and so is empty text with only
 * a channel.
 */
export function isSearchRunnable(
  query: string,
  filters?: SearchFilters,
): boolean {
  const length = query.trim().length;
  if (length >= SEARCH_MIN_QUERY_LENGTH) return true;
  return length === 0 && hasMessageFilter(filters);
}

/**
 * Cross-domain search, or, when `filters` narrows it, the message search
 * `spec/behavior/chat/README.md` specifies.
 *
 * Narrowing is deliberately **not** something a caller can do by filtering
 * this hook's results: `SEARCH_LIMIT` is applied by the database across every
 * channel the caller can read, so a channel (or sender, or week) whose matches
 * rank below that cut would come back empty and be indistinguishable from one
 * with no matches at all. Narrowing has to reach SQL, which is why every
 * filter is a request parameter and part of the query key.
 *
 * It keeps the pace of `search-pace.ts`, and asks again by itself after the
 * API's rate limit refused it (`useSearchHeld` says so meanwhile).
 */
export function useSearch(query: string, filters?: SearchFilters) {
  const client = useFrappClient();
  const pace = searchPaceOf(client);
  const chapterId = useActiveChapterId();
  const channelId = filters?.channelId;
  const fromUserId = filters?.fromUserId;
  const after = filters?.after;
  const before = filters?.before;
  // Sorted so the key and the request do not depend on the order the member
  // ticked the traits in.
  const has = filters?.has?.length ? [...filters.has].sort().join(",") : null;
  return useQuery({
    queryKey: [
      "search",
      chapterId,
      query,
      channelId ?? null,
      fromUserId ?? null,
      after ?? null,
      before ?? null,
      has,
    ],
    queryFn: async ({ signal }): Promise<SearchResponse<unknown>> => {
      const { data, response } = await waitOutRateLimit(
        async () => {
          const answer = await client.GET("/v1/search", {
            signal,
            params: {
              query: {
                q: query,
                ...(channelId ? { channelId } : {}),
                ...(fromUserId ? { fromUserId } : {}),
                ...(after ? { after } : {}),
                ...(before ? { before } : {}),
                ...(has ? { has } : {}),
              },
            },
          });
          if (!answer.error) return answer;
          if (isRateLimited(answer.error)) {
            pace.hold(answer.response.headers.get("retry-after"));
          }
          throw answer.error;
        },
        // The pace waits as long as the API said to, before the next try.
        {
          beforeEach: () => pace.turn(signal),
          sleep: () => Promise.resolve(),
          signal,
        },
      );
      const timedOut = response.headers.get("x-search-timeout") === "1";
      const timedOutSources = (
        response.headers.get("x-search-timeout-sources") ?? ""
      )
        .split(",")
        .map((s) => s.trim())
        .filter(isSearchSource);
      if (timedOut) {
        captureUiEvent("search-cut-short", {
          sources: timedOutSources.join(","),
        });
      }
      return { payload: withBetweenHits(data), timedOut, timedOutSources };
    },
    staleTime: 0,
    enabled: !!chapterId && isSearchRunnable(query, filters),
    // Offline, a search fails and says so. The other modes pause it, neither
    // loading nor failed, which each screen drew as "nothing found".
    networkMode: "always",
    // That mode turns this off unless it is asked for.
    refetchOnReconnect: true,
  });
}
