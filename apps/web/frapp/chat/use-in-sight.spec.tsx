import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Screen } from "../shell/screen";
import { ScreenContext } from "../shell/use-address";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";

const page = vi.hoisted(() => ({ seen: false }));
vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => page.seen,
}));

import { useInSight } from "./use-in-sight";

it("reads an open chat only once its page has been on screen, and never out of sight", () => {
  let frame: Pick<PaneFrame, "spot"> | null = null;
  let screen: Screen | null = null;
  const { result, rerender } = renderHook(() => useInSight(), {
    wrapper: ({ children }) => (
      <ScreenContext value={screen}>
        <PaneFrameContext value={frame as PaneFrame | null}>
          {children}
        </PaneFrameContext>
      </ScreenContext>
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
  // Settings is over every page, and blurs them.
  frame = { spot: "middle" };
  const chat: Screen = { address: "/chat", size: "middle", over: null };
  screen = { address: "/settings", size: "window", over: chat };
  rerender();
  expect(result.current).toBe(false);
  screen = chat;
  rerender();
  expect(result.current).toBe(true);
});
