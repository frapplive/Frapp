import { act, renderHook, waitFor } from "@testing-library/react";
import { ALBUM_FIRST_PAGE, ALBUM_NEXT_PAGE } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  albumAfterEdit,
  albumFromList,
  albumLength,
  channelAlbumRowState,
  everyAlbumPhoto,
  photoAlbumQuery,
  photoAlbumsQuery,
  useAddAlbumPhotos,
  useAlbumReadTo,
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  wholeAlbum,
  type AlbumPhoto,
  type PhotoAlbum,
  type PhotoAlbumSummary,
} from "./use-photo-albums";
import type { FrappClient } from "./use-frapp-client";

const read = (
  over: Partial<{ open: boolean; can_keep: boolean; following: boolean }> = {},
) => ({
  channel_id: "c1",
  open: true,
  can_keep: true,
  following: false,
  album: null,
  ...over,
});

describe("channelAlbumRowState (#6438)", () => {
  it("shows nothing until the switch is read", () => {
    expect(channelAlbumRowState(undefined, null).shown).toBe(false);
  });

  it("offers the switch on a channel the whole chapter can see", () => {
    expect(channelAlbumRowState(read(), null)).toMatchObject({
      shown: true,
      following: false,
    });
  });

  it("offers the switch on a private channel too (#6439 A)", () => {
    expect(channelAlbumRowState(read({ open: false }), null)).toMatchObject({
      shown: true,
      open: false,
    });
  });

  it("offers nothing on a channel that can't keep an album", () => {
    expect(
      channelAlbumRowState(read({ open: false, can_keep: false }), null).shown,
    ).toBe(false);
  });

  it("keeps the row on one that still keeps an album, so it can be turned off", () => {
    expect(
      channelAlbumRowState(
        read({ open: false, can_keep: false, following: true }),
        null,
      ),
    ).toMatchObject({ shown: true, following: true });
  });

  it("shows where the switch is going while a change is in flight", () => {
    expect(channelAlbumRowState(read(), { following: true }).following).toBe(
      true,
    );
    expect(
      channelAlbumRowState(read({ following: true }), { following: false })
        .following,
    ).toBe(false);
  });
});

const photo = (id: string): AlbumPhoto => ({
  id,
  url: `https://files.test/${id}`,
  preview_url: null,
  width: 4,
  height: 3,
  thumbhash: null,
  source: "chat",
  added_by: "u1",
  channel_id: "c1",
  message_id: "m1",
  created_at: "2026-10-10T18:00:00.000Z",
});
const photos = (...ids: string[]) => ids.map(photo);

const listed = (over: Partial<PhotoAlbumSummary> = {}): PhotoAlbumSummary => ({
  id: "album-1",
  title: "Spring formal",
  photo_count: 6,
  cover: photo("p1"),
  cover_photo_id: "p1",
  cover_focus: { x: 50, y: 20 },
  cover_first: true,
  limited_to: null,
  created_by: "u1",
  can_edit: true,
  created_at: "2026-10-10T18:00:00.000Z",
  updated_at: "2026-10-10T18:00:00.000Z",
  ...over,
});
const album = (over: Partial<PhotoAlbum> = {}): PhotoAlbum => ({
  ...listed(),
  cover_chosen: false,
  can_limit: false,
  first_posted_at: "2026-10-10T18:00:00.000Z",
  last_posted_at: "2026-10-12T18:00:00.000Z",
  contributors: { user_ids: ["u1"], count: 1 },
  photos: [],
  next_after: null,
  ...over,
});
const ids = (read: Pick<PhotoAlbum, "photos"> | undefined) =>
  read?.photos.map(({ id }) => id);

/** Six photos read two at a time, as the cache holds them. */
const threePages = () => ({
  pages: [
    album({ photos: photos("p1", "p2"), next_after: "p2" }),
    album({ photos: photos("p3", "p4"), next_after: "p4" }),
    album({ photos: photos("p5", "p6"), next_after: null }),
  ],
  pageParams: [null, "p2", "p4"],
});

describe("wholeAlbum", () => {
  it("is the album as read when there is one page of it", () => {
    const only = album({ photos: photos("p1", "p2"), next_after: "p2" });
    expect(wholeAlbum({ pages: [only], pageParams: [null] })).toBe(only);
  });

  it("puts every page's photos in order under the first page's facts", () => {
    const held = threePages();
    held.pages[0]!.title = "Renamed";
    const whole = wholeAlbum(held);
    expect(whole.title).toBe("Renamed");
    expect(ids(whole)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    // Whether there is more is the last page's to say, not the first's.
    expect(whole.next_after).toBeNull();
    expect(
      wholeAlbum({ pages: held.pages.slice(0, 2), pageParams: [null, "p2"] })
        .next_after,
    ).toBe("p4");
  });
});

describe("albumAfterEdit", () => {
  // The API answers an edit with a first page of its own size.
  const answered = album({
    title: "Winter formal",
    photo_count: 5,
    photos: photos("p1", "p2", "p3"),
    next_after: "p3",
  });

  it("renames an album and keeps every page read of it", () => {
    const held = threePages();
    const after = albumAfterEdit(held, answered);
    expect(wholeAlbum(after)).toMatchObject({
      title: "Winter formal",
      photo_count: 5,
      next_after: null,
    });
    expect(after.pages.map(ids)).toEqual(held.pages.map(ids));
    expect(after.pages.map((page) => page.next_after)).toEqual([
      "p2",
      "p4",
      null,
    ]);
    expect(after.pageParams).toEqual(held.pageParams);
  });

  it("takes a removed photo out of whichever page holds it", () => {
    expect(albumAfterEdit(threePages(), answered, "p4").pages.map(ids)).toEqual(
      [["p1", "p2"], ["p3"], ["p5", "p6"]],
    );
  });

  it("holds the answer alone when the album wasn't read", () => {
    expect(albumAfterEdit(undefined, answered)).toEqual({
      pages: [answered],
      pageParams: [null],
    });
  });
});

describe("albumLength", () => {
  it("is every photo of the album while some aren't read", () => {
    expect(
      albumLength(
        album({
          photo_count: 2432,
          photos: photos("p1", "p2"),
          next_after: "p2",
        }),
      ),
    ).toBe(2432);
  });

  it("is what was read once that is all of it, whatever the count said", () => {
    const all = album({ photo_count: 6, photos: photos("p1", "p2") });
    expect(albumLength(all)).toBe(2);
  });

  it("is never less than what was read", () => {
    const grown = { photos: photos("p1", "p2", "p3"), next_after: "p3" };
    expect(albumLength(album({ photo_count: 2, ...grown }))).toBe(3);
  });
});

describe("albumFromList", () => {
  it("is the album's name, cover and length, with no photo read yet", () => {
    const from = albumFromList(listed());
    expect(from).toMatchObject(listed());
    expect(from.photos).toEqual([]);
    expect(albumLength(from)).toBe(6);
  });

  it("is empty for an album with nothing in it, not one still to read", () => {
    const from = albumFromList(listed({ photo_count: 0, cover: null }));
    expect(from.next_after).toBeNull();
    expect(albumLength(from)).toBe(0);
  });
});

/** `GET /v1/albums/{id}` over an album of `total` photos, `size` to a page. */
function albumServer(total = 6, size = 2) {
  const all = Array.from({ length: total }, (_, i) => photo(`p${i + 1}`));
  type Asked = { params: { query: { after?: string; limit: number } } };
  const GET = vi.fn(
    async (
      _path: string,
      { params }: Asked,
    ): Promise<{ data?: PhotoAlbum; error?: unknown }> => {
      const { after } = params.query;
      const start = all.findIndex(({ id }) => id === after) + 1;
      const page = all.slice(start, start + size);
      return {
        data: album({
          photo_count: total,
          photos: page,
          next_after: start + size < total ? page.at(-1)!.id : null,
        }),
      };
    },
  );
  return {
    GET,
    asked: () => GET.mock.calls.map(([, { params }]) => params.query.after),
    failNext: () => GET.mockResolvedValueOnce({ error: DOWN }),
    /** Holds the next answer back until it is told to land. */
    holdNext: () => {
      const answer = GET.getMockImplementation()!;
      let land = () => {};
      const held = new Promise<void>((resolve) => {
        land = resolve;
      });
      GET.mockImplementationOnce(async (path, asked) => {
        await held;
        return answer(path, asked);
      });
      return { land: () => land() };
    },
  };
}
const DOWN = { statusCode: 500, message: "down" };
const KEY = photoAlbumQuery({} as FrappClient, "ch-1", "album-1").queryKey;
const LIST_KEY = photoAlbumsQuery({} as FrappClient, "ch-1").queryKey;

let queryClient: ReturnType<typeof createTestQueryClient>;
beforeEach(() => {
  queryClient = createTestQueryClient();
});
const wrapperFor = (client: object) =>
  createHookWrapper({ client, queryClient, chapterId: "ch-1" });

/** Long enough for a read that shouldn't be made to have been. */
const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

describe("usePhotoAlbum", () => {
  const open = (client: object, id = "album-1") =>
    renderHook(() => usePhotoAlbum(id), { wrapper: wrapperFor(client) });

  it("is there at once as Photos listed it, then with its photos", async () => {
    queryClient.setQueryData(LIST_KEY, [listed({ id: "album-9" }), listed()]);
    const { result } = open(albumServer());
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toEqual(albumFromList(listed()));
    await waitFor(() => expect(ids(result.current.data)).toEqual(["p1", "p2"]));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("has nothing to open on for an album Photos hasn't listed", () => {
    queryClient.setQueryData(LIST_KEY, [listed()]);
    const { result } = open(albumServer(), "album-9");
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });

  it("asks for a screen or two first, then a long page after the last photo", async () => {
    const server = albumServer();
    const { result } = open(server);
    await waitFor(() => expect(ids(result.current.data)).toEqual(["p1", "p2"]));
    await act(() => result.current.fetchNextPage());
    await waitFor(() =>
      expect(ids(result.current.data)).toEqual(["p1", "p2", "p3", "p4"]),
    );
    expect(server.GET.mock.calls.map(([, { params }]) => params)).toEqual([
      { path: { id: "album-1" }, query: { limit: ALBUM_FIRST_PAGE } },
      {
        path: { id: "album-1" },
        query: { after: "p2", limit: ALBUM_NEXT_PAGE },
      },
    ]);
  });
});

describe("useAlbumReadTo", () => {
  const read = (server: ReturnType<typeof albumServer>, from = 0) => {
    const failed = vi.fn();
    const hook = renderHook(
      ({ place }) => {
        const album = usePhotoAlbum("album-1");
        useAlbumReadTo(album, place, failed);
        return album;
      },
      { initialProps: { place: from }, wrapper: wrapperFor(server) },
    );
    return { ...hook, failed, to: (place: number) => hook.rerender({ place }) };
  };

  it("reads the next page only once the place passes what is read", async () => {
    const server = albumServer();
    const { result, to } = read(server, 2);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(2));
    await settle();
    expect(server.asked()).toEqual([undefined]);
    to(3);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(4));
    await settle();
    expect(server.asked()).toEqual([undefined, "p2"]);
  });

  it("keeps reading until the place is reached, and no further", async () => {
    const server = albumServer(10);
    const { result } = read(server, 7);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(8));
    await settle();
    expect(server.asked()).toEqual([undefined, "p2", "p4", "p6"]);
  });

  it("stops at the album's end", async () => {
    const server = albumServer(3);
    const { result } = read(server, 50);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(3));
    await settle();
    expect(server.asked()).toEqual([undefined, "p2"]);
  });

  it("says a page that failed once, and asks again only as the member moves on", async () => {
    const server = albumServer();
    const { result, failed, to } = read(server);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(2));
    server.failNext();
    to(3);
    await waitFor(() => expect(failed).toHaveBeenCalledWith(DOWN));
    await settle();
    expect(failed).toHaveBeenCalledOnce();
    expect(server.asked()).toEqual([undefined, "p2"]);
    // What was read stays, and the next move reads on.
    expect(ids(result.current.data)).toEqual(["p1", "p2"]);
    to(4);
    await waitFor(() => expect(ids(result.current.data)).toHaveLength(4));
    expect(failed).toHaveBeenCalledOnce();
  });
});

describe("everyAlbumPhoto", () => {
  const open = async (server: ReturnType<typeof albumServer>) => {
    const { result } = renderHook(() => usePhotoAlbum("album-1"), {
      wrapper: wrapperFor(server),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    return result;
  };

  it("reads the pages not read yet, and gives every photo in order", async () => {
    const server = albumServer(5);
    const result = await open(server);
    const every = await act(() => everyAlbumPhoto(result.current));
    expect(every.map(({ id }) => id)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    expect(server.asked()).toEqual([undefined, "p2", "p4"]);
  });

  it("asks for nothing when all of it is read", async () => {
    const server = albumServer(2);
    const result = await open(server);
    const every = await act(() => everyAlbumPhoto(result.current));
    expect(every).toHaveLength(2);
    expect(server.GET).toHaveBeenCalledOnce();
  });

  it("throws when a page can't be read, instead of giving part of them", async () => {
    const server = albumServer(6);
    const result = await open(server);
    server.failNext();
    await act(() => expect(everyAlbumPhoto(result.current)).rejects.toBe(DOWN));
    expect(server.asked()).toEqual([undefined, "p2"]);
  });
});

describe("a write to an album read a page at a time", () => {
  const cached = () => queryClient.getQueryData(KEY);
  const readAgain = () => queryClient.getQueryState(KEY)?.isInvalidated;

  beforeEach(() => {
    queryClient.setQueryData(KEY, threePages());
  });

  it("keeps a member's place in it over a rename and a removed photo", async () => {
    const answered = album({ title: "Winter formal", photo_count: 5 });
    const wrapper = wrapperFor({
      PATCH: async () => ({ data: answered }),
      DELETE: async () => ({ data: answered }),
    });
    const { result } = renderHook(
      () => ({ update: useUpdatePhotoAlbum(), remove: useRemoveAlbumPhoto() }),
      { wrapper },
    );
    await act(() =>
      result.current.update.mutateAsync({
        id: "album-1",
        title: "Winter formal",
      }),
    );
    expect(wholeAlbum(cached()!).title).toBe("Winter formal");
    expect(ids(wholeAlbum(cached()!))).toHaveLength(6);
    await act(() =>
      result.current.remove.mutateAsync({ albumId: "album-1", photoId: "p3" }),
    );
    expect(ids(wholeAlbum(cached()!))).toEqual(["p1", "p2", "p4", "p5", "p6"]);
  });

  it("starts it over from the answer once photos are added", async () => {
    const answered = album({ photos: photos("p1", "p7"), next_after: "p7" });
    const POST = vi.fn(async () => ({ data: answered }));
    const { result } = renderHook(() => useAddAlbumPhotos(), {
      wrapper: wrapperFor({ POST }),
    });
    await act(() =>
      result.current.mutateAsync({
        albumId: "album-1",
        chat_attachment_ids: ["p7"],
        limited_to_channel_id: "c1",
      }),
    );
    expect(POST).toHaveBeenCalledWith("/v1/albums/{id}/photos", {
      params: { path: { id: "album-1" } },
      body: { chat_attachment_ids: ["p7"], limited_to_channel_id: "c1" },
    });
    expect(cached()).toEqual({ pages: [answered], pageParams: [null] });
  });

  it.each([
    [
      "a rename",
      () => {
        const update = useUpdatePhotoAlbum();
        return () => update.mutateAsync({ id: "album-1", title: "Winter" });
      },
      ["p1", "p2", "p3", "p4"],
    ],
    [
      "a removed photo",
      () => {
        const remove = useRemoveAlbumPhoto();
        return () => remove.mutateAsync({ albumId: "album-1", photoId: "p1" });
      },
      ["p2", "p3", "p4"],
    ],
  ])(
    "keeps %s made while the next page is on its way, then reads that page",
    async (_, useWrite, after) => {
      queryClient.clear();
      const server = albumServer(4);
      const answered = album({ title: "Winter", photo_count: after.length });
      const write = async () => ({ data: answered });
      const { result, rerender } = renderHook(
        ({ place }) => {
          const read = usePhotoAlbum("album-1");
          useAlbumReadTo(read, place, vi.fn());
          return { read, write: useWrite() };
        },
        {
          initialProps: { place: 0 },
          wrapper: wrapperFor({ ...server, PATCH: write, DELETE: write }),
        },
      );
      await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
      const stale = server.holdNext();
      rerender({ place: 3 });
      await waitFor(() => expect(server.asked()).toHaveLength(2));
      await act(() => result.current.write());
      await act(async () => stale.land());
      await waitFor(() => expect(ids(result.current.read.data)).toEqual(after));
      expect(result.current.read.data?.title).toBe("Winter");
      expect(server.asked()).toEqual([undefined, "p2", "p2"]);
    },
  );

  it("reads who sees the album and the channels again when an add meets a change to them", async () => {
    // The channels photos are picked from, and the list chat reads.
    const lists = [["photo-albums", "ch-1", "channels"], CHANNEL_LIST_KEY];
    for (const key of lists) queryClient.setQueryData(key, []);
    const channelsAgain = () =>
      lists.map((key) => queryClient.getQueryState(key)?.isInvalidated);
    const add = async (statusCode: number) => {
      const { result } = renderHook(() => useAddAlbumPhotos(), {
        wrapper: wrapperFor({
          POST: async () => ({ error: { statusCode, message: "no" } }),
        }),
      });
      await act(() =>
        expect(
          result.current.mutateAsync({ albumId: "album-1" }),
        ).rejects.toMatchObject({ statusCode }),
      );
    };
    await add(500);
    expect([readAgain(), channelsAgain()]).toEqual([false, [false, false]]);
    await add(409);
    expect([readAgain(), channelsAgain()]).toEqual([true, [true, true]]);
    // What was read stays on screen while it is.
    expect(ids(wholeAlbum(cached()!))).toHaveLength(6);
  });
});
