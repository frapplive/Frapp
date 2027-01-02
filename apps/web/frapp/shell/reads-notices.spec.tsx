import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PanesCoveredContext } from "../ui/pane-frame";

const state = vi.hoisted(() => ({
  visible: true,
  seen: vi.fn<(screens: unknown, options: { enabled: boolean }) => void>(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "u1",
  useMarkNotificationScreensSeen: state.seen,
}));
vi.mock("./use-page-visible", () => ({ usePageVisible: () => state.visible }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/tasks",
  useSearchParams: () => new URLSearchParams(),
}));

import { ReadsNotices } from "./reads-notices";

const reads = (covered: boolean) => {
  render(
    <PanesCoveredContext value={covered}>
      <ReadsNotices />
    </PanesCoveredContext>,
  );
  return state.seen.mock.lastCall![1].enabled;
};

beforeEach(() => {
  state.visible = true;
});

it("reads a page's notices only while somebody can see the page", () => {
  expect(reads(false)).toBe(true);
  // Settings' window over it, or Frapp Intelligence in its place.
  expect(reads(true)).toBe(false);
  state.visible = false;
  expect(reads(false)).toBe(false);
});
