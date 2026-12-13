import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BID_WORDS } from "@repo/validation";
import { timing } from "@repo/theme/tokens";
import { HoldToAccept } from "./hold-to-accept";

/**
 * Hold to accept (Cutover 4.3, #6561; `M-Bid` 2): a press and hold fills the
 * button over 1.3 s and only then accepts; letting go early empties it; the
 * keyboard and a screen reader accept at once; Reduce Motion is a plain
 * press.
 */

type FakeAnimation = {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  currentTime: number;
  cancel: ReturnType<typeof vi.fn>;
  onfinish: (() => void) | null;
};

let animations: FakeAnimation[] = [];
let reduce = false;

beforeEach(() => {
  animations = [];
  reduce = false;
  Element.prototype.animate = vi.fn(function (
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const animation: FakeAnimation = {
      keyframes,
      options,
      currentTime: 0,
      cancel: vi.fn(),
      onfinish: null,
    };
    animations.push(animation);
    return animation as unknown as Animation;
  }) as unknown as Element["animate"];
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const button = () =>
  screen.getByRole("button", { name: BID_WORDS.holdToAccept });

describe("Hold to accept", () => {
  it("accepts only once the hold has filled", () => {
    const onAccept = vi.fn();
    render(<HoldToAccept onAccept={onAccept} />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    expect(animations).toHaveLength(1);
    expect(animations[0]!.options.duration).toBe(timing.holdToAccept);
    expect(onAccept).not.toHaveBeenCalled();
    act(() => animations[0]!.onfinish?.());
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("empties when let go early, and accepts nothing", () => {
    const onAccept = vi.fn();
    render(<HoldToAccept onAccept={onAccept} />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    animations[0]!.currentTime = timing.holdToAccept / 2;
    fireEvent.pointerUp(button(), { pointerId: 1 });
    expect(animations[0]!.cancel).toHaveBeenCalled();
    // The emptying runs from where the fill stood.
    expect(animations[1]!.keyframes[0]).toEqual({ transform: "scaleX(0.5)" });
    expect(animations[1]!.keyframes[1]).toEqual({ transform: "scaleX(0)" });
    // A pointer's click after the press never accepts by itself.
    fireEvent.click(button(), { detail: 1 });
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("accepts at once from Enter, Space or a screen reader's activation", () => {
    const onAccept = vi.fn();
    render(<HoldToAccept onAccept={onAccept} />);
    fireEvent.keyDown(button(), { key: "Enter" });
    expect(onAccept).toHaveBeenCalledTimes(1);
    cleanup();

    const second = vi.fn();
    render(<HoldToAccept onAccept={second} />);
    fireEvent.keyDown(button(), { key: " " });
    expect(second).toHaveBeenCalledTimes(1);
    cleanup();

    const third = vi.fn();
    render(<HoldToAccept onAccept={third} />);
    fireEvent.click(button(), { detail: 0 });
    expect(third).toHaveBeenCalledTimes(1);
  });

  it("does nothing while the yes is in flight", () => {
    const onAccept = vi.fn();
    render(<HoldToAccept onAccept={onAccept} pending />);
    fireEvent.keyDown(button(), { key: "Enter" });
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    expect(onAccept).not.toHaveBeenCalled();
    expect(animations).toHaveLength(0);
    expect(button()).toHaveAttribute("aria-disabled", "true");
  });

  it("is a plain button with nothing filling under Reduce Motion", () => {
    reduce = true;
    const onAccept = vi.fn();
    render(<HoldToAccept onAccept={onAccept} />);
    expect(
      screen.queryByRole("button", { name: BID_WORDS.holdToAccept }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: BID_WORDS.accept }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(animations).toHaveLength(0);
  });
});
