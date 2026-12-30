import { act, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { noteReload, takeReloadNote } from "./reload-note";
import { webMoveTimer } from "../ui/content-ready";
import { NewVersionWhileAway, useReloadNotes } from "./new-version";

const sent = vi.hoisted(() => ({ captureUiEvent: vi.fn() }));
vi.mock("@repo/observability/identified-posthog", async (original) => ({
  ...(await original<object>()),
  captureUiEvent: sent.captureUiEvent,
  whenCaptureOpens: (run: () => void) => run(),
}));

let visibility: DocumentVisibilityState = "visible";
const show = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  sent.captureUiEvent.mockClear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ version: "new" })),
  );
});
afterEach(() => {
  webMoveTimer.cancel();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(running: string) {
  const reload = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewVersionWhileAway running={running} reload={reload} />
    </QueryClientProvider>,
  );
  return reload;
}

describe("NewVersionWhileAway", () => {
  it("reloads a hidden app for the new version and leaves a note", async () => {
    const reload = mount("old");
    act(() => show("hidden"));
    await act(() =>
      vi.advanceTimersByTimeAsync(timing.awayHidden + timing.awayTick),
    );
    expect(reload).toHaveBeenCalledTimes(1);
    expect(takeReloadNote()).toMatchObject({ how: "away" });
  });

  it("never asks on a build with no version", async () => {
    const reload = mount("");
    act(() => show("hidden"));
    await act(() =>
      vi.advanceTimersByTimeAsync(timing.awayHidden + timing.awayTick),
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("useReloadNotes", () => {
  const navigation = (type: string) =>
    vi
      .spyOn(performance, "getEntriesByType")
      .mockReturnValue([{ type } as unknown as PerformanceEntry]);

  it("goes on timing a press that loaded the whole app again", () => {
    navigation("navigate");
    const resume = vi.spyOn(webMoveTimer, "resume");
    noteReload({ how: "press", at: Date.now() - 2_000, from: "chat/channel" });
    renderHook(() => useReloadNotes());
    expect(resume).toHaveBeenCalledExactlyOnceWith(2_000, "chat/channel");
    expect(sent.captureUiEvent).toHaveBeenCalledWith(
      "app-reloaded",
      expect.objectContaining({ how: "press", ms: 2_000 }),
    );
    expect(takeReloadNote()).toBeNull();
  });

  it("leaves a page the member refreshed alone", () => {
    navigation("reload");
    const resume = vi.spyOn(webMoveTimer, "resume");
    noteReload({ how: "press", at: Date.now() - 500, from: null });
    renderHook(() => useReloadNotes());
    expect(resume).not.toHaveBeenCalled();
    expect(sent.captureUiEvent).not.toHaveBeenCalled();
  });

  it("leaves a return from another site alone, however soon", () => {
    navigation("navigate");
    const resume = vi.spyOn(webMoveTimer, "resume");
    noteReload({ how: "press", at: Date.now() - 500, from: null });
    // The page that came back started well after the last one went.
    vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(
      Date.now() + 5_000,
    );
    renderHook(() => useReloadNotes());
    expect(resume).not.toHaveBeenCalled();
    expect(sent.captureUiEvent).not.toHaveBeenCalled();
  });

  it("records a reload the app made for another reason, press or not", () => {
    navigation("reload");
    webMoveTimer.press();
    const { unmount } = renderHook(() => useReloadNotes());
    noteReload({ how: "error", at: Date.now(), from: null });
    window.dispatchEvent(new Event("pagehide"));
    unmount();
    renderHook(() => useReloadNotes());
    expect(sent.captureUiEvent).toHaveBeenCalledExactlyOnceWith(
      "app-reloaded",
      expect.objectContaining({ how: "error" }),
    );
  });

  it("notes a press still waiting when the page goes, and nothing else", () => {
    renderHook(() => useReloadNotes());
    window.dispatchEvent(new Event("pagehide"));
    expect(takeReloadNote()).toBeNull();
    webMoveTimer.press();
    window.dispatchEvent(new Event("pagehide"));
    expect(takeReloadNote()).toMatchObject({ how: "press" });
  });
});
