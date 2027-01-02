import {
  NavigationContainerRefContext,
  NavigationContext,
} from "expo-router/react-navigation";
import { type ReactNode, useEffect, useState } from "react";
import { BackHandler, Keyboard, Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskHost } from "@/frapp/ui/ask-host";
import { useInFront } from "@repo/ui/phone/in-front";
import {
  isLayerOpen,
  Layer,
  LayerHost,
  useScreenCovered,
} from "@repo/ui/phone/layer";
import { Sheet } from "@repo/ui/phone/sheet";
import { ask } from "@/lib/ask";
import { fakePages, fakeScreen } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";

const listen = vi.mocked(BackHandler.addEventListener);
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  listen.mockClear();
  vi.mocked(Keyboard.dismiss).mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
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

/**
 * A layer whose screen another one covers (#9064): a tapped notification or
 * a link opened its page underneath an open sheet, menu or photo.
 */
describe("Layer, once another screen covers its own", () => {
  let screen = fakeScreen();
  beforeEach(() => {
    screen = fakeScreen();
  });

  const draw = (on: ReactNode) =>
    act(() => {
      tree = create(
        <LayerHost>
          <NavigationContext.Provider value={screen.navigation as never}>
            {on}
          </NavigationContext.Provider>
        </LayerHost>,
      );
    });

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

  it("tells what opens a page whether one is over the page in front", () => {
    draw(
      <>
        <Layer onBack={vi.fn()}>
          <Text>A sheet</Text>
        </Layer>
        <Layer onBack={vi.fn()}>
          <Text>Its menu</Text>
        </Layer>
      </>,
    );
    expect(isLayerOpen()).toBe(true);
    act(() => screen.blur());
    expect(isLayerOpen()).toBe(false);
    act(() => screen.focus());
    expect(isLayerOpen()).toBe(true);
    act(() => tree!.unmount());
    expect(isLayerOpen()).toBe(false);
  });

  it("tells the screen it is over as it comes and goes", () => {
    const seen: boolean[] = [];
    function OnScreen() {
      const covered = useScreenCovered();
      useEffect(() => void seen.push(covered), [covered]);
      return null;
    }
    const drawn = (layer: ReactNode) => (
      <LayerHost>
        <NavigationContext.Provider value={screen.navigation as never}>
          <OnScreen />
          {layer}
        </NavigationContext.Provider>
      </LayerHost>
    );
    act(() => {
      tree = create(drawn(null));
    });
    // A toast is over nothing.
    act(() => tree!.update(drawn(<Layer passive>{null}</Layer>)));
    expect(seen).toEqual([false]);
    act(() => tree!.update(drawn(<Layer onBack={vi.fn()}>{null}</Layer>)));
    expect(seen).toEqual([false, true]);
    act(() => screen.blur());
    expect(seen).toEqual([false, true, false]);
    act(() => screen.focus());
    act(() => tree!.update(drawn(null)));
    expect(seen).toEqual([false, true, false, true, false]);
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
});

/**
 * What the app's layout draws above every page: a member's card, What's new,
 * a toast, a question. The screen around it never changes, so it goes by the
 * page it came up over.
 */
describe("Layer, drawn above the pages", () => {
  let pages = fakePages("channel-1");
  beforeEach(() => {
    pages = fakePages("channel-1");
  });
  const draw = (above: ReactNode) =>
    act(() => {
      tree = create(
        <NavigationContainerRefContext.Provider
          value={pages.container as never}
        >
          <LayerHost>{above}</LayerHost>
        </NavigationContainerRefContext.Provider>,
      );
    });

  it("leaves with the page it came up over, and comes back with it", () => {
    const close = vi.fn();
    draw(
      <Sheet open onClose={close} label="A member's card">
        <Text>Cole Hartman</Text>
      </Sheet>,
    );
    expect(shown()).toEqual([true]);
    act(() => pages.push("channel-2"));
    expect(shown()).toEqual([false]);
    expect(pressBack()).toBe(false);
    act(() => pages.back());
    expect(shown()).toEqual([true]);
    expect(close).not.toHaveBeenCalled();
  });

  it("closes once that page is gone, asking nothing", () => {
    const close = vi.fn();
    const stepBack = vi.fn();
    draw(
      <Sheet
        open
        onClose={close}
        onStepBack={stepBack}
        changed
        title="Mute Cole"
      >
        <Text>Why?</Text>
      </Sheet>,
    );
    act(() => pages.replace("channel-2"));
    expect(shown()).toEqual([false]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(stepBack).not.toHaveBeenCalled();
  });

  it("belongs to the screen that opened it, whichever page was in front then", () => {
    const close = vi.fn();
    const screen = fakeScreen();
    screen.blur();
    pages.push("channel-2");
    draw(
      <NavigationContext.Provider value={screen.navigation as never}>
        <Layer onBack={close}>
          <Text>Not sent</Text>
        </Layer>
      </NavigationContext.Provider>,
    );
    expect(shown()).toEqual([false]);
    act(() => {
      pages.back();
      screen.focus();
    });
    expect(shown()).toEqual([true]);
    expect(close).not.toHaveBeenCalled();
  });

  it("keeps a toast and the app's own question over every page", async () => {
    draw(
      <>
        <Layer passive>
          <Text>Message sent</Text>
        </Layer>
        <AskHost />
      </>,
    );
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = ask({ title: "Switch chapter?", confirmLabel: "Switch" });
    });
    // No page would come up over either.
    expect(isLayerOpen()).toBe(false);
    act(() => pages.push("channel-2"));
    expect(shown("passive-layer")).toEqual([true]);
    expect(shown()).toEqual([true]);
    act(() => pages.back());
    act(() => pages.replace("channel-3"));
    expect(shown()).toEqual([true]);
    act(() => {
      pressBack();
    });
    await expect(answer).resolves.toBe(false);
    expect(shown()).toEqual([]);
  });
});
