"use client";

import { useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf, type components } from "@repo/api-sdk";
import {
  formatPastDayHeading,
  formatTimeOfDay,
  localIsoDate,
} from "@repo/formatting";
import { ASK_THREADS_COPY } from "@repo/validation";
import { AskThreadMemoryContext } from "./ask-threads-context";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** One kept chat: its name, its count of questions, what it made. */
export type AskConversationRow =
  components["schemas"]["AskConversationListItemDto"];
export type AskConversationRead = components["schemas"]["AskConversationDto"];

/**
 * The kept chats' keys (#7363): the list is `askHistoryKeys.list(chapterId)`,
 * one chat `askHistoryKeys.detail(chapterId, id)`. A turn saved by an ask
 * (the stream's `conversation` event) changes both; the ask's caller
 * invalidates `askHistoryKeys.chapter(chapterId)`.
 */
export const askHistoryKeys = createChapterQueryKeys("ask-history");

/**
 * The member's kept chats with Frapp in this chapter, newest opened first
 * (`GET /v1/ai/ask/conversations`; `spec/behavior/ai.md` § Threads). Only
 * their own, and every one of them, so ordering them another way here
 * (`useAskThreadRows`) misses none.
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
export const ASK_CONVERSATION_GONE = "ai.ask.conversation.not_found";

/** One day of All threads: its heading and its rows, in order. */
export interface AskHistoryDay<T> {
  /** The local day, `YYYY-MM-DD`: a list key. */
  key: string;
  /** "Today", "Yesterday", "Saturday", "Wednesday, November 18". */
  label: string;
  rows: T[];
}

/**
 * All threads' rows grouped by the local day each was last asked in, newest
 * first (R11History, #8548): the headings are `formatPastDayHeading`'s. Rows
 * keep their order.
 */
export function groupAskHistory<T extends { updatedAt: string }>(
  rows: readonly T[],
  now: Date = new Date(),
): AskHistoryDay<T>[] {
  const days: AskHistoryDay<T>[] = [];
  for (const row of rows) {
    const at = new Date(row.updatedAt);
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

/** An All threads row's second line: "9:34 PM · 6 questions". */
export function askHistoryRowMeta(row: {
  updatedAt: string;
  questions: number;
}): string {
  return ASK_THREADS_COPY.rowMeta(
    formatTimeOfDay(row.updatedAt),
    row.questions,
  );
}

/** Renames a kept chat, and its thread if it is open. The list is read again. */
export function useRenameAskConversation() {
  const threads = useContext(AskThreadMemoryContext);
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
    onSuccess: (data, { id, title }) =>
      threads?.rename(id, data?.title ?? title),
    onSettled: () => {
      if (!chapterId) return;
      void queryClient.invalidateQueries({
        queryKey: askHistoryKeys.chapter(chapterId),
      });
    },
  });
}

/** Deletes one kept chat, and drops its thread. */
export function useDeleteAskConversation() {
  const threads = useContext(AskThreadMemoryContext);
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["ask-history", chapterId, "delete"],
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/ai/ask/conversations/{id}", {
        params: { path: { id } },
      });
      // One already deleted or swept is as gone as was asked.
      if (error && codeOf(error) !== ASK_CONVERSATION_GONE) throw error;
    },
    onSuccess: (_data, id) => {
      threads?.forget(id);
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

/** Deletes all of the member's kept chats in this chapter, and drops their threads. */
export function useDeleteAllAskConversations() {
  const threads = useContext(AskThreadMemoryContext);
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
    onSuccess: () => threads?.forgetSaved(),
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
