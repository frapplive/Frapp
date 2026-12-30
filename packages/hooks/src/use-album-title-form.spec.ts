/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMPOSER_CARD_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import {
  albumTitleKey,
  albumTitleWords,
  useAlbumTitleForm,
  type AlbumTitleAsk,
} from "./use-album-title-form";

/** New album and Rename, for web and the phone. */
const NEW: AlbumTitleAsk = { kind: "create" };
const RENAME: AlbumTitleAsk = {
  kind: "rename",
  album: { id: "a", title: "Spring formal" },
};
const create = vi.fn();
const update = vi.fn();
const errorToast = vi.fn();
const onClose = vi.fn();
const onCreated = vi.fn();
const open = (ask: AlbumTitleAsk) =>
  renderHook(() =>
    useAlbumTitleForm({
      ask,
      onClose,
      onCreated,
      create: { mutateAsync: create } as never,
      update: { mutateAsync: update } as never,
      errorToast,
    }),
  );
const held = () => {
  let answer!: (value?: unknown) => void;
  let refuse!: (error: unknown) => void;
  const write = new Promise((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { write, answer, refuse };
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("the album title's words", () => {
  it("are New album's or Rename's, with a key for each opening", () => {
    expect(albumTitleWords(NEW)).toEqual({
      title: PHOTOS_COPY.newAlbum,
      commit: PHOTOS_COPY.createAlbum,
      placeholder: PHOTOS_COPY.titlePlaceholder,
    });
    expect(albumTitleWords(RENAME)).toEqual({
      title: PHOTOS_COPY.rename,
      commit: PHOTOS_COPY.rename,
      placeholder: undefined,
    });
    expect(albumTitleKey(NEW)).not.toBe(albumTitleKey(RENAME));
  });
});

describe("useAlbumTitleForm", () => {
  it("makes one album however fast it is pressed, and opens it", async () => {
    const { write, answer } = held();
    create.mockReturnValue(write);
    const { result } = open(NEW);
    act(() => result.current.setTitle("  Rush week "));
    act(() => {
      result.current.save();
      result.current.save();
    });
    expect(create.mock.calls).toEqual([["Rush week"]]);
    expect(result.current.pending).toBe(true);
    await act(async () => answer({ id: "new" }));
    expect(onCreated).toHaveBeenCalledWith({ id: "new" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("waits for a title, then for a new one", async () => {
    const made = open(NEW);
    act(() => made.result.current.setTitle("   "));
    expect(made.result.current.unmet).toBe(PHOTOS_COPY.albumTitle);
    act(() => made.result.current.save());
    expect(create).not.toHaveBeenCalled();

    const { result } = open(RENAME);
    expect(result.current.title).toBe("Spring formal");
    expect(result.current.unmet).toBe(COMPOSER_CARD_WORDS.unchanged);
    act(() => result.current.setTitle("Spring formal  "));
    act(() => result.current.save());
    expect(update).not.toHaveBeenCalled();

    act(() => result.current.setTitle("Spring formal 2026"));
    expect(result.current.unmet).toBeNull();
    await act(async () => result.current.save());
    expect(update).toHaveBeenCalledWith({
      id: "a",
      title: "Spring formal 2026",
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("says a refused title under the field until it is changed", async () => {
    update.mockRejectedValue({
      statusCode: 409,
      message: "That title is taken",
    });
    const { result } = open(RENAME);
    act(() => result.current.setTitle("Homecoming"));
    await act(async () => result.current.save());
    expect(result.current.error).toBe("That title is taken");
    expect(result.current.failure).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    act(() => result.current.setTitle("Homecoming 2026"));
    expect(result.current.error).toBeNull();
  });

  it("leaves what trying again can fix to the toast, and can be sent again", async () => {
    create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    create.mockResolvedValueOnce({ id: "new" });
    const { result } = open(NEW);
    act(() => result.current.setTitle("Homecoming"));
    await act(async () => result.current.save());
    expect(result.current.error).toBeNull();
    expect(result.current.failure?.line).toContain(PHOTOS_WRITE_FAILED.create);
    expect(result.current.failure?.retry).toBe(true);
    await act(async () => result.current.save());
    expect(result.current.failure).toBeNull();
    expect(onCreated).toHaveBeenCalledOnce();
  });

  it("cancelled while it sends, it opens and closes nothing, and says a failure", async () => {
    const first = held();
    create.mockReturnValueOnce(first.write);
    const made = open(NEW);
    act(() => made.result.current.setTitle("Homecoming"));
    act(() => made.result.current.save());
    made.unmount();
    await act(async () => first.answer({ id: "new" }));
    expect(onCreated).not.toHaveBeenCalled();

    const second = held();
    create.mockReturnValueOnce(second.write);
    const lost = open(NEW);
    act(() => lost.result.current.setTitle("Homecoming"));
    act(() => lost.result.current.save());
    lost.unmount();
    await act(async () => second.refuse(new TypeError("Failed to fetch")));
    expect(errorToast.mock.lastCall![0].line).toContain(
      PHOTOS_WRITE_FAILED.create,
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
