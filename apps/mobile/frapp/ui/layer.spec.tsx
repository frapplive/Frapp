import { NavigationContext } from "expo-router/react-navigation";
import { type ReactNode, useState } from "react";
import { BackHandler, Keyboard, Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useInFront } from "@/frapp/ui/in-front";
import { Layer, LayerHost } from "@/frapp/ui/layer";
import { fakeScreen } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";

/**
 * A layer whose screen another one covers (#9064): a tapped notification or
 * a link opened its page underneath an open sheet, menu or photo.
 */
describe("Layer, once another screen covers its own", () => {
  const listen = vi.mocked(BackHandler.addEventListener);
  let tree: ReactTestRenderer | undefined;
  let screen = fakeScreen();
  beforeEach(() => {
    screen = fakeScreen();
    listen.mockClear();
    vi.mocked(Keyboard.dismiss).mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  /** `on` is drawn by the screen the spec moves, `off` by none. */
  const draw = (on: ReactNode, off: ReactNode = null) =>
    act(() => {
      tree = create(
        <LayerHost>
          <NavigationContext.Provider value={screen.navigation as never}>
            {on}
          </NavigationContext.Provider>
          {off}
        </LayerHost>,
      );
    });

  const host = (testID: string) =>
    tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === testID,
    );
  const shown = (testID = "layer") =>
    host(testID).map((layer) => {
      const drawn = flatStyle(layer.props.style).opacity !== 0;
      // Clear and pressable, or drawn and dead, is neither.
      expect(layer.props.pointerEvents).toBe(drawn ? "box-none" : "none");
      return drawn;
    });
  /** Android's back: the handler added last answers first. */
  const pressBack = () =>
    listen.mock.calls
      .map(([, handler]) => handler as () => boolean)
      .reverse()
      .some((handler) => handler());

  it("is neither drawn nor pressed there, and leaves that screen to a screen reader", () => {
    draw(
      <Layer onBack={vi.fn()} onOutside={vi.fn()}>
        <Text>A sheet</Text>
      </Layer>,
    );
    expect(shown()).toEqual([true]);
    expect(host("layer-dim")).toHaveLength(1);
    act(() => screen.blur());
    expect(shown()).toEqual([false]);
    expect(host("layer")[0]!.props.accessibilityElementsHidden).toBe(true);
    expect(host("layer-dim")).toHaveLength(0);
    expect(
      host("layer-host-screen")[0]!.props.accessibilityElementsHidden,
    ).toBe(false);
  });

  it("comes back as it was left", () => {
    let type: (words: string) => void = () => {};
    function Draft() {
      const [words, setWords] = useState("");
      type = setWords;
      return <Text testID="draft">{words}</Text>;
    }
    draw(
      <Layer onBack={vi.fn()}>
        <Draft />
      </Layer>,
    );
    act(() => type("Bring a guest"));
    act(() => screen.blur());
    act(() => screen.focus());
    expect(shown()).toEqual([true]);
    expect(host("draft")[0]!.props.children).toBe("Bring a guest");
  });

  it("leaves Android's back to that screen, and answers in the same order after", () => {
    const closeSheet = vi.fn();
    const closeMenu = vi.fn();
    draw(
      <>
        <Layer onBack={closeSheet}>
          <Text>A sheet</Text>
        </Layer>
        <Layer onBack={closeMenu}>
          <Text>Its menu</Text>
        </Layer>
      </>,
    );
    act(() => screen.blur());
    expect(pressBack()).toBe(false);
    act(() => screen.focus());
    expect(pressBack()).toBe(true);
    expect(closeMenu).toHaveBeenCalledTimes(1);
    expect(closeSheet).not.toHaveBeenCalled();
  });

  it("takes a layer opened inside it along, and tells what it holds", () => {
    let front: boolean | undefined;
    function Inside() {
      front = useInFront();
      return null;
    }
    draw(
      <Layer onBack={vi.fn()}>
        <Inside />
        <Layer onBack={vi.fn()} onOutside={vi.fn()}>
          <Text>Discard your changes?</Text>
        </Layer>
      </Layer>,
    );
    expect(shown()).toEqual([true, true]);
    expect(front).toBe(true);
    act(() => screen.blur());
    expect(shown()).toEqual([false, false]);
    expect(front).toBe(false);
    act(() => screen.focus());
    expect(shown()).toEqual([true, true]);
  });

  it("puts the keyboard away as it goes, once", () => {
    draw(
      <Layer onBack={vi.fn()}>
        <Text>A sheet</Text>
      </Layer>,
    );
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
    act(() => screen.blur());
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
    act(() => screen.focus());
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves the keyboard alone when it opens behind that screen", () => {
    screen.blur();
    draw(
      <Layer onBack={vi.fn()}>
        <Text>A sheet</Text>
      </Layer>,
    );
    expect(shown()).toEqual([false]);
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
  });

  it("goes over every screen when no screen opened it", () => {
    draw(
      null,
      <Layer passive>
        <Text>Message sent</Text>
      </Layer>,
    );
    act(() => screen.blur());
    expect(shown("passive-layer")).toEqual([true]);
  });
});
