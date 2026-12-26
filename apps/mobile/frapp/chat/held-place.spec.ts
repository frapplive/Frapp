import { describe, expect, it } from "vitest";
import { HELD_GAP, heldPlace } from "./held-place";

/** A screen read between 60 and 800, with 56 of reactions over the message. */
const at = { over: 56, menu: 300, ceiling: 60, seen: 0, floor: 800 };

describe("where a held message is read (#9165)", () => {
  it("leaves one with room over and under it where it was", () => {
    expect(heldPlace({ y: 200, height: 80 }, at)).toEqual({
      top: 200,
      height: 80,
      shift: 0,
    });
  });

  it("lifts one near the foot just until its menu fits under it", () => {
    const place = heldPlace({ y: 700, height: 80 }, at);
    expect(place.top + place.height + HELD_GAP + at.menu).toBe(at.floor);
    expect(place.shift).toBe(place.top - 700);
  });

  it("brings one near the top down until its reactions fit over it", () => {
    expect(heldPlace({ y: 70, height: 80 }, at)).toEqual({
      top: 116,
      height: 80,
      shift: 46,
    });
  });

  it("keeps what fits of one too tall for the screen, of what was read", () => {
    const room = at.floor - at.menu - HELD_GAP - (at.ceiling + at.over);
    // Its start is on the screen: it is read from there.
    expect(heldPlace({ y: 150, height: 900 }, at)).toEqual({
      top: 116,
      height: room,
      shift: -34,
    });
    // It runs in from over the top: the conversation stays where it was.
    expect(heldPlace({ y: -300, height: 1000 }, at).shift).toBe(0);
    // Only its end is left on the screen: that comes down into the room.
    const end = heldPlace({ y: -700, height: 900 }, at);
    expect(-700 + end.shift + 900).toBe(end.top + end.height);
  });

  it("keeps a third of the room, whole where that is enough, under a menu as tall as the screen", () => {
    const menu = 700;
    const third = (at.floor - at.ceiling - at.over) / 3;
    expect(
      heldPlace({ y: 200, height: 400 }, { ...at, menu }).height,
    ).toBeCloseTo(third);
    expect(heldPlace({ y: 200, height: 80 }, { ...at, menu }).height).toBe(80);
  });

  it("never reads one under the conversation's header, with nothing over it", () => {
    const place = heldPlace(
      { y: 70, height: 200 },
      { ...at, over: 0, seen: 118 },
    );
    expect(place).toEqual({ top: 118, height: 200, shift: 48 });
  });
});
