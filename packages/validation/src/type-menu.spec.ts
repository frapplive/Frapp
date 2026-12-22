import { describe, expect, it } from "vitest";
import { eventTypePoints } from "./type-menu";

describe("eventTypePoints", () => {
  it("reads blank as 0 and a whole number as itself", () => {
    expect(eventTypePoints("  ")).toBe(0);
    expect(eventTypePoints(" 12 ")).toBe(12);
  });

  it("refuses a decimal, a sign, or a number past the safe range", () => {
    expect(eventTypePoints("1.5")).toBeUndefined();
    expect(eventTypePoints("-3")).toBeUndefined();
    expect(eventTypePoints("99999999999999999999")).toBeUndefined();
  });
});
