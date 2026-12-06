import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import { localWeekStart } from "@repo/validation";
import { useActivityGiven } from "./use-activity-given";
import { useRequiredEvents } from "./use-activity-required-events";
import { createHookWrapper } from "./test-utils";

/**
 * The Calendar's "Given by you" and Required reads (#7000), against the
 * API's own response shapes.
 */

const given: components["schemas"]["ActivityGivenDto"] = {
  waiting: { items: [], total: 0 },
  open: { items: [], total: 2, overdue: 1 },
  up_for_grabs: [],
  done_this_week: { total: 3, confirmed: 2 },
};

const ok = <T,>(data: T) => ({ data, response: { ok: true, status: 200 } });

describe("useActivityGiven", () => {
  it("names the viewer's own week, which done-this-week counts from", async () => {
    const client = { GET: vi.fn().mockResolvedValue(ok(given)) };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useActivityGiven(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(given));
    expect(client.GET).toHaveBeenCalledWith("/v1/activity/given", {
      signal: expect.any(AbortSignal),
      params: { query: { week_start: localWeekStart().toISOString() } },
    });
  });

  it("reads the week a screen asks for, under its own key", async () => {
    const client = { GET: vi.fn().mockResolvedValue(ok(given)) };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const lastWeek = new Date(2026, 10, 22);

    const { result } = renderHook(
      () => useActivityGiven({ weekStart: lastWeek }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.GET).toHaveBeenCalledWith("/v1/activity/given", {
      signal: expect.any(AbortSignal),
      params: { query: { week_start: lastWeek.toISOString() } },
    });
  });

  it("reads nothing without a chapter", () => {
    const client = { GET: vi.fn() };
    const wrapper = createHookWrapper({ client });
    renderHook(() => useActivityGiven(), { wrapper });
    expect(client.GET).not.toHaveBeenCalled();
  });
});

describe("useRequiredEvents", () => {
  it("reads the viewer's required events this semester", async () => {
    // The event itself is the list's own shape, read whole elsewhere.
    const event = {
      id: "event-1",
    } as components["schemas"]["RequiredEventDto"]["event"];
    const rows: components["schemas"]["RequiredEventDto"][] = [
      { event, status: null, marked_by: null, excuse_pending: false },
    ];
    const client = { GET: vi.fn().mockResolvedValue(ok(rows)) };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useRequiredEvents(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(rows));
    expect(client.GET).toHaveBeenCalledWith("/v1/activity/required-events", {
      signal: expect.any(AbortSignal),
    });
  });
});
