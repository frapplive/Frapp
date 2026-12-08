import { describe, expect, it } from "vitest";
import {
  backworkCourseNumber,
  collapseCourseText,
  departmentCodeKey,
  findDepartmentByCode,
  courseTextLength,
  courseTextTooLong,
  normalizeCourseNicknames,
} from "./backwork-courses";

describe("normalizeCourseNicknames", () => {
  it("trims, collapses spaces, and drops blanks", () => {
    expect(normalizeCourseNicknames(["  Calc   1 ", "", "  "])).toEqual([
      "Calc 1",
    ]);
  });

  it("drops case-insensitive repeats, keeping the first spelling", () => {
    expect(normalizeCourseNicknames(["Orgo", "orgo", "ORGO 1"])).toEqual([
      "Orgo",
      "ORGO 1",
    ]);
  });

  it("drops a nickname that repeats the name", () => {
    expect(
      normalizeCourseNicknames(["calculus i", "Calc I"], "Calculus I"),
    ).toEqual(["Calc I"]);
  });
});

describe("course text lengths count code points, like Postgres char_length", () => {
  it("counts an astral emoji once and a heart with its variation selector twice", () => {
    expect(courseTextLength("😀")).toBe(1);
    expect(courseTextLength("❤️")).toBe(2);
  });

  it("refuses a nickname of 60 hearts (120 code points)", () => {
    expect(courseTextTooLong(null, ["❤️".repeat(60)])).toMatch(/nickname/);
    expect(courseTextTooLong(null, ["❤️".repeat(30)])).toBeNull();
  });

  it("refuses a name past 255 code points", () => {
    expect(courseTextTooLong("x".repeat(256), [])).toMatch(/course name/);
    expect(courseTextTooLong("😀".repeat(255), [])).toBeNull();
  });
});

describe("collapseCourseText", () => {
  it("trims and collapses inner whitespace", () => {
    expect(collapseCourseText("  Calc \t  I \n")).toBe("Calc I");
  });
});

describe("department codes (#3918)", () => {
  it("match trimmed and case-insensitively", () => {
    expect(departmentCodeKey(" math ")).toBe("MATH");
    const departments = [
      { id: "d-1", code: "CS" },
      { id: "d-2", code: "MATH" },
    ];
    expect(findDepartmentByCode(departments, "math")?.id).toBe("d-2");
    expect(findDepartmentByCode(departments, "  Math")?.code).toBe("MATH");
    expect(findDepartmentByCode(departments, "chem")).toBeUndefined();
    expect(findDepartmentByCode(departments, "   ")).toBeUndefined();
  });

  it("pick one case variant the same way every time, whatever the order", () => {
    const variants = [
      { id: "d-3", code: "math" },
      { id: "d-2", code: "Math" },
      { id: "d-1", code: "MATH" },
    ];
    // The typed spelling first, then code-unit order.
    expect(findDepartmentByCode(variants, "math")?.id).toBe("d-3");
    expect(findDepartmentByCode(variants, "mAth")?.id).toBe("d-1");
    expect(findDepartmentByCode([...variants].reverse(), "mAth")?.id).toBe(
      "d-1",
    );
  });
});

describe("a course number without its department code (#5580)", () => {
  it("drops the code typed in again, in any case, with any separator", () => {
    expect(backworkCourseNumber("MATH", "MATH 2010")).toBe("2010");
    expect(backworkCourseNumber("MATH", "math2010")).toBe("2010");
    expect(backworkCourseNumber(" math ", "MATH-2010")).toBe("2010");
    expect(backworkCourseNumber("MATH", "MATH.2010")).toBe("2010");
    expect(backworkCourseNumber("MATH", "MATH/2010")).toBe("2010");
    expect(backworkCourseNumber("MATH", "MATH\u20132010")).toBe("2010");
    expect(backworkCourseNumber("MATH", "  MATH   1010H ")).toBe("1010H");
  });

  it("drops every repeat, so applying it twice changes nothing", () => {
    expect(backworkCourseNumber("MATH", "MATH MATH 2010")).toBe("2010");
    for (const [code, number] of [
      ["MATH", "math MATH-2010"],
      ["15", "15-15-151"],
      ["MATH", "MATHS 101"],
    ] as const) {
      const once = backworkCourseNumber(code, number);
      expect(backworkCourseNumber(code, once)).toBe(once);
    }
  });

  it("never cuts a real number short under a code that ends in a digit", () => {
    expect(backworkCourseNumber("15", "151")).toBe("151");
    expect(backworkCourseNumber("6", "6100")).toBe("6100");
    expect(backworkCourseNumber("15", "15-151")).toBe("151");
    expect(backworkCourseNumber("15", "15 151")).toBe("151");
  });

  it("leaves a number that only looks like it alone", () => {
    expect(backworkCourseNumber("MATH", " 2010 ")).toBe("2010");
    expect(backworkCourseNumber("MATH", "MATHS 101")).toBe("MATHS 101");
    expect(backworkCourseNumber("MA", "MATH101")).toBe("MATH101");
    expect(backworkCourseNumber("MATH", "MATH")).toBe("MATH");
    expect(backworkCourseNumber("MATH", "MATH -")).toBe("MATH -");
    expect(backworkCourseNumber(null, "MATH 2010")).toBe("MATH 2010");
    expect(backworkCourseNumber("", "MATH 2010")).toBe("MATH 2010");
  });
});
