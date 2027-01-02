import { describe, expect, it } from "vitest";
import {
  backworkCourseKey,
  backworkUploadCourse,
  backworkUploadSearch,
} from "./backwork-fields";

const opened = (search: string) => {
  const params = new URLSearchParams(search);
  return backworkUploadCourse((name) => params.get(name));
};

describe("the class Upload is opened from", () => {
  it("is carried by its address, whatever its department is called", () => {
    for (const course of [
      { department_code: "CHEM", course_number: "1100" },
      { department_code: "A&S", course_number: "10 B" },
      { department_code: "", course_number: "1100" },
    ]) {
      expect(opened(backworkUploadSearch(course))).toEqual(course);
    }
  });

  it("is none when the address names none", () => {
    expect(backworkUploadSearch(null)).toBe("");
    expect(
      backworkUploadSearch({ department_code: "", course_number: "" }),
    ).toBe("");
    expect(opened("")).toBeNull();
    expect(opened("?department=%20&number=")).toBeNull();
  });

  it("goes back to that class's own page", () => {
    expect(
      backworkCourseKey({ department_code: "chem", course_number: "1100" }),
    ).toBe("CHEM 1100");
    expect(backworkCourseKey(null)).toBeNull();
  });
});
