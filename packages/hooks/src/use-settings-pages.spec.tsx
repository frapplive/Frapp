import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSettingsPages } from "./use-settings-pages";
import { createHookWrapper } from "./test-utils";

/**
 * A grants read that gave up leaves `ready` false for good, so the hook says
 * so with `failed` and hands the screen a `retry` (#7838).
 */
describe("useSettingsPages when the grants read fails", () => {
  const draw = (permissions: () => { data?: unknown; error?: unknown }) => {
    const GET = vi.fn(async (path: string) => {
      if (path === "/v1/users/me/permissions") return permissions();
      if (path === "/v1/ai/consent")
        return { data: undefined, error: { status: 500 } };
      return { data: {}, error: undefined };
    });
    const hook = renderHook(() => useSettingsPages("phone"), {
      wrapper: createHookWrapper({
        client: { GET },
        chapterId: "chapter-1",
        displayName: "SettingsPagesWrapper",
      }),
    });
    return { ...hook, GET };
  };

  it("reports the failure, and a retry that reads the grants again", async () => {
    let fail = true;
    const { result, GET } = draw(() =>
      fail
        ? { data: undefined, error: { status: 503 } }
        : { data: { permissions: ["members:view"] }, error: undefined },
    );
    await waitFor(() => expect(result.current.failed).toBeDefined());
    expect(result.current.ready).toBe(false);

    fail = false;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failed).toBeUndefined();
    // The AI read failed too, so the retry asked it again.
    expect(
      GET.mock.calls.filter(([path]) => path === "/v1/ai/consent").length,
    ).toBeGreaterThan(1);
  });

  it("says nothing failed while the grants are read", async () => {
    const { result } = draw(() => ({
      data: { permissions: ["members:view"] },
      error: undefined,
    }));
    expect(result.current.failed).toBeUndefined();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failed).toBeUndefined();
  });
});
