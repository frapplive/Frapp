import { describe, expect, it } from "vitest";
import { CONVERSATION_SKELETON_SHAPES } from "./conversation-skeleton";

/** How tall a shape draws on average, as measured on web and the phone. */
const SHAPE = { web: 64, phone: 55 };
/** A 4K window, and the tallest iPad stood up. */
const SCREEN = { web: 2160, phone: 1376 };

describe("the conversation's skeleton", () => {
  // A short conversation starts at the top (#9180): with room over the
  // skeleton it would seem to come from the foot.
  it("fills any screen", () => {
    const count = CONVERSATION_SKELETON_SHAPES.length;
    expect(count * SHAPE.web).toBeGreaterThan(SCREEN.web);
    expect(count * SHAPE.phone).toBeGreaterThan(SCREEN.phone);
  });
});
