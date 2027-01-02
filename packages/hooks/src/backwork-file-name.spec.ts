import { describe, expect, it } from "vitest";
import { guessFromPath } from "./backwork-file-name";

describe("guessFromPath", () => {
  it.each([
    [
      "itws4310_f26_lecture02_slides.pptx",
      {
        title: "Lecture 2",
        department_code: "ITWS",
        course_number: "4310",
        semester: "Fall",
        year: 2026,
        assignment_type: "Slides",
        assignment_number: 2,
      },
    ],
    [
      "itws4310_f26_lecture05_notes.md",
      {
        title: "Lecture 5 notes",
        department_code: "ITWS",
        course_number: "4310",
        semester: "Fall",
        year: 2026,
        assignment_type: "Notes",
        assignment_number: 5,
      },
    ],
    [
      "CHEM 1010/Spring 2025/Exam 2 key.pdf",
      {
        title: "Exam 2",
        department_code: "CHEM",
        course_number: "1010",
        semester: "Spring",
        year: 2025,
        assignment_type: "Exam",
        assignment_number: 2,
        document_variant: "Answer Key",
      },
    ],
    [
      "MATH-2010H final exam blank Fa24.pdf",
      {
        title: "MATH-2010H final exam blank Fa24",
        department_code: "MATH",
        course_number: "2010H",
        semester: "Fall",
        year: 2024,
        assignment_type: "Final Exam",
        document_variant: "Blank Copy",
      },
    ],
  ])("reads %s", (path, guess) => {
    expect(guessFromPath(path)).toEqual(guess);
  });

  it("takes what the name doesn't say from the nearest folder", () => {
    expect(guessFromPath("PHYS 1100/Homework/hw3.pdf")).toMatchObject({
      department_code: "PHYS",
      course_number: "1100",
      assignment_type: "Homework",
      assignment_number: 3,
    });
    expect(guessFromPath("BIOL 1010/Quizzes/scan_0418.pdf")).toMatchObject({
      department_code: "BIOL",
      assignment_type: "Quiz",
    });
  });

  it("doesn't take a term, a scan or a week for a class", () => {
    for (const name of [
      "fall 2025 notes.pdf",
      "scan_0418.pdf",
      "week 1010.pdf",
      "IMG_2041.jpg",
    ]) {
      expect(guessFromPath(name).department_code).toBeUndefined();
    }
  });

  it("gives every file a title", () => {
    expect(guessFromPath("case_writeup_v3.docx").title).toBe("Case writeup v3");
    expect(guessFromPath(".pdf").title).toBe("Untitled");
  });
});
