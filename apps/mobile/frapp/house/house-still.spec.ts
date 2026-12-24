import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { phoneUnit, streetStands } from "@repo/house-scene/stands";
import { stillPlace } from "./house-still";
import drawn from "./house-stills.json";

const { stamp } = createRequire(import.meta.url)(
  "../../scripts/house-stills.cjs",
) as { stamp: () => string };
const STILL = drawn.still;

describe("the house's still pictures", () => {
  it("are of the house packages/house-scene draws now", () => {
    expect(
      drawn.stamp,
      "The house changed. Draw its stills again, look at them, and commit them: node scripts/house-stills.cjs, in apps/mobile",
    ).toBe(stamp());
  });

  const WINDOWS = [
    { width: 375, height: 667 },
    { width: 402, height: 874 },
    { width: 412, height: 915 },
    { width: 360, height: 800 },
    { width: 360, height: 640 },
  ];

  it("have the house where the drawing will put it, with no gap over it", () => {
    for (const window of WINDOWS) {
      const short = window.height < window.width * 2;
      const { high, top, bottom } = short ? STILL.short : STILL.street;
      const own = streetStands(phoneUnit(STILL.wide), high, {
        top,
        bottom,
        left: 0,
      });
      for (const words of [250, 320]) {
        const free = { top: 40, bottom: words };
        const at = stillPlace(window, free, "street");
        const live = streetStands(phoneUnit(window.width), window.height, {
          ...free,
          left: 0,
        });
        const by = at.width / STILL.wide;
        expect(at.top + own.top * by).toBeCloseTo(live.top, 0);
        expect(own.scale * by).toBeCloseTo(live.scale, 5);
        expect(at.top).toBeLessThanOrEqual(0);
        expect(at.top + at.height).toBeGreaterThan(window.height - words);
      }
    }
  });

  it("have the room's dark where the words start, or over them", () => {
    const { high, bottom } = STILL.room;
    for (const window of WINDOWS)
      for (const words of [250, 320, 520]) {
        const at = stillPlace(window, { top: 40, bottom: words }, "room");
        const dark = at.top + ((high - bottom) * at.width) / STILL.wide;
        expect(dark).toBeLessThanOrEqual(window.height - words + 1);
      }
  });

  it("fill the screen with the light inside the door", () => {
    for (const window of WINDOWS) {
      const at = stillPlace(window, { top: 0, bottom: 0 }, "light");
      expect(at.top).toBeLessThanOrEqual(0);
      expect(at.left).toBeLessThanOrEqual(0);
      expect(at.top + at.height).toBeGreaterThanOrEqual(window.height - 1);
      expect(at.left + at.width).toBeGreaterThanOrEqual(window.width - 1);
    }
  });
});
