import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../../fonts", () => ({
  FrappFonts: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../../ui/ask-host", () => ({ AskHost: () => null }));

import { Stack } from "expo-router";
import { JoinLayout } from "@/frapp/onboarding/join/join-layout";

describe("the frame of the screens before the app", () => {
  it("covers the open screen and hides it from a screen reader, keeping it mounted", async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<JoinLayout />);
    });
    const covers = () => tree.root.findAllByProps({ testID: "join-cover" });
    const screens = tree.root.findByType(Stack);
    expect(covers()).toHaveLength(0);

    act(() => tree.update(<JoinLayout covered />));
    expect(covers().length).toBeGreaterThan(0);
    expect(tree.root.findByType(Stack)).toBe(screens);
    expect(
      tree.root.findAllByProps({ accessibilityElementsHidden: true }).length,
    ).toBeGreaterThan(0);
    act(() => tree.unmount());
  });
});
