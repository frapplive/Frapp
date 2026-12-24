import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import drawn from "../../scripts/house-stills.json";

const { stamp } = createRequire(import.meta.url)(
  "../../scripts/house-stills.cjs",
) as { stamp: () => string };

describe("the house's still pictures", () => {
  it("are of the house packages/house-scene draws now", () => {
    expect(
      drawn.stamp,
      "The house changed. Draw its stills again, look at them, and commit them: node scripts/house-stills.cjs, in apps/mobile",
    ).toBe(stamp());
  });
});
