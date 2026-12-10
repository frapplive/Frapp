"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import {
  useFrappClient,
  useActiveChapterId,
  type FrappClient,
} from "./use-frapp-client";
import type {
  ChapterCustomField,
  CreateCustomField,
  UpdateCustomField,
} from "@repo/validation";

/**
 * Request bodies derived from the shared zod schemas so the hook stays in sync
 * with the API's validation contract (`@repo/validation`).
 */
export type CreateCustomFieldInput = CreateCustomField;
export type UpdateCustomFieldInput = UpdateCustomField;

/** The read useCustomFields makes, for a screen that loads it ahead (#7605). */
export function customFieldsQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: ["custom-fields", chapterId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/custom-fields", { signal });
      if (error) throw error;
      // The SDK response (CustomFieldDto[]) is structurally the shared
      // ChapterCustomField; surface the shared type to consumers.
      return (data ?? []) as ChapterCustomField[];
    },
    staleTime: 60_000,
  });
}

/**
 * Lists the chapter's `chapter_custom_fields` (Settings → Fields), ordered by
 * sort. Scoped to the active chapter, query key
 * `["custom-fields", chapterId]`.
 */
export function useCustomFields() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();

  return useQuery({
    ...customFieldsQuery(client, chapterId),
    enabled: !!chapterId,
  });
}

export function useCreateCustomField() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();

  return useMutation({
    mutationKey: ["custom-fields", "create-custom-field"],
    mutationFn: async (body: CreateCustomFieldInput) => {
      const { data, error } = await client.POST("/v1/custom-fields", {
        body: body as never,
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles once the list is re-read: a page
    // that opens the new field, or drops an order it drew while saving,
    // reads the saved list, not the one before it.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["custom-fields", chapterId],
      }),
  });
}

export function useUpdateCustomField() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();

  return useMutation({
    mutationKey: ["custom-fields", "update-custom-field"],
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: UpdateCustomFieldInput;
    }) => {
      const { data, error } = await client.PATCH("/v1/custom-fields/{id}", {
        params: { path: { id } },
        body: body as never,
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles once the list is re-read: a page
    // that opens the new field, or drops an order it drew while saving,
    // reads the saved list, not the one before it.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["custom-fields", chapterId],
      }),
  });
}

export function useDeleteCustomField() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();

  return useMutation({
    mutationKey: ["custom-fields", "delete-custom-field"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE("/v1/custom-fields/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles once the list is re-read: a page
    // that opens the new field, or drops an order it drew while saving,
    // reads the saved list, not the one before it.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["custom-fields", chapterId],
      }),
  });
}
