import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { frontDoorSeenAtOf, useFrontDoorPending } from "./use-front-door";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** #6560: the front door opens once per person, from the account. */

describe("frontDoorSeenAtOf", () => {
  it("reads when the viewer walked through, or null", () => {
    expect(
      frontDoorSeenAtOf({ id: "u", front_door_seen_at: "2026-12-01T10:00:00Z" }),
    ).toBe("2026-12-01T10:00:00Z");
    expect(frontDoorSeenAtOf({ id: "u", front_door_seen_at: null })).toBeNull();
    expect(frontDoorSeenAtOf({ id: "u", front_door_seen_at: "" })).toBeNull();
    expect(frontDoorSeenAtOf({ id: "u", front_door_seen_at: 12 })).toBeNull();
    expect(frontDoorSeenAtOf({ id: "u" })).toBeNull();
    expect(frontDoorSeenAtOf(null)).toBeNull();
    expect(frontDoorSeenAtOf("nope")).toBeNull();
  });
});

describe("useFrontDoorPending", () => {
  function render(get: ReturnType<typeof vi.fn>) {
    return renderHook(() => useFrontDoorPending(), {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET: get },
        chapterId: "ch-1",
      }),
    });
  }

  it("is undefined while the account loads, then true for someone who hasn't walked through", async () => {
    let answer: (value: unknown) => void = () => undefined;
    const get = vi.fn(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const { result } = render(get);

    expect(result.current).toBeUndefined();
    answer({ data: { id: "u", front_door_seen_at: null }, error: undefined });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("is false once they have, on any device", async () => {
    const get = vi.fn().mockResolvedValue({
      data: { id: "u", front_door_seen_at: "2026-12-01T10:00:00Z" },
      error: undefined,
    });
    const { result } = render(get);

    await waitFor(() => expect(result.current).toBe(false));
  });

  it("is false when the account can't be read: the door is skipped, not waited on", async () => {
    const get = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: new Error("boom") });
    const { result } = render(get);

    await waitFor(() => expect(result.current).toBe(false));
  });
});
