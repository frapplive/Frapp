// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({
  captureUiEvent: vi.fn(),
  captureMessage: vi.fn(),
}));
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: sent.captureUiEvent,
}));
vi.mock("@sentry/nextjs", () => ({ captureMessage: sent.captureMessage }));

import { useStarted } from "./use-started";
import { STUCK_START_KEY, type StuckStart } from "./watch-start";

const keep = (stuck: Partial<StuckStart>) =>
  localStorage.setItem(
    STUCK_START_KEY,
    JSON.stringify({
      at: Date.now() - 42_000,
      cause: "unreachable",
      reloads: 0,
      reloaded: true,
      ...stuck,
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.__frappStarted = watch;
});
afterEach(() => {
  cleanup();
  delete window.__frappStarted;
});

/** The page's watch, over as soon as the app runs. */
const watch = vi.fn((ended: () => void) => ended());

it("tells the page's watch, and says nothing of a start that went well", () => {
  renderHook(useStarted);
  expect(watch).toHaveBeenCalledTimes(1);
  expect(sent.captureUiEvent).not.toHaveBeenCalled();
});

it("reports nothing while a file of the page is still missing", () => {
  keep({});
  watch.mockImplementationOnce(() => {});
  renderHook(useStarted);
  expect(sent.captureUiEvent).not.toHaveBeenCalled();
  expect(localStorage.getItem(STUCK_START_KEY)).not.toBeNull();
});

it("reports the stuck start before it, once", () => {
  keep({});
  renderHook(useStarted).unmount();
  renderHook(useStarted);
  expect(sent.captureUiEvent).toHaveBeenCalledTimes(1);
  const [event, facts] = sent.captureUiEvent.mock.calls[0]!;
  expect(event).toBe("start-stuck");
  expect(facts).toMatchObject({ cause: "unreachable", itself: true });
  expect(facts.ms).toBeGreaterThanOrEqual(42_000);
  // A bad network is not a fault of ours.
  expect(sent.captureMessage).not.toHaveBeenCalled();
});

it.each(["missing", "silent"] as const)(
  "alerts on one the network didn't cause: %s",
  (cause) => {
    keep({ cause, reloaded: false });
    renderHook(useStarted);
    expect(sent.captureMessage).toHaveBeenCalledWith(
      `Frapp didn't start (${cause})`,
      expect.objectContaining({ fingerprint: ["start-stuck", cause] }),
    );
  },
);
