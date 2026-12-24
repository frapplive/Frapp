import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOpensOnlyChapter } from "./use-only-chapter";

const member = (chapter_id: string) => ({
  chapter_id,
  has_completed_onboarding: true,
});
const draw = (props: Partial<Parameters<typeof useOpensOnlyChapter>[0]>) => {
  const select = vi.fn<(id: string) => Promise<boolean>>(async () => true);
  const all = { memberships: [member("c1")], chosen: false, select, ...props };
  return {
    select: all.select,
    ...renderHook((next) => useOpensOnlyChapter(next), { initialProps: all }),
    all,
  };
};

afterEach(cleanup);

describe("a member's only chapter", () => {
  it("is opened once, and waited for until it is the open one", async () => {
    const { result, rerender, select, all } = draw({});
    expect(result.current).toBe(true);
    await act(async () => undefined);
    // The list is read again on the way, which is the same chapter.
    rerender({ ...all, memberships: [member("c1")] });
    expect(result.current).toBe(true);
    expect(select).toHaveBeenCalledExactlyOnceWith("c1");
    rerender({ ...all, chosen: true });
    expect(result.current).toBe(false);
  });

  it("isn't waited for any longer when it won't open", async () => {
    const { result, select } = draw({ select: vi.fn(async () => false) });
    await act(async () => undefined);
    expect(result.current).toBe(false);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["one is open", { chosen: true }],
    ["there are several", { memberships: [member("c1"), member("c2")] }],
    ["there are none", { memberships: [] }],
    ["the list isn't known", { memberships: undefined }],
  ])("is nobody's when %s", (_, props) => {
    const { result, select } = draw(props);
    expect(result.current).toBe(false);
    expect(select).not.toHaveBeenCalled();
  });
});
