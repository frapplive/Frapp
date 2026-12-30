"use client";

import { useEffect, useEffectEvent } from "react";
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { statusOf, type components } from "@repo/api-sdk";
import { ALBUM_FIRST_PAGE, ALBUM_NEXT_PAGE } from "@repo/validation";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { onFirstTry } from "./first-try";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** An album on the Photos page (`GET /v1/albums`). */
export type PhotoAlbumSummary = components["schemas"]["PhotoAlbumSummaryDto"];
/**
 * One album with its photos (`GET /v1/albums/{id}`): a page of them from the
 * API, every page read so far from `usePhotoAlbum`. `photo_count` says how
 * many there are.
 */
export type PhotoAlbum = components["schemas"]["PhotoAlbumDto"];
/** A channel photos can be pulled from, and whether it is a locked one. */
export type AlbumSourceChannel = components["schemas"]["AlbumSourceChannelDto"];
/** The point of a cover to hold in view when it is cropped, in percent. */
export type CoverFocus = components["schemas"]["CoverFocusDto"];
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
const photoAlbumKeys = createChapterQueryKeys("photo-albums");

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

/**
 * How often an album page left open is read again: its photos' links last an
 * hour, and one scrolled to after that would never load.
 */
const LINKS_READ_AGAIN_MS = 45 * 60_000;

/** What the albums are kept under. */
export const photoAlbumsKey = (chapterId: string) =>
  photoAlbumKeys.list(chapterId);

/** The read usePhotoAlbums makes, for a screen that loads it ahead (#7607). */
export function photoAlbumsQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: photoAlbumsKey(chapterId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/albums", { signal });
      if (error) throw error;
      return data;
    },
    // Signed URLs live an hour; re-read well before that.
    staleTime: 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** An album in the cache: its pages, the first of which holds its facts. */
type AlbumPages = InfiniteData<PhotoAlbum, string | null>;

/**
 * The read usePhotoAlbum makes, for a tile that loads it ahead (#7607). The
 * first page is a screen or two; the ones after it are long, because an
 * album read again reads every page it holds again, and one a channel keeps
 * can hold thousands.
 */
export function photoAlbumQuery(
  client: FrappClient,
  chapterId: string | null,
  albumId: string,
) {
  return infiniteQueryOptions({
    queryKey: photoAlbumKeys.detail(chapterId ?? "", albumId),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await client.GET("/v1/albums/{id}", {
        params: {
          path: { id: albumId },
          query: pageParam
            ? { after: pageParam, limit: ALBUM_NEXT_PAGE }
            : { limit: ALBUM_FIRST_PAGE },
        },
        signal,
      });
      if (error) throw error;
      return data;
    },
    getNextPageParam: (last) => last.next_after ?? null,
    staleTime: 60_000,
  });
}

/** The album its pages make: the first one's facts, with every page's photos. */
export function wholeAlbum(data: AlbumPages): PhotoAlbum {
  const [first] = data.pages;
  // A cached album always has its first page.
  if (data.pages.length < 2) return first!;
  return {
    ...first!,
    photos: data.pages.flatMap((page) => page.photos),
    next_after: data.pages[data.pages.length - 1]!.next_after,
  };
}

/**
 * The pages after a write that kept every photo where it was (a rename, a
 * cover) or took one out: the new facts, over the photos already read, so a
 * member far down a long album stays where they are.
 */
export function albumAfterEdit(
  held: AlbumPages | undefined,
  answered: PhotoAlbum,
  removedPhotoId?: string,
): AlbumPages {
  if (!held) return { pages: [answered], pageParams: [null] };
  return {
    ...held,
    pages: held.pages.map((page, at) => ({
      ...(at === 0 ? answered : page),
      photos: removedPhotoId
        ? page.photos.filter((photo) => photo.id !== removedPhotoId)
        : page.photos,
      next_after: page.next_after,
    })),
  };
}

/** The chapter's albums, newest first. Any member reads them. */
export function usePhotoAlbums(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...photoAlbumsQuery(client, chapterId),
    refetchInterval: LINKS_READ_AGAIN_MS,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * An album as Photos lists it, where that was read: its name stands when the
 * album's own read fails.
 */
export function useListedAlbum(
  albumId: string | null | undefined,
): PhotoAlbumSummary | undefined {
  return usePhotoAlbums({ enabled: false }).data?.find(
    (album) => album.id === albumId,
  );
}

/**
 * An album as Photos lists it, to open on while its photos are read: its
 * name, its cover and how many photos it has, and none of them yet.
 */
export function albumFromList(listed: PhotoAlbumSummary): PhotoAlbum {
  return {
    ...listed,
    cover_chosen: false,
    can_limit: false,
    first_posted_at: null,
    last_posted_at: null,
    contributors: { user_ids: [], count: 0 },
    photos: [],
    next_after: listed.photo_count > 0 ? "" : null,
  };
}

/**
 * One album, with the photos read so far: in the order they were added, or
 * newest first in one a channel keeps. `fetchNextPage` reads more. Opened
 * from Photos, it is there at once as that listed it (`albumFromList`).
 */
export function usePhotoAlbum(
  albumId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const listed = useListedAlbum(albumId);
  return useInfiniteQuery({
    ...photoAlbumQuery(client, chapterId, albumId ?? ""),
    refetchInterval: LINKS_READ_AGAIN_MS,
    placeholderData: listed && {
      pages: [albumFromList(listed)],
      pageParams: [null],
    },
    select: wholeAlbum,
    enabled: (options?.enabled ?? true) && !!chapterId && !!albumId,
  });
}

/** An album being read a page at a time (`usePhotoAlbum`). */
export type AlbumRead = Pick<
  ReturnType<typeof usePhotoAlbum>,
  | "data"
  | "dataUpdatedAt"
  | "hasNextPage"
  | "isFetchingNextPage"
  | "isFetchNextPageError"
  | "error"
  | "fetchNextPage"
>;

/** How many photos an album is drawn with: all of it, read so far or not. */
export function albumLength(
  album: Pick<PhotoAlbum, "photo_count" | "photos" | "next_after">,
): number {
  const read = album.photos.length;
  return album.next_after === null ? read : Math.max(album.photo_count, read);
}

/**
 * Reads an album's next page as the member comes near it: `place` is the
 * place after the last photo they are about to see. One that fails is told to
 * `failed`, and asked for again as they move on, never by itself. One a
 * write dropped (`useKeepAlbumAnswer`) is asked for again once its answer is in.
 */
export function useAlbumReadTo(
  {
    data,
    dataUpdatedAt,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  }: AlbumRead,
  place: number,
  failed: (error: unknown) => void,
): void {
  const read = data?.photos.length ?? 0;
  const readMore = useEffectEvent(async () => {
    if (!hasNextPage || isFetchingNextPage) return;
    const next = await fetchNextPage();
    if (next.isFetchNextPageError) failed(next.error);
  });
  useEffect(() => {
    if (place > read) void readMore();
  }, [place, read, dataUpdatedAt]);
}

/**
 * Every photo of an album, with the pages not read yet read first: to save
 * them all. Throws when one of those can't be.
 */
export async function everyAlbumPhoto({
  data,
  hasNextPage,
  fetchNextPage,
}: AlbumRead): Promise<AlbumPhoto[]> {
  let read = { data, hasNextPage };
  while (read.hasNextPage) {
    const next = await fetchNextPage();
    if (next.error) throw next.error;
    read = next;
  }
  return read.data?.photos ?? [];
}

/** The channels photos can be pulled from: every one the member reads. */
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
  const refreshChannels = useRefreshChannelList();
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
      refreshChannels();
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

/**
 * Re-read the channel list, which says which album each channel keeps and who
 * the channel is for. Nothing waits for it.
 */
function useRefreshChannelList() {
  const queryClient = useQueryClient();
  return () =>
    void queryClient.invalidateQueries({
      queryKey: CHANNEL_LIST_KEY,
      exact: true,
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

/**
 * Puts a write's answer in the album as it is held. A read of it still on its
 * way is dropped first, in the same step: it was asked before the write, and
 * would land over the answer.
 */
function useKeepAlbumAnswer() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return (
    answered: PhotoAlbum,
    next: (held: AlbumPages | undefined) => AlbumPages,
  ) => {
    const queryKey = photoAlbumKeys.detail(chapterId ?? "", answered.id);
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<AlbumPages>(queryKey, next);
  };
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
  const keep = useKeepAlbumAnswer();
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
      /** Where to hold the cover; it goes with `cover_photo_id`. */
      cover_focus?: CoverFocus;
    }) => {
      const { data, error } = await client.PATCH("/v1/albums/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (album) => {
      keep(album, (held) => albumAfterEdit(held, album));
      return refresh();
    },
  });
}

/** Delete an album and the photos uploaded into it. Chat's stay in chat. */
export function useDeletePhotoAlbum() {
  const client = useFrappClient();
  const refresh = useRefreshAlbums();
  const refreshChannels = useRefreshChannelList();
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
    onSuccess: () => {
      refreshChannels();
      return refresh();
    },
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
  const keep = useKeepAlbumAnswer();
  const refresh = useRefreshAlbums();
  const refreshChannels = useRefreshChannelList();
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
      // From the start again: the answer has the new photos in their place.
      keep(album, () => ({ pages: [album], pageParams: [null] }));
      return refresh();
    },
    // Who sees it changed while the member was picking: that is on the album,
    // on the channels they picked from, and on the channel a burst was sent in.
    onError: (error, { albumId }) => {
      if (statusOf(error) !== 409) return;
      refreshChannels();
      return Promise.all([
        refresh(albumId),
        queryClient.invalidateQueries({
          queryKey: channelsKey(chapterId ?? ""),
        }),
      ]);
    },
  });
}

/** Remove a photo from an album: its creator, or `albums:manage`. */
export function useRemoveAlbumPhoto() {
  const client = useFrappClient();
  const keep = useKeepAlbumAnswer();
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
    onSuccess: (album, { photoId }) => {
      keep(album, (held) => albumAfterEdit(held, album, photoId));
      return refresh();
    },
  });
}
