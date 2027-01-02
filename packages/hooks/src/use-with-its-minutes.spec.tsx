/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  on: true,
  read: vi.fn<(options: { enabled?: boolean; eventId?: string }) => void>(),
}));
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => state.on }));
vi.mock("./use-meetings", () => ({
  useMeetings: (options: { enabled?: boolean; eventId?: string }) => {
    state.read(options);
    return { data: options.enabled ? [{ id: "m1" }] : undefined };
  },
}));

import { useWithItsMinutes } from "./use-with-its-minutes";

describe("useWithItsMinutes", () => {
  beforeEach(() => {
    state.on = true;
    state.read.mockReset();
  });
  const shown = (of: Parameters<typeof useWithItsMinutes>[0]) =>
    renderHook(() => useWithItsMinutes(of)).result.current;

  it("adds the minutes an event's page holds", () => {
    expect(shown({ to: "event", id: "e1" })).toEqual({
      to: "event",
      id: "e1",
      meetingIds: ["m1"],
    });
  });

  it("reads nothing for any other page, or with meetings off", () => {
    expect(shown(["events"])).toEqual(["events"]);
    expect(shown({ to: "task", id: "t1" })).toEqual({ to: "task", id: "t1" });
    state.on = false;
    expect(shown({ to: "event", id: "e1" })).toEqual({ to: "event", id: "e1" });
    for (const [options] of state.read.mock.calls) {
      expect(options.enabled).toBe(false);
    }
  });
});
