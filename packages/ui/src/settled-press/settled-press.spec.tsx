import { useState } from "react";
import { Keyboard } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettledPress } from "./settled-press.phone";

/**
 * On an iPhone the tap on Send makes the correction the keyboard was holding,
 * and the change reaches JS just behind the press (#9105, timed on a
 * simulator).
 */
describe("a press that waits for the keyboard's last change", () => {
  const sent = vi.fn();
  const isVisible = vi.spyOn(Keyboard, "isVisible");
  let tree: ReactTestRenderer | undefined;
  let press: () => void;
  let type: (words: string) => void;

  function Box() {
    const [words, setWords] = useState("go to mcdonalds");
    type = setWords;
    press = useSettledPress(() => sent(words));
    return null;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sent.mockClear();
    isVisible.mockReturnValue(true);
    act(() => {
      tree = create(<Box />);
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    isVisible.mockReturnValue(false);
    vi.useRealTimers();
  });

  it("acts on the words with a correction that comes well after the press", () => {
    act(() => press());
    act(() => {
      vi.advanceTimersByTime(40);
    });
    expect(sent).not.toHaveBeenCalled();
    act(() => type("go to McDonald’s"));
    act(() => {
      vi.runAllTimers();
    });
    expect(sent.mock.calls).toEqual([["go to McDonald’s"]]);
  });

  it("acts once for a second press while it waits, and again for one after", () => {
    act(() => press());
    act(() => press());
    act(() => {
      vi.runAllTimers();
    });
    expect(sent).toHaveBeenCalledOnce();
    act(() => press());
    act(() => {
      vi.runAllTimers();
    });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("still acts when what was pressed leaves the screen meanwhile", () => {
    act(() => press());
    act(() => tree?.unmount());
    tree = undefined;
    vi.runAllTimers();
    expect(sent).toHaveBeenCalledOnce();
  });

  it("acts at once with the keyboard down", () => {
    isVisible.mockReturnValue(false);
    act(() => press());
    expect(sent).toHaveBeenCalledOnce();
  });
});
