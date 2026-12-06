import { describe, expect, it } from "vitest";
import { reactionPick, reactionSpelling } from "./reaction-spelling";

const THUMBS_CATALOGUE = "👍️"; // the picker's spelling, with U+FE0F
const THUMBS_CHIP = "👍";

describe("reactionPick", () => {
  it("joins the chip already on the message, in its spelling", () => {
    const message = { reactions: { [`reaction:${THUMBS_CHIP}`]: ["u1"] } };
    expect(reactionSpelling(message, THUMBS_CATALOGUE)).toBe(THUMBS_CHIP);
    expect(reactionPick(message, THUMBS_CATALOGUE, "u2")).toEqual({
      emoji: THUMBS_CHIP,
      adds: true,
    });
  });

  it("spells a quick reaction the quick row's way with no chip yet", () => {
    expect(reactionSpelling({ reactions: {} }, THUMBS_CATALOGUE)).toBe(
      THUMBS_CHIP,
    );
  });

  it("is a take-back, not an add, when the viewer already reacted", () => {
    const message = { reactions: { [`reaction:${THUMBS_CHIP}`]: ["u2"] } };
    expect(reactionPick(message, THUMBS_CATALOGUE, "u2").adds).toBe(false);
  });

  it("keeps an emoji with no other spelling as it is", () => {
    expect(reactionPick({ reactions: {} }, "🔥", "u2")).toEqual({
      emoji: "🔥",
      adds: true,
    });
  });
});
