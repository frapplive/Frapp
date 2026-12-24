/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { GlassSurface } from "@/components/glass-surface";
import { FrappThemeProvider } from "@/lib/theme";
import { stackScreen } from "@/test/stack-screen";
// A purple stand-in, so a row painted house gold fails instead of passing.
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#CB9FFF" }),
}));

import { BackRow } from "./back-row";
import { flatStyle } from "@/test/flat-style";

/**
 * #3022. The row the board draws above the title on s07 and s10–s16. On a
 * pushed screen it pops the stack, as the edge swipe does, and names what it
 * pops to; with nothing under it, it goes to its fixed destination.
 */

function render(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{element}</FrappThemeProvider>);
  });
  return tree;
}

beforeEach(() => {
  vi.clearAllMocks();
});

const labelText = (tree: ReactTestRenderer) =>
  tree.root.findByType("Text" as unknown as React.ElementType);

/** The `‹` is drawn, not typed: its stroke is the arrow's colour. */
const arrowColor = (tree: ReactTestRenderer) =>
  tree.root.findByType("Path" as unknown as React.ElementType).props.stroke;

describe("BackRow (#3022)", () => {
  it("keeps a step-back row on its own step, whatever is under the screen", () => {
    const onPress = vi.fn();
    const { element, navigation } = stackScreen(
      [{ name: "(tabs)" }],
      <BackRow label="Back" onPress={onPress} house />,
    );
    const tree = render(element);
    expect(labelText(tree).props.children).toBe("Back");
    act(() =>
      tree.root.findByProps({ accessibilityRole: "button" }).props.onPress(),
    );
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

/**
 * Sign-in, join, setup and the chapter picker draw the same row, in house
 * gold (there is no chapter in `(auth)`), stepping back inside their own
 * route rather than opening a tab.
 */
describe("BackRow in (auth)", () => {
  const pressable = (tree: ReactTestRenderer) =>
    tree.root.findByType("Pressable" as unknown as React.ElementType);

  it("draws in house gold when asked, whatever the chapter's accent", () => {
    const tree = render(<BackRow house label="Back" onPress={vi.fn()} />);

    // `gold.askText`, the board's `‹ Back` gold on s02, not the purple mock.
    expect(labelText(tree).props.children).toBe("Back");
    expect(arrowColor(tree)).toBe("#F4CB63");
  });

  it("runs its own step back instead of navigating, under the label it's given", () => {
    const onPress = vi.fn();
    const tree = render(
      <BackRow
        house
        label="Back"
        accessibilityLabel="Back to the choices"
        onPress={onPress}
      />,
    );
    const row = pressable(tree);

    expect(row.props.accessibilityLabel).toBe("Back to the choices");
    act(() => {
      row.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(vi.mocked(useRouter)().navigate).not.toHaveBeenCalled();
  });

  it("dims and holds while disabled, as while a sign-in is in flight", () => {
    const tree = render(
      <BackRow house label="Back" onPress={vi.fn()} disabled />,
    );
    const row = pressable(tree);

    expect(row.props.disabled).toBe(true);
    expect(row.props.accessibilityState).toEqual({ disabled: true });
    const capsule = tree.root.findByType(GlassSurface);
    expect(flatStyle(capsule.props.style)).toEqual(
      expect.objectContaining({ opacity: 0.5 }),
    );
  });
});
