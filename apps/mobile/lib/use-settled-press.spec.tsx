import { useState } from "react";
import { Keyboard, Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettledPress } from "./use-settled-press";

/**
 * On an iPhone the tap on Send makes the correction the keyboard was holding,
 * and the change reaches JS just behind the press (#9105, timed on a
 * simulator).
 */
describe("a press that waits for the keyboard's last change", () => {
  const sent = vi.fn();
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
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
    act(() => {
      tree = create(<Box />);
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
    Platform.OS = "ios";
    vi.useRealTimers();
  });

  it("acts on the words with the correction in them", () => {
    act(() => press());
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
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
    act(() => press());
    expect(sent).toHaveBeenCalledOnce();
  });

  it("acts at once on Android", () => {
    Platform.OS = "android";
    act(() => press());
    expect(sent).toHaveBeenCalledOnce();
  });
});
