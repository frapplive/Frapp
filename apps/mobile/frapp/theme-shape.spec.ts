import { describe, expect, it, vi } from "vitest";

// The phone's theme under a member's corners-and-spacing set (#6720): what
// every component's styles are built from.
vi.mock("@/frapp/shape", () => ({ SHAPE_IN_FORCE: "crisp" }));

describe("the phone's theme under a member's set", () => {
  it("draws with the set's radii and insets, buttons and fields with it", async () => {
    const { radius, size } = await import("./theme");
    expect(radius.pane).toBe(10);
    expect(radius.control).toBe(6);
    expect(radius.button).toBe(6);
    expect(radius.field).toBe(6);
    expect(radius.composer).toBe(6);
    expect(size.screenInset).toBe(10);
    // What a set never touches stays the token's.
    expect(radius.full).toBe(9999);
    expect(size.control).toBe(36);
  });
});
