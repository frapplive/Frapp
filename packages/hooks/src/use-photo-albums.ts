"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** An album on the Photos page (`GET /v1/albums`). */
export type PhotoAlbumSummary = components["schemas"]["PhotoAlbumSummaryDto"];
/** One album with its photos (`GET /v1/albums/{id}`). */
export type PhotoAlbum = components["schemas"]["PhotoAlbumDto"];
/** One photo in an album. */
export type AlbumPhoto = components["schemas"]["AlbumPhotoDto"];
/** One photo's image: its URLs, size and ThumbHash. */
export type AlbumPhotoImage = components["schemas"]["AlbumPhotoImageDto"];
/** A channel the whole chapter can read, which photos can be pulled from. */
export type AlbumSourceChannel = components["schemas"]["AlbumSourceChannelDto"];
/** One photo posted in a channel. */
export type ChannelPhoto = components["schemas"]["ChannelPhotoDto"];
/** A signed upload URL for one photo, and one for its smaller copy. */
export type AlbumUploadTicket = components["schemas"]["AlbumUploadTicketDto"];
/** One file to ask an upload URL for. */
export type AlbumUploadFile = components["schemas"]["AlbumUploadFileDto"];
/** What an add sends: uploaded photos and chat photos. */
export type AddAlbumPhotosInput = components["schemas"]["AddAlbumPhotosDto"];

/** Photos (#6263, `spec/behavior/photos.md`): every album read and write. */
export const photoAlbumKeys = createChapterQueryKeys("photo-albums");

const channelsKey = (chapterId: string) =>
  ["photo-albums", chapterId, "channels"] as const;
const channelPhotosKey = (chapterId: string, channelId: string) =>
  ["photo-albums", chapterId, "channel-photos", channelId] as const;

/** The chapter's albums, newest first. Any member reads them. */
export function usePhotoAlbums(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: photoAlbumKeys.list(chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums", { signal });
      if (error) throw error;
      return data;
    },
    // Signed URLs live an hour; re-read well before that.
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** One album with its photos, in the order they were added. */
export function usePhotoAlbum(
  albumId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: photoAlbumKeys.detail(chapterId ?? "", albumId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums/{id}", {
        params: { path: { id: albumId! } },
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId && !!albumId,
  });
}

/** The channels photos can be pulled from: those the whole chapter reads. */
export function useAlbumSourceChannels(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: channelsKey(chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums/channels", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** A channel's photos, newest first, a page at a time. */
export function useChannelPhotos(
  channelId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useInfiniteQuery({
    queryKey: channelPhotosKey(chapterId ?? "", channelId ?? ""),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await client.GET(
        "/v1/albums/channels/{channelId}/photos",
        {
          params: {
            path: { channelId: channelId! },
            query: pageParam ? { before: pageParam } : {},
          },
          signal,
        },
      );
      if (error) throw error;
      return data;
    },
    getNextPageParam: (last) => last.next_before ?? null,
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId && !!channelId,
  });
}

/** Re-read the album list and, when given, one album. */
function useRefreshAlbums() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return (albumId?: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: photoAlbumKeys.lists(chapterId ?? ""),
      }),
      albumId
        ? queryClient.invalidateQueries({
            queryKey: photoAlbumKeys.detail(chapterId ?? "", albumId),
          })
        : null,
    ]);
}

/** Make an album. Any member can. */
export function useCreatePhotoAlbum() {
  const client = useFrappClient();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "create"],
    mutationFn: async (title: string) => {
      const { data, error } = await client.POST("/v1/albums", {
        body: { title },
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles after the list is re-read.
    onSuccess: () => refresh(),
  });
}

/** Rename an album or change its cover: its creator, or `albums:manage`. */
export function useUpdatePhotoAlbum() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "update"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
      title?: string;
      cover_photo_id?: string | null;
    }) => {
      const { data, error } = await client.PATCH("/v1/albums/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (album) => {
      queryClient.setQueryData(
        photoAlbumKeys.detail(chapterId ?? "", album.id),
        album,
      );
      return refresh();
    },
  });
}

/** Delete an album and the photos uploaded into it. Chat's stay in chat. */
export function useDeletePhotoAlbum() {
  const client = useFrappClient();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "delete"],
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/albums/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return id;
    },
    // The album's own read is left to expire, not removed: the screen that
    // deleted it is still mounted until the caller closes it, and a removed
    // query under a live observer is fetched again, a 404 for nothing.
    onSuccess: () => refresh(),
  });
}

/** Signed upload URLs for photos to add, each with one for its smaller copy. */
export function useAlbumUploadTickets() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["photo-albums", "upload-urls"],
    mutationFn: async (files: AlbumUploadFile[]) => {
      const { data, error } = await client.POST("/v1/albums/upload-urls", {
        body: { files },
      });
      if (error) throw error;
      return data.tickets;
    },
  });
}

/** Add uploaded photos and chat photos to the end of an album. Any member can. */
export function useAddAlbumPhotos() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "add-photos"],
    mutationFn: async ({
      albumId,
      ...body
    }: AddAlbumPhotosInput & { albumId: string }) => {
      const { data, error } = await client.POST("/v1/albums/{id}/photos", {
        params: { path: { id: albumId } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (album) => {
      queryClient.setQueryData(
        photoAlbumKeys.detail(chapterId ?? "", album.id),
        album,
      );
      return refresh();
    },
  });
}

/** Remove a photo from an album: its creator, or `albums:manage`. */
export function useRemoveAlbumPhoto() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "remove-photo"],
    mutationFn: async ({
      albumId,
      photoId,
    }: {
      albumId: string;
      photoId: string;
    }) => {
      const { data, error } = await client.DELETE(
        "/v1/albums/{id}/photos/{photoId}",
        { params: { path: { id: albumId, photoId } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (album) => {
      queryClient.setQueryData(
        photoAlbumKeys.detail(chapterId ?? "", album.id),
        album,
      );
      return refresh();
    },
  });
}
