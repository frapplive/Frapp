/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAutoplayGifs, useAutoplayGifsSetting } from "./autoplay-gifs";
import { useReadReceiptsSetting } from "./read-receipts";
import { userSettingsKey } from "./use-notifications";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const SETTINGS = {
  quiet_hours_start: null,
  quiet_hours_end: null,
  quiet_hours_tz: null,
  theme: "system",
  status: "online",
  status_expires_at: null,
  custom_status: null,
  custom_status_expires_at: null,
  read_receipts: true,
  autoplay_gifs: true,
};

/** The app's toast. */
const tell = vi.fn();
beforeEach(() => tell.mockClear());

function wrap(client: Record<string, unknown>) {
  const queryClient = createTestQueryClient();
  const wrapper = createHookWrapper({
    client,
    queryClient,
    chapterId: "chapter-1",
    displayName: "AutoplayGifsHookWrapper",
  });
  return { queryClient, wrapper };
}

/** Play GIFs automatically (Winston, 2026-11-30). */
describe("useAutoplayGifs", () => {
  it("plays until settings answer, then follows the member's switch", async () => {
    let answer!: (value: unknown) => void;
    const get = vi.fn(() => new Promise((resolve) => (answer = resolve)));
    const { wrapper } = wrap({ GET: get });
    const { result } = renderHook(() => useAutoplayGifs(), { wrapper });
    expect(result.current).toBe(true);

    act(() =>
      answer({ data: { ...SETTINGS, autoplay_gifs: false }, error: undefined }),
    );
    await waitFor(() => expect(result.current).toBe(false));
  });

  it("reads an answer without the field (an older API) as on", async () => {
    const older: Partial<typeof SETTINGS> = { ...SETTINGS };
    delete older.autoplay_gifs;
    const get = vi.fn().mockResolvedValue({ data: older, error: undefined });
    const { wrapper, queryClient } = wrap({ GET: get });
    const { result } = renderHook(() => useAutoplayGifs(), { wrapper });
    await waitFor(() =>
      expect(queryClient.getQueryData(userSettingsKey)).toBeDefined(),
    );
    expect(result.current).toBe(true);
  });
});

describe("useAutoplayGifsSetting", () => {
  it("saves the switch and every GIF follows it at once", async () => {
    let stored = SETTINGS;
    const get = vi.fn(async () => ({ data: stored, error: undefined }));
    const patch = vi.fn(async (_path: string, { body }: { body: object }) => {
      stored = { ...stored, ...body };
      return { data: stored, error: undefined };
    });
    const { wrapper } = wrap({ GET: get, PATCH: patch });
    const { result } = renderHook(
      () => ({
        setting: useAutoplayGifsSetting(tell),
        plays: useAutoplayGifs(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.setting.ready).toBe(true));

    act(() => result.current.setting.setEnabled(false));

    await waitFor(() => expect(result.current.plays).toBe(false));
    expect(result.current.setting.enabled).toBe(false);
    expect(patch).toHaveBeenCalledWith("/v1/settings", {
      body: { autoplay_gifs: false },
    });
  });

  it("rolls back and reports a failed save", async () => {
    const get = vi.fn().mockResolvedValue({ data: SETTINGS, error: undefined });
    const patch = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: new Error("down") });
    const { wrapper } = wrap({ GET: get, PATCH: patch });
    const { result } = renderHook(() => useAutoplayGifsSetting(tell), {
      wrapper,
    });
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => result.current.setEnabled(false));
    await waitFor(() =>
      expect(tell).toHaveBeenCalledExactlyOnceWith(
        "Couldn't change Play GIFs automatically.",
        "failed",
      ),
    );
    expect(result.current.enabled).toBe(true);
  });

  // Two switches one tap apart: a failed GIF save puts back only its own
  // field, never the Read receipts switch flipped while it was in flight.
  it("rolls back only its own switch when another changed meanwhile", async () => {
    // The first read answers; the re-read after the failure never does, so
    // the cache shows the rollback alone.
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: SETTINGS, error: undefined })
      .mockImplementation(() => new Promise(() => undefined));
    let failGifs!: () => void;
    const patch = vi.fn((_path: string, { body }: { body: object }) =>
      "autoplay_gifs" in body
        ? new Promise((resolve) => {
            failGifs = () =>
              resolve({ data: undefined, error: new Error("down") });
          })
        : new Promise(() => undefined),
    );
    const { wrapper, queryClient } = wrap({ GET: get, PATCH: patch });
    const { result } = renderHook(
      () => ({
        gifs: useAutoplayGifsSetting(tell),
        receipts: useReadReceiptsSetting(tell),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.gifs.ready).toBe(true));

    act(() => result.current.gifs.setEnabled(false));
    await waitFor(() => expect(result.current.gifs.enabled).toBe(false));
    act(() => result.current.receipts.setEnabled(false));
    await waitFor(() => expect(result.current.receipts.enabled).toBe(false));

    await act(async () => failGifs());
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    const cached = queryClient.getQueryData(userSettingsKey) as typeof SETTINGS;
    expect(cached.autoplay_gifs).toBe(true);
    expect(cached.read_receipts).toBe(false);
  });
});
