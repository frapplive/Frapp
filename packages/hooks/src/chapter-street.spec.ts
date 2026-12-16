import { describe, expect, it } from "vitest";
import { firstOnStreet } from "./chapter-street";

describe("which house the street outlines first (#6564)", () => {
  it("is the chapter this device last had open, when still the member's", () => {
    expect(firstOnStreet(["north", "ifc"], "ifc")).toBe("ifc");
  });
  it("is the first otherwise, and none for no chapters", () => {
    expect(firstOnStreet(["north", "ifc"], "gone")).toBe("north");
    expect(firstOnStreet(["north", "ifc"], null)).toBe("north");
    expect(firstOnStreet([], null)).toBeNull();
  });
});
