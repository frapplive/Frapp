import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { albumLockWord } from "@repo/validation";
import { color, size } from "@repo/theme/phone";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { drawnSymbol } from "@/test/symbols";
import { AboutMark } from "./about-mark";

/**
 * A fact as a small symbol, its words on a tap: small and faint beside a
 * setting's value, larger and muted beside a page's own name.
 */
let tree: ReactTestRenderer | undefined;
const { find, press } = pressByLabel(() => tree!);
const draw = (ui: React.ReactElement) =>
  act(() => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("AboutMark", () => {
  it("is small and faint beside a value, and larger and muted beside a page's name", () => {
    draw(<AboutMark mark="lock" word="Locked for your role" />);
    expect(drawnSymbol(tree!.root)).toEqual({
      name: "lock",
      color: color.textFaint,
      size: size.iconSmall,
    });
    act(() => tree!.unmount());
    draw(<AboutMark mark="lock" beside="title" word="Locked for your role" />);
    expect(drawnSymbol(tree!.root)).toEqual({
      name: "lock",
      color: color.textMuted,
      size: size.icon,
    });
  });

  it("is named by its words for a screen reader, and shows them on a tap", async () => {
    const word = albumLockWord("officers");
    draw(<AboutMark mark="lock" beside="title" word={word} />);
    expect(find(word)[0]!.props.accessibilityRole).toBe("button");
    const shown = () =>
      tree!.root.findAll((node) => node.props.testID === "hover-word");
    expect(shown()).toHaveLength(0);
    await press(word);
    expect(shown()[0]!.findByType("Text" as never).props.children).toBe(word);
  });
});
