import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";

/**
 * The Make an album dialog's state and requests (#6462, #6892), shared by
 * web's and the phone's dialogs, which each test only what they draw.
 */
const api = vi.hoisted(() => ({
  files: { data: undefined, isError: false } as {
    data: unknown[] | undefined;
    isError: boolean;
  },
  asked: [] as unknown[],
  create: vi.fn(),
  add: vi.fn(),
}));

vi.mock("./use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat")>()),
  useMessagesAttachments: (...args: unknown[]) => {
    api.asked = args;
    return api.files;
  },
}));
vi.mock("./use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-photo-albums")>()),
  useCreatePhotoAlbum: () => ({ mutateAsync: api.create }),
  useAddAlbumPhotos: () => ({ mutateAsync: api.add }),
}));

import {
  albumMadeForBurst,
  forgetAlbumForBurst,
  rememberAlbumForBurst,
  useMakeAlbumForm,
} from "./use-photo-burst-offer";

const BURST: PhotoBurst = {
  key: "m1",
  messageIds: ["m1", "m2"],
  anchorId: "m2",
  photoCount: 4,
  lastAt: 0,
};

const photo = (id: string, content_type = "image/jpeg") => ({
  id,
  message_id: "m1",
  filename: `${id}.jpg`,
  content_type,
  byte_size: 1,
  width: 4,
  height: 3,
  download_url: `https://files.test/${id}`,
});

beforeEach(() => {
  api.files = {
    data: [
      photo("p1"),
      photo("p2"),
      photo("notes", "application/pdf"),
      photo("p3"),
      photo("p4"),
    ],
    isError: false,
  };
  api.create = vi.fn(async (title: string) => ({ id: "album-1", title }));
  api.add = vi.fn(async () => ({ id: "album-1" }));
  forgetAlbumForBurst(BURST.key);
});

function form(onMade = vi.fn(), tilesShown = 10) {
  const hook = renderHook(() =>
    useMakeAlbumForm({ channelId: "c1", burst: BURST, tilesShown, onMade }),
  );
  return { ...hook, onMade };
}
const type = (
  result: { current: { setTitle: (t: string) => void } },
  t: string,
) => act(() => result.current.setTitle(t));
const press = (result: { current: { submit: () => Promise<void> } }) =>
  act(() => result.current.submit());

describe("the album made for a burst", () => {
  it("is remembered by the burst's key until its photos join it", () => {
    expect(albumMadeForBurst("m1")).toBeNull();
    rememberAlbumForBurst("m1", { id: "album-1", title: "Rush" });
    expect(albumMadeForBurst("m1")).toEqual({ id: "album-1", title: "Rush" });
    // Another burst has none of its own.
    expect(albumMadeForBurst("m9")).toBeNull();
    forgetAlbumForBurst("m1");
    expect(albumMadeForBurst("m1")).toBeNull();
  });
});

describe("useMakeAlbumForm", () => {
  it("reads the burst's own messages and keeps its photos, not its files", () => {
    const { result } = form();
    expect(api.asked).toEqual(["c1", ["m1", "m2"], true]);
    expect(result.current.tiles).toMatchObject({ total: 4, drawn: 4, more: 0 });
    expect(result.current.pressWords).toBe(PHOTOS_COPY.createAlbum);
  });

  it("makes nothing until it has a title", async () => {
    const { result } = form();
    expect(result.current.unmet).toBe(ALBUM_OFFER_WORDS.needsTitle);
    await press(result);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("makes the album, then adds the photos by their attachment ids", async () => {
    const { result, onMade } = form();
    type(result, " Spring formal ");
    expect(result.current.unmet).toBeNull();
    await press(result);
    expect(api.create).toHaveBeenCalledWith("Spring formal");
    expect(api.add).toHaveBeenCalledWith({
      albumId: "album-1",
      chat_attachment_ids: ["p1", "p2", "p3", "p4"],
    });
    expect(onMade).toHaveBeenCalledWith({
      id: "album-1",
      title: "Spring formal",
    });
    expect(albumMadeForBurst(BURST.key)).toBeNull();
  });

  it("says so when the album can't be made, and makes no second one on the next press", async () => {
    api.create = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockImplementation(async (title: string) => ({ id: "album-1", title }));
    const { result, onMade } = form();
    type(result, "Rush");
    await press(result);
    expect(result.current.failure?.line).toContain(PHOTOS_WRITE_FAILED.create);
    expect(api.add).not.toHaveBeenCalled();
    await press(result);
    expect(onMade).toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("tries a failed add again into the same album, even from a dialog opened again", async () => {
    api.add = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ id: "album-1" });
    const first = form();
    type(first.result, "Rush");
    await press(first.result);
    expect(first.result.current.failure?.line).toContain(
      ALBUM_OFFER_WORDS.addFailed,
    );
    expect(first.result.current.made).toBe(true);
    expect(first.result.current.pressWords).toBe(ALBUM_OFFER_WORDS.tryAgain);
    expect(first.onMade).not.toHaveBeenCalled();
    first.unmount();
    // Opened again from the offer, which is still under the burst.
    const again = form();
    expect(again.result.current.title).toBe("Rush");
    await press(again.result);
    expect(again.onMade).toHaveBeenCalledWith({ id: "album-1", title: "Rush" });
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.add).toHaveBeenCalledTimes(2);
  });

  it("sends the first photos of a burst over one add's limit, and counts the rest on the last square", async () => {
    api.files = {
      data: Array.from({ length: ALBUM_ADD_MAX + 3 }, (_, i) => photo(`p${i}`)),
      isError: false,
    };
    const { result } = form(vi.fn(), 5);
    expect(result.current.overLimit).toBe(true);
    expect(result.current.tiles).toMatchObject({
      drawn: 4,
      more: ALBUM_ADD_MAX + 3 - 4,
    });
    type(result, "Rush");
    await press(result);
    expect(api.add.mock.calls[0]?.[0].chat_attachment_ids).toHaveLength(
      ALBUM_ADD_MAX,
    );
  });

  it("holds the shape while the photos are read, and makes nothing when they can't be", async () => {
    api.files = { data: undefined, isError: false };
    const reading = form();
    expect(reading.result.current.tiles).toMatchObject({
      drawn: 4,
      photos: undefined,
    });
    expect(reading.result.current.pending).toBe(true);
    reading.unmount();
    api.files = { data: undefined, isError: true };
    const { result } = form();
    expect(result.current.filesFailed).toBe(true);
    expect(result.current.unmet).toBe(ALBUM_OFFER_WORDS.photosLoadFailedWord);
    type(result, "Rush");
    await press(result);
    expect(api.create).not.toHaveBeenCalled();
  });
});
