import { describe, expect, it, vi } from "vitest";

// Send on the phone under Soft, the set a member starts with (#7599): a
// circle, concentric with the composer's pill.
vi.mock("@/frapp/shape", () => ({ SHAPE_IN_FORCE: "soft" }));

describe("Send's corner on the phone", () => {
  it("is a circle on Soft, at both sizes Send is drawn", async () => {
    const { radius, sendCorner, size } = await import("./theme");
    expect(radius.send).toBe(19);
    expect(sendCorner(size.controlSmall)).toBe(size.controlSmall / 2);
    expect(sendCorner(size.control)).toBe(size.control / 2);
  });
});
