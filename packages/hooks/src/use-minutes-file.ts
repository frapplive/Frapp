"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * A meeting's uploaded minutes (#6313; `spec/behavior/meetings.md`
 * § Uploaded minutes): the chapter's own minutes file, kept beside Frapp's.
 * The same three wire steps as a document: mint a signed URL, PUT the bytes
 * (web's `putSignedUpload`, the phone's `uploadPickedImageGated`), then
 * confirm with the path the mint returned.
 */
export type MinutesFileState = components["schemas"]["MinutesFileStateDto"];
export type MinutesFile = components["schemas"]["MinutesFileDto"];
export type MinutesFileUploadBody =
  components["schemas"]["MinutesFileUploadDto"];
export type ConfirmMinutesFileBody =
  components["schemas"]["ConfirmMinutesFileDto"];

const minutesFileKey = (chapterId: string | null | undefined, id: string) =>
  ["meetings", chapterId, "one", id, "minutes-file"] as const;

/**
 * The file and whether the reader may change it. A 404 means the reader may
 * not read these minutes, so there is nothing to show.
 */
export function useMinutesFile(meetingId: string | null | undefined) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: minutesFileKey(chapterId, meetingId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/meetings/{id}/minutes-file",
        { signal, params: { path: { id: meetingId! } } },
      );
      if (error) throw error;
      return data;
    },
    enabled: !!chapterId && !!meetingId,
    // The links it carries work for an hour: read fresh ones well before,
    // even on a page left open and focused that long.
    staleTime: 30 * 60 * 1000,
    refetchInterval: 45 * 60 * 1000,
  });
}

/** Mints the upload. Returns `{ upload_url, storage_path }`. */
export function useRequestMinutesFileUploadUrl(meetingId: string) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["meetings", "minutes-file", "upload-url"],
    mutationFn: async (body: MinutesFileUploadBody) => {
      const { data, error } = await client.POST(
        "/v1/meetings/{id}/minutes-file/upload-url",
        { params: { path: { id: meetingId } }, body },
      );
      if (error) throw error;
      return data;
    },
  });
}

/** Files the uploaded bytes as the minutes' file, replacing an earlier one. */
export function useConfirmMinutesFile(meetingId: string) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "minutes-file", "confirm"],
    mutationFn: async (body: ConfirmMinutesFileBody) => {
      const { data, error } = await client.POST(
        "/v1/meetings/{id}/minutes-file/uploaded",
        { params: { path: { id: meetingId } }, body },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (state) => {
      queryClient.setQueryData(minutesFileKey(chapterId, meetingId), state);
    },
  });
}

export function useRemoveMinutesFile(meetingId: string) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "minutes-file", "remove"],
    // A retry after a lost answer finds nothing to remove.
    retry: false,
    mutationFn: async () => {
      const { error } = await client.DELETE("/v1/meetings/{id}/minutes-file", {
        params: { path: { id: meetingId } },
      });
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: minutesFileKey(chapterId, meetingId),
      }),
  });
}
