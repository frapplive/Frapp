import * as Sentry from "@sentry/nextjs";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoveTimerHost } from "../shell/move-timer";
import { contentAway, useContentReady } from "./content-ready";
import { Skeleton } from "@repo/ui/web/skeleton";

vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
  startInactiveSpan: vi.fn(() => ({ end: vi.fn() })),
}));

// The API client's read hook, as the shell sets it: a test plays a read
// going out (and its answer) through what the shell gave it (#8162).
let readGoesOut: (() => ((ok: boolean) => void) | void) | null = null;
vi.mock("@repo/api-sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/api-sdk")>()),
  setApiReadListener: (listener: () => ((ok: boolean) => void) | void) => {
    readGoesOut = listener;
    return () => {
      if (readGoesOut === listener) readGoesOut = null;
    };
  },
}));

beforeEach(() => {
  window.__frappMoves = [];
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] });
});
afterEach(() => {
  cleanup();
  // The gate is one per page load: let its last frame run and end the open
  // move, so a test never starts inside the wait the one before left.
  vi.advanceTimersToNextFrame();
  contentAway();
  vi.useRealTimers();
});

function Page({ screen, loading }: { screen: string; loading: boolean }) {
  useContentReady(screen, screen);
  return loading ? (
    <Skeleton label="Loading">
      <span />
    </Skeleton>
  ) : (
    <p>Rows</p>
  );
}

function App() {
  const [at, setAt] = useState({ screen: "chat", loading: false });
  return (
    <>
      <MoveTimerHost />
      <button onClick={() => setAt({ screen: "events", loading: true })}>
        Events
      </button>
      <button onClick={() => setAt({ screen: "events", loading: false })}>
        Loaded
      </button>
      <button onClick={() => setAt({ screen: "tasks", loading: true })}>
        Tasks
      </button>
      <button onClick={() => setAt({ screen: "tasks", loading: false })}>
        Tasks loaded
      </button>
      <button onClick={() => setAt({ screen: "points", loading: true })}>
        Points
      </button>
      <Page {...at} />
    </>
  );
}

describe("click to content on web (#7604)", () => {
  it("times a press to the page's content, waiting out its skeleton", async () => {
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const events = view.getByText("Events");
    fireEvent.pointerDown(events);
    fireEvent.click(events);
    await act(async () => vi.advanceTimersToNextFrame());
    // The skeleton is up: nothing reported yet.
    expect(window.__frappMoves).toEqual([]);
    await act(async () => vi.advanceTimersByTime(40));
    fireEvent.click(view.getByText("Loaded"));
    await act(async () => vi.advanceTimersToNextFrame());
    expect(window.__frappMoves).toHaveLength(1);
    expect(window.__frappMoves![0]).toMatchObject({
      from: "chat",
      to: "events",
      seenBefore: false,
      pageRequests: 0,
      apiReads: 0,
    });
    expect(window.__frappMoves![0]!.contentMs).toBeGreaterThanOrEqual(40);
  });

  // #8053: a page that never finishes loading used to send nothing at all.
  it("tells Sentry once about a page still on its skeleton 5 s after the press", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
      ],
    });
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const tasks = view.getByText("Tasks");
    fireEvent.pointerDown(tasks);
    fireEvent.click(tasks);
    await act(async () => vi.advanceTimersByTime(4_900));
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(200));
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: tasks (screen)",
      expect.objectContaining({
        level: "error",
        fingerprint: ["screen-stall", "tasks"],
        tags: expect.objectContaining({
          stall: "screen",
          "stall.cause": "screen",
          "stall.outcome": "loading",
        }),
      }),
    );
    // The content arriving late is still sent, as a slow move.
    await act(async () => vi.advanceTimersByTime(7_000));
    fireEvent.click(view.getByText("Tasks loaded"));
    await act(async () => vi.advanceTimersToNextFrame());
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(window.__frappMoves!.at(-1)).toMatchObject({ to: "tasks" });
    expect(window.__frappMoves!.at(-1)!.contentMs).toBeGreaterThanOrEqual(
      12_000,
    );
  });

  // #8162: the shell hands each read's answer back to the timer.
  it("says network for a page whose read is still out at the check", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
      ],
    });
    vi.mocked(Sentry.captureMessage).mockClear();
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const tasks = view.getByText("Tasks");
    fireEvent.pointerDown(tasks);
    fireEvent.click(tasks);
    const answered = readGoesOut!();
    await act(async () => vi.advanceTimersByTime(5_100));
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: tasks (network)",
      expect.objectContaining({
        tags: expect.objectContaining({
          "stall.cause": "network",
          "stall.api_pending": "1",
        }),
      }),
    );
    answered!(true);
  });

  it("says nothing about a skeleton left up in a hidden tab", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
      ],
    });
    vi.mocked(Sentry.captureMessage).mockClear();
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const points = view.getByText("Points");
    fireEvent.pointerDown(points);
    fireEvent.click(points);
    await act(async () => vi.advanceTimersByTime(2_000));
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => vi.advanceTimersByTime(600_000));
    visibility.mockRestore();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("keeps watching when the tab's visibility changes without hiding it", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
      ],
    });
    vi.mocked(Sentry.captureMessage).mockClear();
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const tasks = view.getByText("Tasks");
    fireEvent.pointerDown(tasks);
    fireEvent.click(tasks);
    await act(async () => vi.advanceTimersByTime(2_000));
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => vi.advanceTimersByTime(3_100));
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });

  it("says nothing while the browser is offline, and reports the next stall once it is back", async () => {
    vi.useFakeTimers({
      toFake: [
        "requestAnimationFrame",
        "performance",
        "setTimeout",
        "clearTimeout",
      ],
    });
    vi.mocked(Sentry.captureMessage).mockClear();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const view = render(<App />);
    await act(async () => vi.advanceTimersToNextFrame());
    const points = view.getByText("Points");
    fireEvent.pointerDown(points);
    fireEvent.click(points);
    await act(async () => vi.advanceTimersByTime(6_000));
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    online.mockRestore();
    const tasks = view.getByText("Tasks");
    fireEvent.pointerDown(tasks);
    fireEvent.click(tasks);
    await act(async () => vi.advanceTimersByTime(5_100));
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });

  it("refuses a screen name that could carry an id", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Page screen="chat/5f0c" loading={false} />)).toThrow(
      /not a screen name/,
    );
  });
});
