import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../../fonts", () => ({
  FrappFonts: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../../ui/ask-host", () => ({ AskHost: () => null }));

import { Stack } from "expo-router";
import { JoinLayout } from "@/frapp/onboarding/join/join-layout";
import { dismissToast, errorToast } from "@/frapp/ui/toast";
import { screenText } from "@/test/screen-text";

describe("the frame of the screens before the app", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("covers the open screen and hides it from a screen reader, keeping it mounted", async () => {
    await act(async () => {
      tree = create(<JoinLayout />);
    });
    const { root } = tree!;
    const covers = () => root.findAllByProps({ testID: "join-cover" });
    const screens = root.findByType(Stack);
    expect(covers()).toHaveLength(0);

    act(() => tree!.update(<JoinLayout covered />));
    expect(covers().length).toBeGreaterThan(0);
    expect(root.findByType(Stack)).toBe(screens);
    expect(
      root.findAllByProps({ accessibilityElementsHidden: true }).length,
    ).toBeGreaterThan(0);
  });

  // These screens sit outside the shell, which has its own.
  it("shows a toast (#8544)", async () => {
    await act(async () => {
      tree = create(<JoinLayout />);
    });
    let id = 0;
    await act(async () => {
      id = errorToast({ line: "That code didn't work.", track: "spec" });
    });
    expect(screenText(tree!)).toContain("That code didn't work.");
    await act(async () => void dismissToast(id));
  });
});
