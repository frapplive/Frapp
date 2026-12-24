/** @vitest-environment jsdom */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { AccessibilityInfo } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReduceMotion } from "./use-reduce-motion";

const listeners = vi.mocked(AccessibilityInfo.addEventListener);
const seen = vi.fn<(reduced: boolean) => void>();

function Probe() {
  seen(useReduceMotion());
  return null;
}

function mount(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<Probe />);
  });
  return tree;
}

/** What the system calls when the member flips the setting. */
function change(): (enabled: boolean) => void {
  const [, changed] = listeners.mock.calls.find(
    ([event]) => (event as string) === "reduceMotionChanged",
  )! as unknown as [string, (enabled: boolean) => void];
  return changed;
}

beforeEach(() => {
  listeners.mockClear();
  seen.mockClear();
});

describe("useReduceMotion", () => {
  it("starts from the setting at launch", () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    try {
      mount();
      expect(seen).toHaveBeenLastCalledWith(true);
    } finally {
      vi.mocked(useReducedMotion).mockReturnValue(false);
    }
  });

  it("follows the setting as it changes, not as it was at launch", () => {
    mount();
    expect(seen).toHaveBeenLastCalledWith(false);
    act(() => change()(true));
    expect(seen).toHaveBeenLastCalledWith(true);
    act(() => change()(false));
    expect(seen).toHaveBeenLastCalledWith(false);
  });

  it("reads the setting when it mounts", async () => {
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(
      true,
    );
    await act(async () => {
      create(<Probe />);
    });
    expect(seen).toHaveBeenLastCalledWith(true);
  });

  it("stops listening when it unmounts", () => {
    const tree = mount();
    const index = listeners.mock.calls.findIndex(
      ([event]) => (event as string) === "reduceMotionChanged",
    );
    // The stub hands each listener a fresh subscription.
    const subscription = listeners.mock.results[index]!.value as {
      remove: () => void;
    };
    expect(vi.mocked(subscription.remove)).not.toHaveBeenCalled();
    act(() => tree.unmount());
    expect(vi.mocked(subscription.remove)).toHaveBeenCalledTimes(1);
  });

  // The first read is asked at mount. A member who turns Reduce Motion on
  // before it answers has said something newer than the answer.
  it("keeps a change it heard over a first read that answers after it", async () => {
    let answer!: (enabled: boolean) => void;
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    mount();
    act(() => change()(true));
    await act(async () => {
      answer(false);
    });
    expect(seen).toHaveBeenLastCalledWith(true);
  });
});
