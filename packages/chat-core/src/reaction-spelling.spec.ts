import { describe, expect, it, vi } from "vitest";
import {
  reactionPick,
  reactionSpelling,
  reactionToggle,
} from "./reaction-spelling";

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

describe("reactionToggle", () => {
  const press = (viewerId: string | null) => {
    const react = vi.fn(async () => undefined);
    const unreact = vi.fn(async () => undefined);
    reactionToggle(
      viewerId,
      react,
      unreact,
    )({ id: "m1", reactions: { "reaction:🔥": ["u1", "u2"] } }, "🔥");
    return { react: react.mock.calls, unreact: unreact.mock.calls };
  };

  it("takes the viewer's own reaction back", () => {
    expect(press("u2")).toEqual({ react: [], unreact: [["m1", "🔥"]] });
  });

  it("adds one to a chip only others are on", () => {
    expect(press("u3")).toEqual({ react: [["m1", "🔥"]], unreact: [] });
    expect(press(null).unreact).toEqual([]);
  });
});
