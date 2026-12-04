/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setMediaLibraryLoaderForTests } from "./media-library";
import { useSavePhotos } from "./use-save-photos";

/**
 * The hook every Save control uses. What these pin: a refusal the OS won't
 * ask about again offers Settings; saves of different things run side by
 * side, each with its own line; and a build without the media library draws
 * no control.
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
    const { result } = renderHook(() => useSavePhotos(offer));

    await act(() => result.current.save("p1", [PHOTO]));

    expect(offer).toHaveBeenCalledTimes(1);
    expect(result.current.stateFor("p1")).toBeNull();
  });

  it("runs a second save beside the first, each with its own line", async () => {
    let release: () => void = () => undefined;
    library.saveToLibraryAsync.mockImplementationOnce(
      () => new Promise<undefined>((done) => (release = () => done(undefined))),
    );
    const { result } = renderHook(() => useSavePhotos(vi.fn()));

    let slow: Promise<void> = Promise.resolve();
    act(() => {
      slow = result.current.save("album:a", [PHOTO]);
    });
    await act(() => result.current.save("p2", [{ ...PHOTO, id: "p2" }]));
    expect(result.current.stateFor("album:a")?.status).toBe("saving");
    expect(result.current.stateFor("p2")?.status).toBe("saved");

    await act(async () => {
      release();
      await slow;
    });
    expect(result.current.stateFor("album:a")?.status).toBe("saved");
  });

  it("is unavailable on a build without the media library", () => {
    setMediaLibraryLoaderForTests(() => null);
    const { result } = renderHook(() => useSavePhotos());
    expect(result.current.available).toBe(false);
  });
});
