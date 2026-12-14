import { describe, expect, it, vi } from "vitest";

// The phone's theme under a member's density (#7947; #6720): what every
// component's styles are built from.
vi.mock("@/frapp/shape", () => ({ SHAPE_IN_FORCE: "crisp" }));

describe("the phone's theme under a member's set", () => {
  it("draws with the set's insets, and everyone's corners", async () => {
    const { radius, sendCorner, size } = await import("./theme");
    expect(size.screenInset).toBe(10);
    // Corners are no longer the member's (#7947): buttons and one-line
    // fields are round, cards keep theirs.
    expect(radius.pane).toBe(20);
    expect(radius.control).toBe(12);
    expect(radius.button).toBe(radius.full);
    expect(radius.field).toBe(radius.full);
    expect(radius.composer).toBe(25);
    // What a set never touches stays the token's.
    expect(size.control).toBe(36);
    expect(sendCorner(size.controlSmall)).toBe(size.controlSmall / 2);
  });
});
