import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

import { placedOffset, placeInSeen, seenFrame } from "./list-frame";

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
