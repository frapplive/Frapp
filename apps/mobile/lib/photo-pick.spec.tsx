/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { offerCameraSettings } from "@/lib/camera-settings";
import { pickedPhoto } from "@/test/picked-photo";
import { recordLibraryVisit, usePhotoPick } from "./photo-pick";

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));
vi.mock("@/lib/camera-settings", () => ({ offerCameraSettings: vi.fn() }));
vi.mock("@/lib/picker-closed", () => ({ oncePickerCloses: () => () => {} }));

const recorded = () =>
  vi
    .mocked(captureUiEvent)
    .mock.calls.filter(([name]) => name === "photos-picked")
    .map(([, properties]) => properties);

const clip = () => ({
  ...pickedPhoto("file:///clip.mov"),
  previewUri: "",
  video: { seconds: 5, name: "v1" },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("how a pick from the picker or the camera is recorded", () => {
  it("says how many photos and videos reached the box, and how long it took", async () => {
    const { result } = renderHook(() => usePhotoPick("thread"));
    const add = vi.fn();
    const photos = [pickedPhoto(), clip(), clip()];

    let said: string | null = "unset";
    await act(async () => {
      said = await result.current.run(
        "library",
        async () => {
          vi.advanceTimersByTime(3000);
          return { status: "picked", photos };
        },
        add,
      );
    });

    expect(said).toBeNull();
    expect(add).toHaveBeenCalledWith(photos);
    expect(recorded()).toEqual([
      {
        box: "thread",
        source: "library",
        inline: false,
        outcome: "picked",
        count: 3,
        videos: 2,
        ms: 3000,
      },
    ]);
  });

  it.each([
    [{ status: "cancelled" } as const, null],
    [{ status: "refused", reason: "Not that one." } as const, "Not that one."],
    [{ status: "blocked", reason: "The camera is off." } as const, null],
  ])(
    "records a pick that ended %o with nothing in the box",
    async (ended, says) => {
      const { result } = renderHook(() => usePhotoPick("chat"));
      const add = vi.fn();

      let said: string | null = "unset";
      await act(async () => {
        said = await result.current.run("camera", async () => ended, add);
      });

      expect(said).toBe(says);
      expect(add).not.toHaveBeenCalled();
      expect(recorded()).toEqual([
        {
          box: "chat",
          source: "camera",
          inline: false,
          outcome: ended.status,
          count: 0,
          videos: 0,
          ms: 0,
        },
      ]);
      expect(vi.mocked(offerCameraSettings).mock.calls).toEqual(
        ended.status === "blocked" ? [["The camera is off."]] : [],
      );
    },
  );

  it("records a visit to the library where the keyboard was as one that stood open", () => {
    const openedAt = Date.now();
    vi.advanceTimersByTime(1500);

    recordLibraryVisit("ask", openedAt, { count: 0, videos: 0 });

    expect(recorded()).toEqual([
      {
        box: "ask",
        source: "library",
        inline: true,
        outcome: "cancelled",
        count: 0,
        videos: 0,
        ms: 1500,
      },
    ]);
  });
});
