import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetAwayStretches } from "@repo/hooks";
import { AWAY_AFTER_MS } from "@repo/validation";

/**
 * The browser's side of "While you were away" (#8298): where the last visit
 * is kept and when the tab counts as in front. When there is a stretch to
 * show is `useAwayStretch`'s own spec.
 */
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useActiveChapterId: () => "ch",
}));
vi.mock("../ask/report-answer-dialog", () => ({
  ReportAnswerDialog: () => <div>report</div>,
}));

import { AwayHostProvider, useAway } from "./away-host";

const KEY = "frapp.chat.lastVisit.me.ch";
const see = (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};

function Probe() {
  const away = useAway()!;
  return (
    <button
      type="button"
      onClick={() =>
        away.report({ summaryId: "s", receipt: null, onReported: vi.fn() })
      }
    >
      {away.hold.stretch ? "away" : "here"}
    </button>
  );
}
const open = () =>
  render(
    <AwayHostProvider>
      <Probe />
    </AwayHostProvider>,
  );

beforeEach(() => {
  forgetAwayStretches();
  window.localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

it("finds the time away when a tab left overnight comes back", async () => {
  open();
  await waitFor(() => expect(window.localStorage.getItem(KEY)).not.toBeNull());
  act(() => see("hidden"));
  window.localStorage.setItem(KEY, String(Date.now() - AWAY_AFTER_MS - 1));
  act(() => see("visible"));
  expect(await screen.findByText("away")).toBeTruthy();
});

it("counts a visit in another tab", async () => {
  open();
  await waitFor(() => expect(window.localStorage.getItem(KEY)).not.toBeNull());
  act(() => see("hidden"));
  // Used in the other tab a minute ago.
  window.localStorage.setItem(KEY, String(Date.now() - 60_000));
  act(() => see("visible"));
  await act(async () => undefined);
  expect(screen.getByText("here")).toBeTruthy();
});

it("shows nothing where storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  open();
  await act(async () => undefined);
  expect(screen.getByText("here")).toBeTruthy();
});

it("holds a report over the card it came from", async () => {
  open();
  act(() => screen.getByText("here").click());
  expect(screen.getByText("report")).toBeTruthy();
});
