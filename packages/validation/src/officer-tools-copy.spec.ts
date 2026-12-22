import { describe, expect, it } from "vitest";
import { studyZoneRuleUnit } from "./officer-tools-copy";

describe("studyZoneRuleUnit (#6031)", () => {
  it("agrees with the box: 1 point, 1 minute", () => {
    expect(studyZoneRuleUnit("points", "1")).toBe("point");
    expect(studyZoneRuleUnit("minutes", 1)).toBe("minute");
  });

  it("reads plural for any other number, and for an empty box", () => {
    expect(studyZoneRuleUnit("points", "2")).toBe("points");
    expect(studyZoneRuleUnit("minutes", "30")).toBe("minutes");
    expect(studyZoneRuleUnit("minutes", "0")).toBe("minutes");
    expect(studyZoneRuleUnit("minutes", "")).toBe("minutes");
  });
});
