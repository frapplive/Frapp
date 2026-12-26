import { createElement } from "react";
import { Keyboard } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { size } from "@repo/theme/phone";

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import {
  HELD_CLEARANCE,
  HELD_SETTLE_MS,
  heldLift,
  heldPlacement,
  heldRoom,
  placedOffset,
  placeInSeen,
  seenFrame,
  useHeldInView,
} from "./held-in-view";

/**
 * The stub's window: an iPhone 17's 874 points. The sheet takes 37% of it,
 * standing over the bar's own foot.
 */
const SHEET_TOP = 874 * (1 - 0.37) - size.floatingBarFoot;
const LIST = { top: 100, height: 650 };

describe("placing a row where it shows, under floating chrome (#7834)", () => {
  // A 100-point header over the top, a 90-point composer over the foot.
  const chrome = { top: 100, bottom: 90 };

  it("takes what the chrome covers off the list's frame", () => {
    expect(seenFrame({ top: 0, height: 874 }, chrome)).toEqual({
      top: 100,
      height: 684,
    });
  });

  it("puts a top placement under the header, a foot one over the composer, and the middle in the middle of what shows", () => {
    // scrollToIndex places a row at viewPosition × (length − row) +
    // viewOffset from the inverted list's foot.
    expect(placeInSeen({ viewPosition: 1 }, chrome).viewOffset).toBe(-100);
    expect(placeInSeen({ viewPosition: 0 }, chrome).viewOffset).toBe(90);
    expect(placeInSeen({ viewPosition: 0.5 }, chrome).viewOffset).toBe(-5);
    // An offset of its own is kept, on top.
    expect(
      placeInSeen({ viewPosition: 0, viewOffset: 40 }, chrome).viewOffset,
    ).toBe(130);
  });

  it("leaves a new message near the foot at the newest, not the header's height past it", () => {
    // An 874-point list; the composer's room (90) is the content's start.
    // The "New" line's row, the newest, 120 tall, asked to the top: it
    // can't come that far, so the list stays at the newest message.
    // `scrollToIndex` floored before taking the offset off: 100, the
    // header's height, which put that row under the composer.
    const top = placeInSeen({ viewPosition: 1 }, chrome);
    expect(placedOffset({ start: 90, length: 120 }, 874, top)).toBe(0);
    // Close enough to the top to need part of the way: only that part.
    expect(placedOffset({ start: 690, length: 120 }, 874, top)).toBe(36);
    // Far up the history: what `scrollToIndex` gives, 2000 − 754 + 100.
    expect(placedOffset({ start: 2000, length: 120 }, 874, top)).toBe(1346);
    // A foot placement over the composer: the row's start, less its room.
    const foot = placeInSeen({ viewPosition: 0 }, chrome);
    expect(placedOffset({ start: 90, length: 120 }, 874, foot)).toBe(0);
    expect(placedOffset({ start: 500, length: 120 }, 874, foot)).toBe(410);
    // A held newest message keeps its clearance over the sheet: below 0 by
    // the gap, as `scrollToIndex` takes it.
    const held = placeInSeen({ viewPosition: 0, viewOffset: 208 }, chrome);
    expect(placedOffset({ start: 290, length: 120 }, 874, held)).toBe(-8);
  });

  it("changes nothing where nothing floats", () => {
    const none = { top: 0, bottom: 0 };
    expect(placeInSeen({ viewPosition: 1 }, none).viewOffset).toBe(0);
    expect(seenFrame(LIST, none)).toEqual(LIST);
  });
});

describe("how far a held message moves (#6990)", () => {
  it("leaves a row already clear of the sheet", () => {
    expect(heldLift(LIST, { top: 300, height: 60 }, SHEET_TOP)).toBe(0);
  });

  it("lifts a row under the sheet until its bottom clears it", () => {
    const row = { top: 640, height: 60 };
    expect(heldLift(LIST, row, SHEET_TOP)).toBe(
      Math.round(700 - (SHEET_TOP - HELD_CLEARANCE)),
    );
  });

  it("brings down a row hidden past the list's top", () => {
    expect(heldLift(LIST, { top: 80, height: 60 }, SHEET_TOP)).toBe(-20);
  });

  it("brings a row too tall for the space in by its bottom edge", () => {
    const row = { top: 0, height: 800 };
    expect(heldLift(LIST, row, SHEET_TOP)).toBe(
      Math.round(800 - (SHEET_TOP - HELD_CLEARANCE)),
    );
    // Its top hidden past the list's, its bottom already clear of the
    // sheet: it stays by its bottom edge rather than coming down to its top.
    const clear = { top: 0, height: 500 };
    expect(heldLift(LIST, clear, SHEET_TOP)).toBe(
      Math.round(500 - (SHEET_TOP - HELD_CLEARANCE)),
    );
    expect(heldLift(LIST, clear, SHEET_TOP)).toBeLessThan(0);
  });

  it("places a lifted row's bottom just above the sheet, and a hidden top at the top", () => {
    expect(heldPlacement(LIST, { top: 640, height: 60 }, SHEET_TOP)).toEqual({
      viewPosition: 0,
      viewOffset: Math.round(750 - (SHEET_TOP - HELD_CLEARANCE)),
    });
    expect(heldPlacement(LIST, { top: 80, height: 60 }, SHEET_TOP)).toEqual({
      viewPosition: 1,
    });
    expect(heldPlacement(LIST, { top: 300, height: 60 }, SHEET_TOP)).toBeNull();
    // Too tall, top hidden: still by its bottom edge.
    expect(heldPlacement(LIST, { top: 0, height: 500 }, SHEET_TOP)).toEqual({
      viewPosition: 0,
      viewOffset: Math.round(750 - (SHEET_TOP - HELD_CLEARANCE)),
    });
  });

  it("makes room the height of what the sheet covers of the list", () => {
    expect(heldRoom(LIST, SHEET_TOP)).toBe(Math.round(750 - SHEET_TOP));
    expect(heldRoom({ top: 100, height: 300 }, SHEET_TOP)).toBe(0);
  });
});

describe("the timeline keeping a held message in view (#6990)", () => {
  let tree: ReactTestRenderer | undefined;
  const reveal = vi.fn();
  let rowTop = 640;
  let seen: ReturnType<typeof useHeldInView> | null = null;

  function Harness({ heldId }: { heldId: string | null }) {
    const held = useHeldInView(heldId, reveal);
    seen = held;
    return createElement(
      "View",
      { ref: held.wrap, testID: "wrap" },
      createElement("View", { ref: held.heldRow, testID: "row" }),
    );
  }
  const draw = async (heldId: string | null) => {
    const ui = createElement(Harness, { heldId });
    await act(async () => {
      if (tree) tree.update(ui);
      else
        tree = create(ui, {
          createNodeMock: (element) => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) =>
              (element.props as { testID?: string }).testID === "wrap"
                ? done(0, LIST.top, 402, LIST.height)
                : done(0, rowTop, 402, 60),
          }),
        });
    });
  };
  const settle = async () => {
    await act(async () => {
      vi.advanceTimersByTime(HELD_SETTLE_MS);
    });
    await act(async () => {
      vi.advanceTimersByTime(32);
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    reveal.mockReset();
    vi.mocked(Keyboard.dismiss).mockClear();
    rowTop = 640;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("closes the keyboard, then makes room and lifts a row near the foot once the sheet settles", async () => {
    await draw("m1");
    expect(Keyboard.dismiss).toHaveBeenCalled();
    // Nothing is measured or moved before the sheet has come to rest.
    expect(seen!.room).toBe(0);
    expect(reveal).not.toHaveBeenCalled();
    await settle();
    expect(seen!.room).toBe(heldRoom(LIST, SHEET_TOP));
    expect(reveal).toHaveBeenCalledWith("m1", {
      viewPosition: 0,
      viewOffset: Math.round(750 - (SHEET_TOP - HELD_CLEARANCE)),
    });
  });

  it("brings a row hidden past the top down to it", async () => {
    rowTop = 80;
    await draw("m1");
    await settle();
    expect(reveal).toHaveBeenCalledWith("m1", { viewPosition: 1 });
  });

  it("leaves a row already in view where it is", async () => {
    rowTop = 300;
    await draw("m1");
    await settle();
    expect(reveal).not.toHaveBeenCalled();
  });

  it("gives the room back, and moves nothing, once the sheet closes first", async () => {
    await draw("m1");
    await draw(null);
    await settle();
    expect(seen!.room).toBe(0);
    expect(reveal).not.toHaveBeenCalled();
  });

  it("gives the room back when the sheet closes after it settled", async () => {
    await draw("m1");
    await settle();
    expect(seen!.room).toBeGreaterThan(0);
    await draw(null);
    expect(seen!.room).toBe(0);
  });
});
