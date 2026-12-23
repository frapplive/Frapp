"use client";

import {
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { onFirstTry } from "./first-try";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";

/** An album on the Photos page (`GET /v1/albums`). */
export type PhotoAlbumSummary = components["schemas"]["PhotoAlbumSummaryDto"];
/** One album with its photos (`GET /v1/albums/{id}`). */
export type PhotoAlbum = components["schemas"]["PhotoAlbumDto"];
/** One photo in an album. */
export type AlbumPhoto = components["schemas"]["AlbumPhotoDto"];
/** One photo's image: its URLs, size and ThumbHash. */
export type AlbumPhotoImage = components["schemas"]["AlbumPhotoImageDto"];
/** A channel's "Keep a photo album" switch and its album (#6438). */
export type ChannelAlbum = components["schemas"]["ChannelAlbumDto"];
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
/** Every channel's album switch; a key per channel follows under it. */
const channelAlbumsKey = (chapterId: string) =>
  ["photo-albums", chapterId, "channel-album"] as const;
/**
 * One channel's album switch. `access` is the channel's who-can-see answer
 * as the settings page holds it, so a change to it (which decides whether
 * the channel can keep an album) reads the switch again.
 */
const channelAlbumKey = (chapterId: string, channelId: string, access = "") =>
  [...channelAlbumsKey(chapterId), channelId, access] as const;

/** The read usePhotoAlbums makes, for a screen that loads it ahead (#7607). */
export function photoAlbumsQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: photoAlbumKeys.list(chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums", { signal });
      if (error) throw error;
      return data;
    },
    // Signed URLs live an hour; re-read well before that.
    staleTime: 60_000,
  });
}

/** The read usePhotoAlbum makes, for a tile that loads it ahead (#7607). */
export function photoAlbumQuery(
  client: FrappClient,
  chapterId: string | null,
  albumId: string,
) {
  return queryOptions({
    queryKey: photoAlbumKeys.detail(chapterId ?? "", albumId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums/{id}", {
        params: { path: { id: albumId } },
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
}

/** The chapter's albums, newest first. Any member reads them. */
export function usePhotoAlbums(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...photoAlbumsQuery(client, chapterId),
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
    ...photoAlbumQuery(client, chapterId, albumId ?? ""),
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

/**
 * A channel's "Keep a photo album" switch (#6438): whether the channel can
 * keep one (any channel but a DM, a group DM or the audit log), whether it
 * does, and the album, whose readers are the channel's readers (#6439 A).
 * 404 for a channel the caller can't read.
 */
export function useChannelAlbum(
  channelId: string | null | undefined,
  options?: { enabled?: boolean; access?: string },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: channelAlbumKey(
      chapterId ?? "",
      channelId ?? "",
      options?.access ?? "",
    ),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/albums/channels/{channelId}/album",
        { params: { path: { channelId: channelId! } }, signal },
      );
      if (error) throw error;
      return data;
    },
    // Keep the row while a changed access answer reads it again.
    placeholderData: keepPreviousData,
    enabled: (options?.enabled ?? true) && !!chapterId && !!channelId,
  });
}

/**
 * Turns a channel's album on or off (`channels:manage`). On makes the album
 * the first time and adds the channel's photos, so the album list re-reads.
 */
export function useSetChannelAlbum() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const refresh = useRefreshAlbums();
  return useMutation({
    mutationKey: ["photo-albums", "channel-album"],
    mutationFn: async (input: { channelId: string; following: boolean }) => {
      const { data, error } = await client.PUT(
        "/v1/albums/channels/{channelId}/album",
        {
          params: { path: { channelId: input.channelId } },
          body: { following: input.following },
        },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: async (data, input) => {
      queryClient.setQueriesData(
        {
          queryKey: [...channelAlbumsKey(chapterId ?? ""), input.channelId],
        },
        data,
      );
      await refresh(data.album?.id);
    },
  });
}

/** What the "Keep a photo album" row draws (#6438). */
export interface ChannelAlbumRowState {
  /**
   * False until the switch is read, and for a channel that can't keep an
   * album (a DM, a group DM, the audit log) unless it already keeps one, so
   * an officer can still turn that one off.
   */
  shown: boolean;
  /** Where the switch is, or where it is going while a change is in flight. */
  following: boolean;
  /** Whether the whole chapter reads the channel, and so sees its album. */
  open: boolean;
  album: { id: string; title: string } | null;
}

/** The row's state from the read and any change in flight. Pure, for both apps. */
export function channelAlbumRowState(
  data: ChannelAlbum | undefined,
  pending: { following: boolean } | null,
): ChannelAlbumRowState {
  return {
    shown: !!data && (data.can_keep || data.following),
    following: pending ? pending.following : data?.following === true,
    open: data?.open === true,
    album: data?.album ?? null,
  };
}

/**
 * The channel settings row for "Keep a photo album" (#6438), the same on web
 * and the phone. `whoCanSee` is the channel's who-can-see answer as the page
 * holds it, so the row reads again when it changes. `set` resolves to the
 * error, or null; each app reports it its own way.
 */
export function useChannelAlbumRow(
  channelId: string,
  whoCanSee?: readonly string[] | null,
) {
  const query = useChannelAlbum(channelId, {
    access: JSON.stringify(whoCanSee ?? null),
  });
  const mutation = useSetChannelAlbum();
  return {
    ...channelAlbumRowState(
      query.data,
      mutation.isPending ? mutation.variables : null,
    ),
    busy: mutation.isPending,
    /** Out for the first time: whether the row shows isn't known yet. */
    coming: onFirstTry(query),
    set: async (next: boolean): Promise<unknown> => {
      try {
        await mutation.mutateAsync({ channelId, following: next });
        return null;
      } catch (error) {
        return error;
      }
    },
  };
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
      // A renamed or deleted album changes what a channel's settings row says.
      queryClient.invalidateQueries({
        queryKey: channelAlbumsKey(chapterId ?? ""),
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
