import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  verdict: "hold" as string,
  channels: { data: undefined as unknown, isError: false },
}));
vi.mock("../gate/use-app-verdict", () => ({
  useAppVerdict: () => ({ verdict: read.verdict }),
}));
vi.mock("@repo/hooks", () => ({
  useChannels: () => read.channels,
  useCategories: vi.fn(),
  useChannelUnreadCounts: vi.fn(),
  useChannelNotificationPreferences: vi.fn(),
  useSidebarPreferences: vi.fn(),
}));

import { AppAhead } from "./app-ahead";

const onIn = vi.fn();
let tree: ReactTestRenderer | undefined;
const draw = () =>
  act(() => {
    if (tree) tree.update(<AppAhead onIn={onIn} />);
    else tree = create(<AppAhead onIn={onIn} />);
  });

beforeEach(() => {
  onIn.mockReset();
  read.verdict = "hold";
  read.channels = { data: undefined, isError: false };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

it("says the app is in once its gate opened and its channels came, and says it once", () => {
  draw();
  read.channels = { data: [], isError: false };
  draw();
  expect(onIn).not.toHaveBeenCalled();
  read.verdict = "open";
  draw();
  draw();
  expect(onIn).toHaveBeenCalledTimes(1);
});

it("waits for the channels of an open app", () => {
  read.verdict = "open";
  draw();
  expect(onIn).not.toHaveBeenCalled();
});

it.each(["failed", "no-access", "terms"])(
  "doesn't keep the app from saying %s",
  (verdict) => {
    read.verdict = verdict;
    draw();
    expect(onIn).toHaveBeenCalledTimes(1);
  },
);

it("doesn't keep the app from saying its channels wouldn't load", () => {
  read.verdict = "open";
  read.channels = { data: undefined, isError: true };
  draw();
  expect(onIn).toHaveBeenCalledTimes(1);
});
