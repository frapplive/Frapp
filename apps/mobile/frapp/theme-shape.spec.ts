import { describe, expect, it, vi } from "vitest";

// The phone's theme with a stored corners-and-spacing pick (#6720): what
// every component's styles are built from. Deleted with the switch.
vi.mock("@/frapp/shape-preview", () => ({
  SHAPE_IN_FORCE: { set: "flat", roundControls: false },
}));

describe("the phone's theme under a stored pick", () => {
  it("draws with the picked set's radii and insets", async () => {
    const { radius, size } = await import("./theme");
    expect(radius.pane).toBe(6);
    expect(radius.control).toBe(4);
    expect(radius.button).toBe(4);
    expect(radius.field).toBe(4);
    expect(size.screenInset).toBe(8);
    expect(size.screenPad).toBe(16);
    // What the switch never touches stays the token's.
    expect(radius.full).toBe(9999);
    expect(size.control).toBe(36);
  });
});
