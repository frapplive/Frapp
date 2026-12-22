import { describe, expect, it } from "vitest";
import { describeEventTypeSets } from "./event-form-rows";

describe("describeEventTypeSets", () => {
  it("says the points and whether the type makes everyone required", () => {
    expect(describeEventTypeSets({ point_value: 10, is_mandatory: true })).toBe(
      "10 points · Required",
    );
    expect(describeEventTypeSets({ point_value: 1, is_mandatory: false })).toBe(
      "1 point",
    );
    expect(describeEventTypeSets({ point_value: 0, is_mandatory: false })).toBe(
      "No points",
    );
  });
});
