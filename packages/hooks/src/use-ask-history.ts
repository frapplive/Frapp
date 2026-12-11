"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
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

/**
 * One kept chat with its turns (`GET /v1/ai/ask/conversations/{id}`).
 * Reading it restarts its 90 days on the server, so the list is read again
 * after it, for the new order.
 */
export function useAskConversation(
  id: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: askHistoryKeys.detail(chapterId!, id ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/ai/ask/conversations/{id}",
        { params: { path: { id: id! } }, signal },
      );
      if (error) throw error;
      void queryClient.invalidateQueries({
        queryKey: askHistoryKeys.lists(chapterId!),
      });
      return data;
    },
    enabled: !!chapterId && !!id && (options.enabled ?? true),
  });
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
