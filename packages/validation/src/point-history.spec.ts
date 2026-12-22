import { describe, expect, it } from "vitest";
import { pointRowText, signedPoints } from "./point-history";

describe("point history (#5950)", () => {
  it("titles a row by its reason, else its category, never saying it twice", () => {
    expect(
      pointRowText({ description: "Chapter meeting", category: "ATTENDANCE" }),
    ).toEqual({ title: "Chapter meeting", metaCategory: "Attendance" });
    expect(pointRowText({ description: "  ", category: "FINE" })).toEqual({
      title: "Fine",
      metaCategory: null,
    });
    expect(pointRowText({ description: null, category: null })).toEqual({
      title: "Points",
      metaCategory: null,
    });
  });

  it("writes an award with its plus and a fine with its minus", () => {
    expect(signedPoints(10)).toBe("+10");
    expect(signedPoints(0)).toBe("+0");
    expect(signedPoints(-5)).toBe("-5");
  });
});
