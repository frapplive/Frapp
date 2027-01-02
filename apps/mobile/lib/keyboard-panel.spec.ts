import { describe, expect, it } from "vitest";
import { panelLetsGo, panelRestHeight, seatHeight } from "./keyboard-panel";

describe("a panel in the keyboard's place (#9544)", () => {
  it.each([
    // [keyboard, panel shown, panel at rest, what the bar stands on]
    [0, 0, 336, 0], // both down
    [336, 0, 336, 336], // the keyboard alone
    [0, 336, 336, 336], // the panel alone
    [336, 336, 336, 336], // one taking the other's place
    [0, 800, 336, 336], // pulled up: the bar stays where it was
    [0, 120, 336, 120], // pulled down: the bar goes with it
    [400, 336, 336, 400], // a taller keyboard
  ])(
    "keyboard %i, panel %i of %i: stands on %i",
    (keyboard, shown, rest, seat) => {
      expect(seatHeight(keyboard, shown, rest)).toBe(seat);
    },
  );

  it("stands as tall as the keyboard last did", () => {
    expect(
      panelRestHeight({ keyboard: 336, windowHeight: 874, least: 300 }),
    ).toBe(336);
  });

  it("takes about two fifths of the window before any keyboard has shown", () => {
    expect(
      panelRestHeight({ keyboard: 0, windowHeight: 874, least: 300 }),
    ).toBe(350);
  });

  it("is never too short for two rows, and never over half the window", () => {
    // A short keyboard (a hardware one's bar).
    expect(
      panelRestHeight({ keyboard: 60, windowHeight: 874, least: 332 }),
    ).toBe(332);
    // A window split in two: half of it, even if two rows want more.
    expect(
      panelRestHeight({ keyboard: 336, windowHeight: 500, least: 332 }),
    ).toBe(250);
    expect(
      panelRestHeight({ keyboard: 500, windowHeight: 874, least: 332 }),
    ).toBe(437);
  });

  it("lets go at once under a keyboard as tall, and glides down to a shorter one", () => {
    expect(panelLetsGo(336, 336)).toBe("cut");
    expect(panelLetsGo(335.5, 336)).toBe("cut");
    expect(panelLetsGo(400, 336)).toBe("cut");
    expect(panelLetsGo(291, 336)).toBe("glide");
  });
});
