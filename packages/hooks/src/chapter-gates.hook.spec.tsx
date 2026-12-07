/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useMeetingsOn } from "./chapter-gates";
import { createHookWrapper } from "./test-utils";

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
    const on = meetingsOnWith({ id: "c-1", enabled_modules: { polls: false } });
    await waitFor(() => expect(on.result.current).toBe(true));
    const off = meetingsOnWith({
      id: "c-1",
      enabled_modules: { meetings: false },
    });
    // Give the read the same time to land that the "on" chapter's took.
    await waitFor(() => expect(on.result.current).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(off.result.current).toBe(false);
  });
});
