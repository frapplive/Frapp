import { describe, expect, it } from "vitest";
import { keepsTypedValue } from "./profile-draft";

describe("keepsTypedValue (#3392)", () => {
  it("keeps any edit, spaces and all, while the stored value stays put", () => {
    expect(keepsTypedValue("Troy, NY ", "Troy, NY", "Troy, NY")).toBe(true);
    expect(keepsTypedValue("Albany", "Troy", "Troy")).toBe(true);
  });

  it("lets a stray space follow a value another device saved", () => {
    expect(keepsTypedValue("Troy, NY ", "Troy, NY", "Albany, NY")).toBe(false);
  });

  it("keeps a real edit even when the stored value moved", () => {
    expect(keepsTypedValue("Schenectady", "Troy, NY", "Albany, NY")).toBe(true);
  });

  it("keeps nothing that already equals the new value", () => {
    expect(keepsTypedValue("Albany", "Troy", "Albany")).toBe(false);
    expect(keepsTypedValue("Troy", "Troy", "Troy")).toBe(false);
  });

  it("reads an emptied field as no edit of a missing value", () => {
    expect(keepsTypedValue("", null, "Albany")).toBe(false);
    expect(keepsTypedValue(" ", undefined, "Albany")).toBe(false);
  });

  it("compares numbers as they are", () => {
    expect(keepsTypedValue(2028, 2027, 2026)).toBe(true);
    expect(keepsTypedValue(2027, 2027, 2026)).toBe(false);
    expect(keepsTypedValue(null, 2027, 2026)).toBe(true);
  });
});
