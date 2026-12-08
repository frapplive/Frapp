/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useMeetingsOn } from "./chapter-gates";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

function meetingsOnWith(chapter: unknown | Promise<never>) {
  const get = vi.fn(() =>
    chapter instanceof Promise ? chapter : Promise.resolve({ data: chapter }),
  );
  return renderHook(() => useMeetingsOn(), {
    wrapper: createHookWrapper({ client: { GET: get }, chapterId: "c-1" }),
  });
}

/** One gate for web and the phone (`spec/behavior/meetings.md`). */
describe("useMeetingsOn", () => {
  it("is false until the chapter has been read", () => {
    const { result } = meetingsOnWith(new Promise<never>(() => {}));
    expect(result.current).toBe(false);
  });

  it("is on for a chapter that never switched meetings off", async () => {
    const { result } = meetingsOnWith({ id: "c-1", enabled_modules: {} });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("stays false for a chapter with meetings switched off", async () => {
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useMeetingsOn(), {
      wrapper: createHookWrapper({
        client: {
          GET: () =>
            Promise.resolve({
              data: { id: "c-1", enabled_modules: { meetings: false } },
            }),
        },
        queryClient,
        chapterId: "c-1",
      }),
    });
    // The chapter has been read, so this is the switch, not the wait.
    await waitFor(() =>
      expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe(
        "success",
      ),
    );
    expect(result.current).toBe(false);
  });
});
