// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stamp } from "../../scripts/join-card.mjs";
import house from "./house.json";

describe("the house drawn ahead of time for the join link's picture", () => {
  it("is the one packages/house-scene draws now", () => {
    expect(
      house.stamp,
      "The house or its letters changed. Draw the pictures again, look at them, and commit them: node scripts/join-card.mjs, in apps/web",
    ).toBe(stamp());
  });

  it.each(["house-chapter.png", "house-frapp.png"])(
    "is as big as the picture it goes in: %s",
    (file) => {
      const png = readFileSync(join(import.meta.dirname, file));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
      // Chat apps give up on a heavy one.
      expect(png.byteLength).toBeLessThan(400_000);
    },
  );

  it("has a place for the chapter's colour on the flag, the seal and the door, one under the other", () => {
    expect(house.parts).toHaveLength(3);
    const [flag, seal, door] = house.parts.map(({ box }) => box);
    expect(flag!.y + flag!.height).toBeLessThan(seal!.y);
    expect(seal!.y + seal!.height).toBeLessThan(door!.y);
  });
});
