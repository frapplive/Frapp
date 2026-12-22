/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AttachmentPickResult } from "./attachment-upload";
import { useStagedPhotos, type NewStagedPhoto } from "./use-staged-photos";

/** An upload that never lands by itself, and hands back the signal it got. */
function waitingUpload() {
  const seen: { signal: AbortSignal | null } = { signal: null };
  const upload: NewStagedPhoto["upload"] = (_onProgress, signal) => {
    seen.signal = signal;
    return new Promise<AttachmentPickResult>(() => {});
  };
  return { seen, photo: { previewUri: "p", width: 1, height: 1, upload } };
}

describe("useStagedPhotos (#8530)", () => {
  it("stops a photo's upload when it is removed, so a link waiting out the limit asks no more", () => {
    const { result } = renderHook(() => useStagedPhotos("chan-1"));
    const first = waitingUpload();
    act(() => result.current.addPhotos([first.photo]));
    expect(first.seen.signal?.aborted).toBe(false);
    const key = result.current.photos[0]!.key;
    act(() => result.current.removePhoto(key));
    expect(first.seen.signal?.aborted).toBe(true);
    expect(result.current.photos).toEqual([]);
  });

  it("stops every upload when the composer moves to another conversation", () => {
    const { result, rerender } = renderHook(
      ({ scope }: { scope: string }) => useStagedPhotos(scope),
      { initialProps: { scope: "chan-1" } },
    );
    const first = waitingUpload();
    act(() => result.current.addPhotos([first.photo]));
    rerender({ scope: "chan-2" });
    expect(first.seen.signal?.aborted).toBe(true);
  });

  it("takes a photo still waiting for its turn out of its pick when it is removed", () => {
    const { result } = renderHook(() => useStagedPhotos("chan-1"));
    const photos = [1, 2, 3, 4].map(() => waitingUpload());
    const cancel = vi.fn();
    act(() =>
      result.current.addPhotos(
        photos.map((one, index) =>
          index === 3 ? { ...one.photo, cancel } : one.photo,
        ),
      ),
    );
    // Three upload at once, so the fourth hasn't started.
    expect(photos[3]!.seen.signal).toBeNull();
    act(() => result.current.removePhoto(result.current.photos[3]!.key));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
