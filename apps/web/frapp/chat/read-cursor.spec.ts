import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ cursor: vi.fn(), pageSeen: false }));
vi.mock("@repo/hooks", () => ({
  useConversationReadCursor: state.cursor,
  useConversationOpenMark: vi.fn(),
}));
vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => state.pageSeen,
}));

import { useReadCursor } from "./read-cursor";

it("reads an open chat only once its page has been on screen", () => {
  const { rerender } = renderHook(() => useReadCursor("c-1"));
  expect(state.cursor).toHaveBeenLastCalledWith(
    "c-1",
    expect.any(Function),
    false,
  );
  state.pageSeen = true;
  rerender();
  expect(state.cursor).toHaveBeenLastCalledWith(
    "c-1",
    expect.any(Function),
    true,
  );
});
