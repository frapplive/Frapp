import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";

const page = vi.hoisted(() => ({ seen: false }));
vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => page.seen,
}));

import { useInSight } from "./use-in-sight";

it("reads an open chat only once its page has been on screen, and never out of sight", () => {
  let frame: Pick<PaneFrame, "spot"> | null = null;
  const { result, rerender } = renderHook(() => useInSight(), {
    wrapper: ({ children }) => (
      <PaneFrameContext value={frame as PaneFrame | null}>
        {children}
      </PaneFrameContext>
    ),
  });
  expect(result.current).toBe(false);
  page.seen = true;
  rerender();
  expect(result.current).toBe(true);
  frame = { spot: "side" };
  rerender();
  expect(result.current).toBe(true);
  // A third page opened over the two: this one is kept, and nobody sees it.
  frame = { spot: "hidden" };
  rerender();
  expect(result.current).toBe(false);
});
