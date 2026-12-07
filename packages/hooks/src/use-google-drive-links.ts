import { throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * One Google Drive file added to Resources by its link (#5434): Frapp
 * copies it in and keeps the copy matching Drive. Behavior:
 * `spec/behavior/chapter-docs.md` § Google Drive file by link. The routes
 * had no caller until the new Resources screens (cutover 3C, #6453).
 */
const googleDriveLinkKeys = createChapterQueryKeys("google-drive-links");

export type GoogleDriveLinkInfo =
  components["schemas"]["GoogleDriveLinkInfoDto"];

/**
 * Whether a Drive file can be added by link on this server, and the address
 * to share a file with when not anyone with the link can open it. A screen
 * hides the link field while `available` is false.
 */
export function useGoogleDriveLinkInfo(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: googleDriveLinkKeys.chapter(chapterId!),
    queryFn: async ({ signal }): Promise<GoogleDriveLinkInfo> => {
      const result = await client.GET("/v1/google-drive-links", { signal });
      throwUnlessOk(result);
      return result.data!;
    },
    staleTime: 300_000,
    enabled: (options.enabled ?? true) && !!chapterId,
  });
}

/** What {@link useAddGoogleDriveLink} takes. */
export type AddGoogleDriveLink = {
  /** A Google Docs, Sheets, Slides or Drive file link, or the file's id. */
  link: string;
  /** The folder to file it in, by name; null or left out for the top level. */
  folder?: string | null;
  /** Null or left out: the same as its folder. */
  whoCanSee?: string[] | null;
};

/**
 * Adds one Drive file by its link. It is copied into Resources now, so the
 * answer is the new document, and the lists are re-read. Refused with a
 * reason to show (a link Frapp can't open names the address to share with).
 */
export function useAddGoogleDriveLink() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["google-drive-links", "add"],
    mutationFn: async ({ link, folder, whoCanSee }: AddGoogleDriveLink) => {
      const result = await client.POST("/v1/google-drive-links", {
        body: {
          link,
          // The API takes a folder's name (`@IsString()`); the contract
          // types it as an empty object because the DTO's decorator names
          // no type (#7306), so the name is passed through that type.
          ...(folder
            ? {
                folder: folder as unknown as NonNullable<
                  components["schemas"]["AddGoogleDriveLinkDto"]["folder"]
                >,
              }
            : {}),
          ...(whoCanSee != null ? { who_can_see: whoCanSee } : {}),
        },
      });
      throwUnlessOk(result);
      return result.data!;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

/** How long after "Sync now" the document is read again: past the worker's minute. */
const SYNC_NOW_REREAD_MS = 70_000;

/**
 * Asks for a linked document to be checked against Google Drive ("Sync
 * now" beside "Synced 5 min ago"). The route only marks the link due: the
 * check itself runs on the API's next pass, within a minute. So the
 * documents are read again once that pass has had time to run, as
 * `useDisconnectGoogleDrive` waits for its worker, and the row's
 * `drive_link_status` and `drive_synced_at` then say how it went. A screen
 * shows the request as taken, not the sync as done, when this settles.
 */
export function useSyncGoogleDriveLink() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["google-drive-links", "sync"],
    mutationFn: async (documentId: string): Promise<void> => {
      const result = await client.POST(
        "/v1/google-drive-links/{documentId}/sync",
        { params: { path: { documentId } } },
      );
      throwUnlessOk(result);
    },
    onSuccess: () => {
      setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ["documents"] });
        void queryClient.invalidateQueries({ queryKey: ["document-previews"] });
      }, SYNC_NOW_REREAD_MS);
    },
  });
}
