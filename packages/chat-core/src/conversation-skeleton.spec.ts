import { describe, expect, it } from "vitest";
import { conversationShapes } from "./conversation-skeleton";

/** How tall a shape draws on average, by the row's own measures. */
const SHAPE = {
  cozy: { web: 64, phone: 50 },
  compact: { web: 32, phone: 32 },
};
/** A 4K window, and the tallest iPad stood up. */
const SCREEN = { web: 2160, phone: 1376 };

describe("the conversation's skeleton", () => {
  // A short conversation starts at the top (#9180): with room over the
  // skeleton it would seem to come from the foot.
  it.each(["cozy", "compact"] as const)("fills any screen in %s", (density) => {
    const count = conversationShapes(density === "compact").length;
    expect(count * SHAPE[density].web).toBeGreaterThan(SCREEN.web);
    expect(count * SHAPE[density].phone).toBeGreaterThan(SCREEN.phone);
  });
});
