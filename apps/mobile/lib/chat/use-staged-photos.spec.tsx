/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickedPhoto } from "@/test/picked-photo";
import type { AttachmentPickResult } from "./attachment-upload";
import { dropAllStagedPhotos } from "./staged-photos";
import { useStagedPhotos, type NewStagedPhoto } from "./use-staged-photos";

const member = vi.hoisted(() => ({ userId: "member-a" as string | null }));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: member.userId }),
}));

beforeEach(() => {
  member.userId = "member-a";
  dropAllStagedPhotos();
});

/** An upload that lands only once it is stopped, and hands back its signal. */
function waitingUpload() {
  const seen: { signal: AbortSignal | null } = { signal: null };
  const upload: NewStagedPhoto["upload"] = (_onProgress, signal) => {
    seen.signal = signal;
    return new Promise<AttachmentPickResult>((resolve) =>
      signal.addEventListener("abort", () => resolve({ status: "cancelled" })),
    );
  };
  return { seen, photo: { ...pickedPhoto(), upload } };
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

  it("keeps a conversation's photos going up while the composer is on another (#8182)", () => {
    const { result, rerender } = renderHook(
      ({ scope }: { scope: string }) => useStagedPhotos(scope),
      { initialProps: { scope: "chan-1" } },
    );
    const first = waitingUpload();
    act(() => result.current.addPhotos([first.photo]));
    rerender({ scope: "chan-2" });
    expect(result.current.photos).toEqual([]);
    expect(first.seen.signal?.aborted).toBe(false);
    rerender({ scope: "chan-1" });
    expect(result.current.photos).toMatchObject([{ status: "uploading" }]);
  });

  it("shows the next member on this phone none of the last one's photos (#8182)", () => {
    const { result, rerender } = renderHook(() => useStagedPhotos("chan-1"));
    act(() => result.current.addPhotos([waitingUpload().photo]));
    expect(result.current.photos).toHaveLength(1);
    member.userId = "member-b";
    rerender();
    expect(result.current.photos).toEqual([]);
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
