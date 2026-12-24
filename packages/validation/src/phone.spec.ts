import { describe, expect, it } from "vitest";
import { isPhoneNumber } from "./phone";

describe("isPhoneNumber", () => {
  it.each([
    "(518) 555-0142",
    "518-555-0142",
    "518.555.0142",
    "+1 518 555 0142",
    "+44 20 7946 0958",
    "5185550142",
    "  518 555 0142  ",
  ])("accepts %s", (value) => {
    expect(isPhoneNumber(value)).toBe(true);
  });

  it.each([
    "",
    "   ",
    "555-01",
    "call me",
    "518-555-0142 ext 4",
    "++1 518 555 0142",
    "1+518 555 0142",
    "1234567890123456",
    "1 ".repeat(17),
  ])("refuses %j", (value) => {
    expect(isPhoneNumber(value)).toBe(false);
  });
});
