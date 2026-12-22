import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import { useRequiredEvents } from "./use-activity-required-events";
import { createHookWrapper } from "./test-utils";

/** Calendar's Required filter read (`GET /v1/activity/required-events`). */

const ok = <T,>(data: T) => ({ data, response: { ok: true, status: 200 } });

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
