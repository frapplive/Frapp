import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useActivityStanding } from "./activity-standing";
import { createHookWrapper } from "./test-utils";

const place = vi.hoisted(() => ({ kind: "chapter" }));
vi.mock("./tenant-kind", () => ({
  useServesChapterFeatures: () => place.kind === "chapter",
}));

describe("useActivityStanding", () => {
  it("asks for nothing in a council, which has no standing", () => {
    place.kind = "council";
    const client = { GET: vi.fn() };
    const wrapper = createHookWrapper({ client, chapterId: "council-1" });
    const { result } = renderHook(() => useActivityStanding(), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(client.GET).not.toHaveBeenCalled();
    place.kind = "chapter";
  });

  it("names no week: the server takes it from the time zone every request carries", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({ data: { unavailable: [] } }),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useActivityStanding(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.GET).toHaveBeenCalledWith("/v1/activity/standing", {
      signal: expect.any(AbortSignal),
    });
  });
});
