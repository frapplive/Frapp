// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  events: { data: undefined, isError: false } as Record<string, unknown>,
  onNow: { data: undefined, isError: false } as Record<string, unknown>,
}));
vi.mock("./use-events", async (original) => ({
  ...(await original<object>()),
  useEvents: () => state.events,
}));
vi.mock("./use-events-now", async (original) => ({
  ...(await original<object>()),
  useEventsNow: () => state.onNow,
}));

vi.mock("./use-event-types", () => ({
  useEventTypes: () => ({ data: undefined }),
}));
vi.mock("./use-council-visits", () => ({
  useCouncilVisits: () => ({ data: undefined }),
  useManagesCouncilVisits: () => false,
}));

import { KeptShellContextProvider, keptShellFrom } from "./kept-shell";
import { useNowOrNext } from "./now-or-next";

const NOON = new Date(2026, 11, 22, 12);
const event = (id: string, from: number, to: number) => ({
  id,
  name: id,
  location: null,
  start_time: new Date(2026, 11, 22, from).toISOString(),
  end_time: new Date(2026, 11, 22, to).toISOString(),
});

const shown = (kept: unknown[] | null) =>
  renderHook(() => useNowOrNext(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <KeptShellContextProvider
        value={keptShellFrom(
          (part) => (part === "events" ? kept : undefined),
          null,
        )}
      >
        {children}
      </KeptShellContextProvider>
    ),
  }).result.current;

/** Up next on a return visit, before anything live has answered (#8691). */
describe("useNowOrNext from the kept events", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOON });
    state.events = { data: undefined, isError: false };
    state.onNow = { data: undefined, isError: false };
  });
  afterEach(() => vi.useRealTimers());

  it("draws the next kept event while the reads are out", () => {
    expect(shown([event("Rush", 17, 18)])).toMatchObject({
      kind: "next",
      rows: [{ eventId: "Rush" }],
    });
  });

  it("draws nothing over a kept event that is on now", () => {
    expect(shown([event("Chapter", 11, 13), event("Rush", 17, 18)])).toBeNull();
  });

  it("draws nothing with nothing kept", () => {
    expect(shown(null)).toBeNull();
  });

  it("goes on drawing when the live events land before what is on now", () => {
    state.events = { data: [event("Exec", 15, 16)], isError: false };
    expect(shown([event("Rush", 17, 18)])).toMatchObject({
      rows: [{ eventId: "Exec" }],
    });
    // With nothing kept it never drew, so it waits for both.
    expect(shown(null)).toBeNull();
  });

  it("draws the live answers once they land", () => {
    state.events = { data: [event("Exec", 15, 16)], isError: false };
    state.onNow = { data: [], isError: false };
    expect(shown([event("Rush", 17, 18)])).toMatchObject({
      rows: [{ eventId: "Exec" }],
    });
  });
});
