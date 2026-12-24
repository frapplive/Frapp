import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { linkPicture } from "./link-picture";
import drawing from "./link-picture.json";

const { stamp } = createRequire(import.meta.url)(
  "../scripts/link-picture.cjs",
) as { stamp: () => string };

describe("the picture on an invite link's card", () => {
  it("is of the house as it is drawn now", () => {
    expect(
      drawing.stamp,
      "The house changed. Draw the picture again, look at it, and commit it: node scripts/link-picture.cjs, in packages/house-scene",
    ).toBe(stamp());
  });

  it("writes the chapter's letters on the flag and over the door, where the smallest card shows them", () => {
    const { letters, paint, width } = linkPicture({
      accent: "#a6192e",
      letters: "KTG",
    });
    expect(letters.map(({ text }) => text)).toEqual(["KTG", "KTG"]);
    for (const [at, { box }] of letters.entries()) {
      const { box: cloth } = paint[at]!;
      expect(box.top).toBeGreaterThan(cloth.top);
      expect(box.top + box.height).toBeLessThan(cloth.top + cloth.height);
      expect(cloth.left + cloth.width).toBeLessThan(width);
      expect(cloth.top + cloth.height).toBeLessThan(width);
    }
  });

  it("makes longer letters smaller, and none where there are none", () => {
    const size = (letters: string | null) =>
      linkPicture({ accent: "#a6192e", letters }).letters.map(
        ({ box }) => box.height,
      );
    expect(size("THETA")[0]).toBeLessThan(size("KTG")[0]!);
    expect(size("KTG")[0]).toBeLessThan(size("KT")[0]!);
    expect(size(null)).toEqual([]);
  });

  it("has letters that read on a light color and on a dark one", () => {
    const ink = (accent: string) =>
      linkPicture({ accent, letters: "KT" }).letters[0]!.colour;
    expect(ink("#f2c94c")).not.toBe(ink("#0a1f44"));
  });
});
