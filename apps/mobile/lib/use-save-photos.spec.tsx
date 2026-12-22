/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setMediaLibraryLoaderForTests } from "./media-library";
import { useSavePhotos } from "./use-save-photos";

/**
 * The hook every Save control uses. What these pin: a refusal the OS won't
 * ask about again offers Settings and says nothing else; saves of different
 * things run side by side, each told once it ends; and a build without the
 * media library draws no control.
 */
const permission = { granted: true, canAskAgain: true };
const library = {
  requestPermissionsAsync: vi.fn(async () => permission),
  saveToLibraryAsync: vi.fn(async () => undefined),
};
const PHOTO = {
  id: "p1",
  url: "https://example.test/p1",
  contentType: "image/jpeg",
};

beforeEach(() => {
  vi.clearAllMocks();
  permission.granted = true;
  permission.canAskAgain = true;
  setMediaLibraryLoaderForTests(() => library);
});

describe("useSavePhotos", () => {
  it("offers Settings when the library was refused for good", async () => {
    permission.granted = false;
    permission.canAskAgain = false;
    const offer = vi.fn();
    const tell = vi.fn();
    const { result } = renderHook(() => useSavePhotos(tell, offer));

    await act(() => result.current.save("p1", [PHOTO]));

    expect(offer).toHaveBeenCalledTimes(1);
    expect(tell).not.toHaveBeenCalled();
    expect(result.current.saving.size).toBe(0);
  });

  it("runs a second save beside the first, each told when it ends", async () => {
    let release: () => void = () => undefined;
    library.saveToLibraryAsync.mockImplementationOnce(
      () => new Promise<undefined>((done) => (release = () => done(undefined))),
    );
    const tell = vi.fn();
    const { result } = renderHook(() => useSavePhotos(tell));

    let slow: Promise<void> = Promise.resolve();
    act(() => {
      slow = result.current.save("album:a", [PHOTO]);
    });
    await act(() => result.current.save("p2", [{ ...PHOTO, id: "p2" }]));
    expect([...result.current.saving]).toEqual(["album:a"]);
    expect(tell).toHaveBeenCalledTimes(1);

    await act(async () => {
      release();
      await slow;
    });
    expect(result.current.saving.size).toBe(0);
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it("tells a save that failed as a failure", async () => {
    library.saveToLibraryAsync.mockRejectedValueOnce(new Error("full"));
    const tell = vi.fn();
    const { result } = renderHook(() => useSavePhotos(tell));
    await act(() => result.current.save("p1", [PHOTO]));
    expect(tell).toHaveBeenCalledWith("Couldn't save.", "failed");
  });

  it("is unavailable on a build without the media library", () => {
    setMediaLibraryLoaderForTests(() => null);
    const { result } = renderHook(() => useSavePhotos(vi.fn()));
    expect(result.current.available).toBe(false);
  });
});
