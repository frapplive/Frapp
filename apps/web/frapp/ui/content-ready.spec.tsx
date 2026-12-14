import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoveTimerHost } from "../shell/move-timer";
import { useContentReady } from "./content-ready";
import { Skeleton } from "./states";

afterEach(cleanup);
beforeEach(() => {
  window.__frappMoves = [];
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] });
});
afterEach(() => vi.useRealTimers());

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

  it("refuses a screen name that could carry an id", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Page screen="chat/5f0c" loading={false} />)).toThrow(
      /not a screen name/,
    );
  });
});
