/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { failingOnline } from "@repo/chat-core/test/staged-file";
import { COMPOSER_WORDS } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AttachmentPickResult } from "@/lib/chat/attachment-upload";
import { pickedPhoto } from "@/test/picked-photo";
import {
  dropAllStagedPhotos,
  stagedPhotosEra,
  stagedPhotosIn,
  stagePhotos,
} from "@/lib/chat/staged-photos";
import { usePhotoNotices } from "./photo-notices";

const toasts = vi.hoisted(() => ({
  nextId: 1,
  showing: null as null | { id: number; line: string; retry?: () => void },
  said: [] as string[],
}));
vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: ({ line, retry }: { line: string; retry?: () => void }) => {
    const id = toasts.nextId++;
    toasts.showing = { id, line, retry };
    toasts.said.push(line);
    return id;
  },
  dismissToast: (id: number) => {
    if (toasts.showing?.id !== id) return false;
    toasts.showing = null;
    return true;
  },
}));

const SCOPE = "member-a|general";
const FAILED: AttachmentPickResult = {
  status: "refused",
  reason: "Couldn't upload.",
  retryable: true,
};
const REFUSED: AttachmentPickResult = {
  status: "refused",
  reason: "Chat takes photos.",
  retryable: false,
};

/** Stages photos that settle as given; the last answer holds for retries. */
const stage = (...results: AttachmentPickResult[]) =>
  stageIn(SCOPE, ...results);
async function stageIn(scope: string, ...results: AttachmentPickResult[]) {
  const uploads = results.map((result) => vi.fn(async () => result));
  await act(() =>
    failingOnline(async () =>
      stagePhotos(
        scope,
        uploads.map((upload) => ({ ...pickedPhoto(), upload })),
        stagedPhotosEra(),
      ),
    ),
  );
  return uploads;
}

beforeEach(() => {
  dropAllStagedPhotos();
  toasts.showing = null;
  toasts.said = [];
});

describe("usePhotoNotices (#8544, #8182)", () => {
  it("says a photo that failed with no composer open, and Try again sends it from there", async () => {
    renderHook(() => usePhotoNotices());
    const [upload] = await stage(FAILED);
    expect(toasts.said).toEqual([COMPOSER_WORDS.photosFailed(1)]);
    upload!.mockResolvedValue({
      status: "attached",
      attachment: {
        storagePath: "p",
        filename: "p",
        contentType: "image/jpeg",
        byteSize: 1,
      },
    });
    await act(async () => toasts.showing!.retry!());
    expect(upload).toHaveBeenCalledTimes(2);
    expect(stagedPhotosIn(SCOPE)).toMatchObject([{ status: "ready" }]);
    expect(toasts.showing).toBeNull();
  });

  it("doesn't call a video that failed a photo", async () => {
    renderHook(() => usePhotoNotices());
    const upload = vi.fn(async () => FAILED);
    await act(() =>
      failingOnline(async () =>
        stagePhotos(
          SCOPE,
          [{ ...pickedPhoto(), video: { seconds: 12 }, upload }],
          stagedPhotosEra(),
        ),
      ),
    );
    expect(toasts.said).toEqual([COMPOSER_WORDS.filesFailed(1)]);
  });

  it("takes refused photos off the row and says why once, with no Try again", async () => {
    renderHook(() => usePhotoNotices());
    await stage(REFUSED, REFUSED);
    expect(stagedPhotosIn(SCOPE)).toEqual([]);
    expect(toasts.showing).toMatchObject({
      line: `${COMPOSER_WORDS.photosFailed(2)}. Chat takes photos.`,
      retry: undefined,
    });
  });

  it("says failures in two conversations together, and tries them all again", async () => {
    renderHook(() => usePhotoNotices());
    const [first] = await stage(FAILED);
    const [second] = await stageIn("member-a|events", FAILED);
    expect(toasts.showing!.line).toBe(COMPOSER_WORDS.photosFailed(2));
    await act(async () => toasts.showing!.retry!());
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("leaves a sent message's photos to the message, which says so itself (#9543)", async () => {
    renderHook(() => usePhotoNotices());
    await stageIn("sent:m1", FAILED);
    expect(toasts.said).toEqual([]);
  });

  it("takes its toast down when everything waiting is dropped", async () => {
    renderHook(() => usePhotoNotices());
    await stage(FAILED);
    expect(toasts.showing).not.toBeNull();
    act(() => dropAllStagedPhotos());
    expect(toasts.showing).toBeNull();
  });

  it("says one that failed before it listened, and takes it down as it goes", async () => {
    await stage(FAILED);
    const { unmount } = renderHook(() => usePhotoNotices());
    expect(toasts.said).toEqual([COMPOSER_WORDS.photosFailed(1)]);
    unmount();
    expect(toasts.showing).toBeNull();
  });
});
