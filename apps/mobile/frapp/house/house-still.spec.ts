import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import drawn from "../../scripts/house-stills.json";
import { STILL, stillRise } from "./house-still";

const { stamp, still } = createRequire(import.meta.url)(
  "../../scripts/house-stills.cjs",
) as { stamp: () => string; still: typeof STILL };

describe("the house's still pictures", () => {
  it("are of the house packages/house-scene draws now", () => {
    expect(
      drawn.stamp,
      "The house changed. Draw its stills again, look at them, and commit them: node scripts/house-stills.cjs, in apps/mobile",
    ).toBe(stamp());
    expect(STILL).toEqual(still);
  });

  it("go up with the words, so none is read on the house itself", () => {
    const own = { width: STILL.wide, height: STILL.high };
    expect(stillRise(own, STILL.words)).toBe(0);
    expect(stillRise(own, 260)).toBe(0);
    expect(stillRise(own, 520)).toBe(200);
    // Wider for its height: the picture is bigger, and cut at its top and foot.
    const small = { width: 375, height: 667 };
    expect(stillRise(small, 500)).toBeGreaterThan(200);
  });
});
