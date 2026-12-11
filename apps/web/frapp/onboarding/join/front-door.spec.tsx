import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JOIN_WORDS } from "@repo/validation";
import { motion, timing } from "@repo/theme/tokens";
import { FrontDoor } from "./front-door";

/** The front door (Cutover 4.2, #6560): by itself after a beat, or Go inside. */

function prefersReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation(() => ({
      matches: reduce,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

const FACE = { name: "Jordan Reyes", photo: null };

beforeEach(() => {
  vi.useFakeTimers();
  prefersReducedMotion(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FrontDoor", () => {
  it("opens by itself after a short beat, then goes inside", () => {
    const onOpen = vi.fn();
    const onInside = vi.fn();
    render(<FrontDoor firstName="Jordan" face={FACE} onOpen={onOpen} onInside={onInside} />);
    expect(screen.getByRole("heading", { name: "You're in, Jordan." })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat - 1);
    });
    expect(onOpen).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(motion.context.duration + motion.signature.duration);
    });
    expect(onInside).toHaveBeenCalledTimes(1);
  });

  it("Go inside skips the wait, and the door opens once", () => {
    const onOpen = vi.fn();
    render(<FrontDoor firstName="Jordan" face={FACE} onOpen={onOpen} onInside={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: JOIN_WORDS.goInside }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-front-door="open"]')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat);
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("with less motion, shows the last frame still and goes on after the beat", () => {
    prefersReducedMotion(true);
    const onInside = vi.fn();
    const { container } = render(
      <FrontDoor firstName={null} face={FACE} onOpen={vi.fn()} onInside={onInside} />,
    );
    expect(screen.getByRole("heading", { name: "You're in." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: JOIN_WORDS.goInside }));
    // The light is in and the door's leaf gone: no animation runs.
    const light = container.querySelector(".fr\\:bg-house-glow")!;
    expect(light.className).not.toContain("fr:opacity-hidden");
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat);
    });
    expect(onInside).toHaveBeenCalledTimes(1);
  });
});
