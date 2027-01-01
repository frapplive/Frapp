/** @vitest-environment jsdom */
import React, { act } from "react";
import { create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { stackScreen } from "@/test/stack-screen";
import { screenBelowName, useHoldSwipeBack } from "./back-target";

/**
 * `spec/ui/mobile/navigation.md` § Going back: a drawn back control pops the
 * stack exactly as the iOS edge swipe and Android's back do.
 */

describe("screenBelowName", () => {
  const top = { key: "top", name: "event-details" };

  it("is null at the bottom of the stack", () => {
    expect(screenBelowName([top], "top")).toBeNull();
    expect(screenBelowName([top], "missing")).toBeNull();
  });

  it("names a pushed screen under it by its route", () => {
    expect(
      screenBelowName([{ key: "n", name: "notifications" }, top], "top"),
    ).toBe("notifications");
  });

  it("names the tabs by the tab they show", () => {
    const tabs = (extra: object) => ({ key: "t", name: "(tabs)", ...extra });
    expect(
      screenBelowName(
        [
          tabs({
            state: {
              index: 3,
              routes: [
                { name: "index" },
                { name: "events" },
                { name: "tasks" },
                { name: "more" },
              ],
            },
          }),
          top,
        ],
        "top",
      ),
    ).toBe("more");
    expect(
      screenBelowName([tabs({ params: { screen: "events" } }), top], "top"),
    ).toBe("events");
    // Anchored under a cold link and never rendered: its first route.
    expect(screenBelowName([tabs({}), top], "top")).toBe("chat");
  });
});

describe("useHoldSwipeBack", () => {
  function Holder({ hold }: { hold: boolean }) {
    useHoldSwipeBack(hold);
    return null;
  }

  it("turns the swipe off while held and back on when released", () => {
    // One screen across renders: the same navigation, as a re-render has.
    const { navigation } = stackScreen([{ name: "(tabs)" }], null);
    const at = (hold: boolean) =>
      stackScreen(
        [{ name: "(tabs)" }],
        <Holder hold={hold} />,
        "stack",
        navigation,
      ).element;

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(at(false));
    });
    expect(navigation.setOptions).not.toHaveBeenCalled();

    act(() => tree.update(at(true)));
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });

    act(() => tree.update(at(false)));
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: true,
    });
  });

  it("holds the outer stack too, which owns the swipe for a pushed group", () => {
    // Starting a chapter sits in `(auth)`, pushed as a group over the app: the
    // root stack's swipe pops the whole group.
    const outer = { setOptions: vi.fn() };
    const { navigation, element } = stackScreen(
      [{ name: "find" }],
      <Holder hold />,
    );
    Object.assign(navigation, { getParent: () => outer });
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(element);
    });
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });
    expect(outer.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });

    act(() => tree.unmount());
    expect(outer.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: true,
    });
  });

  it("is a no-op with no navigator", () => {
    expect(() =>
      act(() => {
        create(<Holder hold />);
      }),
    ).not.toThrow();
  });
});
