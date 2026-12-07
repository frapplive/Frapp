import { describe, expect, it } from "vitest";

import { isUnnamedGroupDmName, unnamedGroupDmName } from "./chat-message";

describe("a group DM with no name (#6449)", () => {
  it("writes a name its own matcher reads as unnamed", () => {
    expect(unnamedGroupDmName(1764000000000)).toBe("group-dm-1764000000000");
    expect(isUnnamedGroupDmName(unnamedGroupDmName())).toBe(true);
  });

  it("reads a real title as a title", () => {
    expect(isUnnamedGroupDmName("Rush leads")).toBe(false);
    expect(isUnnamedGroupDmName("group-dm-")).toBe(false);
    expect(isUnnamedGroupDmName("my group-dm-2026")).toBe(false);
    expect(isUnnamedGroupDmName("group-dm-2026 plans")).toBe(false);
  });
});
