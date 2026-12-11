"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf, type components } from "@repo/api-sdk";
import {
  formatPastDayHeading,
  formatTimeOfDay,
  localIsoDate,
} from "@repo/formatting";
import { ASK_HISTORY_COPY } from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

export type AskConversationSummary =
  components["schemas"]["AskConversationSummaryDto"];
/** One row of History: the chat, its count of questions, what it made. */
export type AskConversationRow =
  components["schemas"]["AskConversationListItemDto"];
export type AskConversationRead = components["schemas"]["AskConversationDto"];

/**
 * Ask History's keys (#7363): the list is `askHistoryKeys.list(chapterId)`,
 * one chat `askHistoryKeys.detail(chapterId, id)`. A turn saved by an ask
 * (the stream's `conversation` event) changes both; the ask's caller
 * invalidates `askHistoryKeys.chapter(chapterId)`.
 */
export const askHistoryKeys = createChapterQueryKeys("ask-history");

/**
 * The member's kept chats with Frapp in this chapter, newest opened first
 * (`GET /v1/ai/ask/conversations`; `spec/behavior/ai.md` § One
 * conversation). Only their own. Search over it is the client's.
 */
export function useAskConversations(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: askHistoryKeys.list(chapterId!),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/ai/ask/conversations", {
        signal,
      });
      if (error) throw error;
      return data?.conversations ?? [];
    },
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/** The server's code for a chat deleted or swept since the list was read. */
const ASK_CONVERSATION_GONE = "ai.ask.conversation.not_found";

/** Why a kept chat did not open: gone (deleted elsewhere) or a failed read. */
export type AskOpenFailure = { id: string; gone: boolean };

/**
 * Opens kept chats for History's rows (#7369), the one way web and the phone
 * do it: `start(id)` reads the chat (`GET /v1/ai/ask/conversations/{id}`,
 * never from a cache, since a kept answer is checked again on every open)
 * and hands it to `onOpened`. Reading it restarts its 90 days, so the list
 * is read again for its new order; a chat that is gone is dropped from it.
 *
 * Only the latest press opens: a row pressed while another loads wins, and
 * `cancel` (Back, compose, leaving the screen) drops a read in flight, so a
 * late answer never swaps a chat in over the one the member moved on to.
 * The screen calls `cancel` when it unmounts.
 */
export function useOpenAskConversation(
  onOpened: (chat: AskConversationRead) => void,
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState<string | null>(null);
  const [failure, setFailure] = useState<AskOpenFailure | null>(null);
  const latest = useRef<{ id: string; abort: AbortController } | null>(null);
  const opened = useRef(onOpened);
  useEffect(() => {
    opened.current = onOpened;
  }, [onOpened]);

  const cancel = useCallback(() => {
    latest.current?.abort.abort();
    latest.current = null;
    setOpening(null);
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    async (id: string) => {
      latest.current?.abort.abort();
      const mine = { id, abort: new AbortController() };
      latest.current = mine;
      setOpening(id);
      setFailure(null);
      const relist = () => {
        if (!chapterId) return;
        void queryClient.invalidateQueries({
          queryKey: askHistoryKeys.lists(chapterId),
        });
      };
      try {
        const { data, error } = await client.GET(
          "/v1/ai/ask/conversations/{id}",
          { params: { path: { id } }, signal: mine.abort.signal },
        );
        if (latest.current !== mine) return;
        latest.current = null;
        setOpening(null);
        if (error || !data) {
          const gone = codeOf(error) === ASK_CONVERSATION_GONE;
          setFailure({ id, gone });
          if (gone) relist();
          return;
        }
        relist();
        opened.current(data);
      } catch {
        if (latest.current !== mine) return;
        latest.current = null;
        setOpening(null);
        setFailure({ id, gone: false });
      }
    },
    [client, chapterId, queryClient],
  );

  return {
    start,
    cancel,
    /** The chat being read, or null. */
    opening,
    /** Why the last press did not open, or null. */
    failure,
    clearFailure: useCallback(() => setFailure(null), []),
  };
}

/** One day of History: its heading and its chats, in order. */
export interface AskHistoryDay<T> {
  /** The local day, `YYYY-MM-DD`: a list key. */
  key: string;
  /** "Today", "Yesterday", "Saturday", "Wednesday, November 18". */
  label: string;
  rows: T[];
}

/**
 * History's rows grouped by the local day each was last opened, newest
 * first (R11History): the headings are `formatPastDayHeading`'s. Rows keep
 * their order.
 */
export function groupAskHistory<T extends { last_opened_at: string }>(
  rows: readonly T[],
  now: Date = new Date(),
): AskHistoryDay<T>[] {
  const days: AskHistoryDay<T>[] = [];
  for (const row of rows) {
    const at = new Date(row.last_opened_at);
    const key = localIsoDate(at);
    const last = days.at(-1);
    if (last && last.key === key) {
      last.rows.push(row);
      continue;
    }
    days.push({
      key,
      label: formatPastDayHeading(at, now) ?? key,
      rows: [row],
    });
  }
  return days;
}

/** A History row's second line: "9:34 PM · 6 questions". */
export function askHistoryRowMeta(row: AskConversationRow): string {
  return ASK_HISTORY_COPY.rowMeta(
    formatTimeOfDay(row.last_opened_at),
    row.questions,
  );
}

/** Renames a kept chat. The list and the chat are read again. */
export function useRenameAskConversation() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["ask-history", chapterId, "rename"],
    mutationFn: async (input: { id: string; title: string }) => {
      const { data, error } = await client.PATCH(
        "/v1/ai/ask/conversations/{id}",
        { params: { path: { id: input.id } }, body: { title: input.title } },
      );
      if (error) throw error;
      return data;
    },
    onSettled: () => {
      if (!chapterId) return;
      void queryClient.invalidateQueries({
        queryKey: askHistoryKeys.chapter(chapterId),
      });
    },
  });
}

/** Deletes one kept chat. */
export function useDeleteAskConversation() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["ask-history", chapterId, "delete"],
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/ai/ask/conversations/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    onSuccess: (_data, id) => {
      if (!chapterId) return;
      queryClient.removeQueries({
        queryKey: askHistoryKeys.detail(chapterId, id),
      });
    },
    onSettled: () => {
      if (!chapterId) return;
      void queryClient.invalidateQueries({
        queryKey: askHistoryKeys.lists(chapterId),
      });
    },
  });
}

/** Deletes all of the member's kept chats in this chapter. */
export function useDeleteAllAskConversations() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["ask-history", chapterId, "delete-all"],
    mutationFn: async () => {
      const { data, error } = await client.DELETE(
        "/v1/ai/ask/conversations",
        {},
      );
      if (error) throw error;
      return data?.deleted ?? 0;
    },
    onSettled: () => {
      if (!chapterId) return;
      void queryClient.removeQueries({
        queryKey: askHistoryKeys.details(chapterId),
      });
      void queryClient.invalidateQueries({
        queryKey: askHistoryKeys.lists(chapterId),
      });
    },
  });
}
