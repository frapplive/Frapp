import { describe, expect, it } from "vitest";
import {
  EMPTY_BACKWORK_FIELDS,
  backworkCourseKey,
  backworkFileUnmet,
  backworkUploadCourse,
  backworkUploadSearch,
  backworkYears,
  confirmBackworkFields,
  nextDocumentFields,
} from "./backwork-fields";
import { BACKWORK_UPLOAD_WORDS } from "./backwork-upload";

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

it("carries a batch's details to the next document, but its title and number", () => {
  const sticky = {
    ...EMPTY_BACKWORK_FIELDS,
    title: "Exam 1",
    department_code: "CHEM",
    assignment_number: "1",
  };
  expect(nextDocumentFields(sticky, "Exam_2.pdf")).toMatchObject({
    department_code: "CHEM",
    assignment_number: "",
  });
  expect(nextDocumentFields(sticky, "Exam_2.pdf").title).not.toBe("Exam 1");
});

it("lists this year first, and 30 more back", () => {
  const years = backworkYears(new Date(2027, 0, 1));
  expect(years[0]).toBe("2027");
  expect(years.at(-1)).toBe("1997");
  expect(years).toHaveLength(31);
});

describe("the details as the API takes them", () => {
  it("leaves out what was left blank, and names the file when it has no title", () => {
    const sent = confirmBackworkFields(EMPTY_BACKWORK_FIELDS, "Exam 2.pdf");
    expect(JSON.parse(JSON.stringify(sent))).toEqual({ title: "Exam 2.pdf" });
  });

  it("trims what was typed, and reads its numbers", () => {
    expect(
      confirmBackworkFields(
        {
          title: " Exam 2 ",
          department_code: " CHEM ",
          course_number: "1100",
          professor_name: " Dr. Anand ",
          year: "2026",
          semester: "Fall",
          assignment_type: "Exam",
          assignment_number: "2",
          document_variant: "Blank Copy",
          tags: "curve, ,lab ",
        },
        "file.pdf",
      ),
    ).toEqual({
      title: "Exam 2",
      department_code: "CHEM",
      course_number: "1100",
      professor_name: "Dr. Anand",
      year: 2026,
      semester: "Fall",
      assignment_type: "Exam",
      assignment_number: 2,
      document_variant: "Blank Copy",
      tags: ["curve", "lab"],
    });
  });

  it("drops a value no list holds", () => {
    const sent = confirmBackworkFields(
      { ...EMPTY_BACKWORK_FIELDS, semester: "Monsoon", year: "12" },
      "file.pdf",
    );
    expect(sent.semester).toBeUndefined();
    expect(sent.year).toBeUndefined();
  });
});

it("says why the phone can't send its file yet", () => {
  const unmet = (document_variant: string, picked = true) =>
    backworkFileUnmet(
      { ...EMPTY_BACKWORK_FIELDS, document_variant },
      { picked },
    );
  expect(unmet("Blank Copy", false)).toBe(BACKWORK_UPLOAD_WORDS.pickFileFirst);
  expect(unmet("")).toBe(BACKWORK_UPLOAD_WORDS.pickCopyFirst);
  // Its names have to be covered first, which only web can do.
  expect(unmet("Student Copy")).toBe(BACKWORK_UPLOAD_WORDS.studentCopyOnWeb);
  expect(unmet("Blank Copy")).toBeNull();
  expect(unmet("Answer Key")).toBeNull();
});
