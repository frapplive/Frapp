import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carryOver } from "@repo/chat-core/carry-over";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { AWAY_AFTER_MS } from "@repo/validation";
import {
  AWAY_HEARTBEAT_MS,
  forgetAwayStretches,
  useAwayStretch,
  type AwayHost,
} from "./use-away-stretch";

const KEY_A = "frapp.chat.lastVisit.u1.chA";
const store = new Map<string, string>();
let showing = true;
let listeners: ((showing: boolean) => void)[] = [];
const host: AwayHost = {
  read: async (key) => store.get(key) ?? null,
  write: (key, value) => void store.set(key, value),
  isShowing: () => showing,
  onShowingChange: (listener) => {
    listeners.push(listener);
    return () => {
      listeners = listeners.filter((each) => each !== listener);
    };
  },
};
const show = (next: boolean) => {
  showing = next;
  listeners.forEach((listener) => listener(next));
};
const watch = (chapterId = "chA") =>
  renderHook(
    (props: { chapterId: string; watching?: boolean }) =>
      useAwayStretch({
        viewerId: "u1",
        chapterId: props.chapterId,
        watching: props.watching ?? true,
        host,
      }),
    {
      initialProps: { chapterId } as { chapterId: string; watching?: boolean },
    },
  );

beforeEach(() => {
  forgetAwayStretches();
  store.clear();
  listeners = [];
  showing = true;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useAwayStretch", () => {
  it("opens a stretch after eight hours away, and records the visit", async () => {
    const since = Date.now() - AWAY_AFTER_MS - 60_000;
    store.set(KEY_A, String(since));
    const { result } = watch();
    await waitFor(() => expect(result.current.stretch?.since).toBe(since));
    expect(Number(store.get(KEY_A))).toBeGreaterThan(since);
  });

  it("opens none on a first visit or a short absence", async () => {
    const { result } = watch();
    await waitFor(() => expect(store.has(KEY_A)).toBe(true));
    expect(result.current.stretch).toBeNull();
  });

  it("checks again when the app comes back to the front", async () => {
    const { result } = watch();
    await waitFor(() => expect(store.has(KEY_A)).toBe(true));
    act(() => show(false));
    const since = Date.now() - AWAY_AFTER_MS - 1;
    store.set(KEY_A, String(since));
    act(() => show(true));
    await waitFor(() => expect(result.current.stretch?.since).toBe(since));
  });

  it("finds the time a device slept with the app in front", async () => {
    vi.useFakeTimers();
    const { result } = watch();
    await act(() => vi.advanceTimersByTimeAsync(0));
    const left = Number(store.get(KEY_A));
    vi.setSystemTime(left + AWAY_AFTER_MS);
    await act(() => vi.advanceTimersByTimeAsync(AWAY_HEARTBEAT_MS));
    expect(result.current.stretch?.since).toBe(left);
  });

  it("finds it too when that device is left again before the next check", async () => {
    vi.useFakeTimers();
    const { result } = watch();
    await act(() => vi.advanceTimersByTimeAsync(0));
    const left = Number(store.get(KEY_A));
    vi.setSystemTime(left + AWAY_AFTER_MS);
    await act(async () => show(false));
    await act(async () => show(true));
    expect(result.current.stretch?.since).toBe(left);
  });

  it("records when it left, however long the phone froze it for", async () => {
    vi.useFakeTimers();
    let answer: (value: string | null) => void = () => undefined;
    watch();
    await act(() => vi.advanceTimersByTimeAsync(0));
    const left = Number(store.get(KEY_A));
    const read = vi
      .spyOn(host, "read")
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    act(() => show(false));
    vi.setSystemTime(left + AWAY_AFTER_MS);
    await act(async () => answer(String(left)));
    expect(Number(store.get(KEY_A))).toBe(left);
    read.mockRestore();
  });

  it("is still there after its chapter was left and opened again, its summary too", async () => {
    store.set(KEY_A, String(Date.now() - AWAY_AFTER_MS - 60_000));
    const first = watch();
    await waitFor(() => expect(first.result.current.stretch).not.toBeNull());
    const { at } = first.result.current.stretch!;
    const { change, claimSummary } = first.result.current;
    act(() => void claimSummary(at));
    first.unmount();
    // The summary lands while the other chapter is open.
    act(() => change(at, (now) => ({ ...now, summary: { state: "none" } })));
    const again = watch();
    expect(again.result.current.stretch).toMatchObject({
      at,
      summary: { state: "none" },
    });
    expect(again.result.current.claimSummary(at)).toBe(false);
  });

  it("drops what another member was shown", async () => {
    store.set(KEY_A, String(Date.now() - AWAY_AFTER_MS - 60_000));
    const first = watch();
    await waitFor(() => expect(first.result.current.stretch).not.toBeNull());
    first.unmount();
    const other = renderHook(() =>
      useAwayStretch({
        viewerId: "u2",
        chapterId: "chA",
        watching: false,
        host,
      }),
    );
    other.unmount();
    showing = false;
    expect(watch().result.current.stretch).toBeNull();
  });

  it("records nothing from behind another window", async () => {
    showing = false;
    const { unmount } = watch();
    unmount();
    await Promise.resolve();
    expect(store.has(KEY_A)).toBe(false);
  });

  it("survives React mounting it twice", async () => {
    const since = Date.now() - AWAY_AFTER_MS - 60_000;
    store.set(KEY_A, String(since));
    const { result } = renderHook(
      () =>
        useAwayStretch({
          viewerId: "u1",
          chapterId: "chA",
          watching: true,
          host,
        }),
      { wrapper: StrictMode },
    );
    await waitFor(() => expect(result.current.stretch?.since).toBe(since));
  });

  it("shows a stretch only in its own chapter", async () => {
    store.set(KEY_A, String(Date.now() - AWAY_AFTER_MS - 60_000));
    const { result, rerender } = watch();
    await waitFor(() => expect(result.current.stretch).not.toBeNull());
    store.set("frapp.chat.lastVisit.u1.chB", String(Date.now() - 60_000));
    rerender({ chapterId: "chB" });
    expect(result.current.stretch).toBeNull();
  });

  it("claims its summary once, and changes only the stretch named", async () => {
    store.set(KEY_A, String(Date.now() - AWAY_AFTER_MS - 60_000));
    const { result } = watch();
    await waitFor(() => expect(result.current.stretch).not.toBeNull());
    const { at } = result.current.stretch!;
    act(() => expect(result.current.claimSummary(at)).toBe(true));
    expect(result.current.claimSummary(at)).toBe(false);
    expect(result.current.stretch?.summary.state).toBe("asking");
    act(() =>
      result.current.change(at - 1, (now) => ({ ...now, reported: true })),
    );
    expect(result.current.stretch?.reported).toBe(false);
    act(() => result.current.end(at - 1));
    expect(result.current.stretch).not.toBeNull();
    act(() => result.current.end(at));
    expect(result.current.stretch).toBeNull();
  });
});

describe("a new version loading by itself", () => {
  it("keeps the card, and waits for a summary still being written", async () => {
    const since = Date.now() - AWAY_AFTER_MS - 60_000;
    store.set(KEY_A, String(since));
    const { result, unmount } = watch();
    await waitFor(() => expect(result.current.stretch?.since).toBe(since));
    const { at } = result.current.stretch!;
    act(() => {
      result.current.change(at, (now) => ({
        ...now,
        ids: new Set(["c1", "c2"]),
        gone: new Set(["c2"]),
      }));
      result.current.claimSummary(at);
    });
    expect(hasUnsavedWork()).toBe(true);
    act(() =>
      result.current.change(at, (now) => ({
        ...now,
        summary: { state: "none" },
      })),
    );
    expect(hasUnsavedWork()).toBe(false);

    carryOver();
    unmount();
    vi.resetModules();
    const next = await import("./use-away-stretch");
    const page = renderHook(() =>
      next.useAwayStretch({
        viewerId: "u1",
        chapterId: "chA",
        watching: true,
        host,
      }),
    );
    expect(page.result.current.stretch).toMatchObject({
      since,
      at,
      ids: new Set(["c1", "c2"]),
      gone: new Set(["c2"]),
      summary: { state: "none" },
    });
  });
});
