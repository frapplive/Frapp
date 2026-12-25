// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({
  captureUiEvent: vi.fn(),
  captureMessage: vi.fn(),
  /** What waits for the chapter to say an event may go. */
  waiting: [] as (() => void)[],
}));
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: sent.captureUiEvent,
  whenCaptureOpens: (send: () => void) => sent.waiting.push(send),
}));
vi.mock("@sentry/nextjs", () => ({ captureMessage: sent.captureMessage }));

import { useStarted } from "./use-started";
import { STUCK_START_KEY, type StuckStart } from "./watch-start";

const NOW = 1_800_000_000_000;
const keep = (stuck: Partial<StuckStart>) =>
  localStorage.setItem(
    STUCK_START_KEY,
    JSON.stringify({
      at: NOW - 42_000,
      cause: "unreachable",
      reloads: 0,
      reloaded: true,
      ended: { at: NOW, itself: true },
      ...stuck,
    }),
  );
/** The page's watch, over as soon as the app runs. */
const watch = vi.fn((ended: () => void) => ended());
const captureOpens = () => sent.waiting.splice(0).forEach((send) => send());

beforeEach(() => {
  vi.clearAllMocks();
  sent.waiting = [];
  localStorage.clear();
  window.__frappStarted = watch;
});
afterEach(() => {
  cleanup();
  delete window.__frappStarted;
});

it("tells the page's watch, and says nothing of a start that went well", () => {
  renderHook(useStarted);
  captureOpens();
  expect(watch).toHaveBeenCalledTimes(1);
  expect(sent.captureUiEvent).not.toHaveBeenCalled();
});

it("reports the stuck start once, when an event may go", () => {
  keep({});
  // Two roots on one page may both say the app runs.
  renderHook(useStarted);
  renderHook(useStarted);
  expect(sent.captureUiEvent).not.toHaveBeenCalled();
  captureOpens();
  expect(sent.captureUiEvent).toHaveBeenCalledTimes(1);
  expect(sent.captureUiEvent).toHaveBeenCalledWith("start-stuck", {
    cause: "unreachable",
    reloads: 0,
    itself: true,
    ms: 42_000,
  });
  expect(localStorage.getItem(STUCK_START_KEY)).toBeNull();
  // A bad network is not a fault of ours.
  expect(sent.captureMessage).not.toHaveBeenCalled();
});

it("keeps the note for a later visit when this one may never send", () => {
  keep({});
  renderHook(useStarted);
  expect(localStorage.getItem(STUCK_START_KEY)).not.toBeNull();
});

it("reports nothing of a start that is still stuck", () => {
  keep({ ended: undefined });
  renderHook(useStarted);
  captureOpens();
  expect(sent.captureUiEvent).not.toHaveBeenCalled();
  expect(localStorage.getItem(STUCK_START_KEY)).not.toBeNull();
});

it.each(["missing", "silent"] as const)(
  "alerts once, at once, on one the network didn't cause: %s",
  (cause) => {
    keep({ cause, ended: { at: NOW, itself: false } });
    renderHook(useStarted).unmount();
    renderHook(useStarted);
    expect(sent.captureMessage).toHaveBeenCalledTimes(1);
    expect(sent.captureMessage).toHaveBeenCalledWith(
      `Frapp didn't start (${cause})`,
      expect.objectContaining({ fingerprint: ["start-stuck", cause] }),
    );
    captureOpens();
    expect(sent.captureUiEvent).toHaveBeenCalledTimes(1);
  },
);
