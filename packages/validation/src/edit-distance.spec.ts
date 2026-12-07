import { describe, expect, it } from "vitest";
import { boundedEditDistance } from "./edit-distance";

describe("boundedEditDistance", () => {
  it("counts a neighbour swap as one edit", () => {
    expect(boundedEditDistance("thompsno", "thompson", 2)).toBe(1);
  });
  it("gives up past the bound", () => {
    expect(boundedEditDistance("abc", "xyz", 1)).toBe(2);
  });
});
