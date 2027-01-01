import { describe, expect, it } from "vitest";
import { toLibraryRows, type BackworkResource } from "./backwork-library";
import {
  OTHER_CLASS_KEY,
  backworkAddedLately,
  backworkClassKinds,
  backworkClassLabel,
  backworkClassLine,
  backworkClasses,
  recentClasses,
} from "./backwork-classes";

const departments = [
  { id: "d-math", code: "MATH", name: "Mathematics" },
  { id: "d-phys", code: "PHYS", name: "Physics" },
];
const professors = [
  { id: "p-hale", name: "Professor Hale" },
  { id: "p-ito", name: "Dr. Ito" },
  { id: "p-bram", name: "Dr. Bram" },
];
const courses = [
  {
    id: "c-calc",
    department_id: "d-math",
    course_number: "2010",
    course_key: "2010",
    name: "Calculus II",
    nicknames: [],
  },
];

let day = 0;
/** A file added a day after the one before it. */
function file(id: string, over: Partial<BackworkResource>): BackworkResource {
  day += 1;
  return {
    id,
    title: null,
    department_id: "d-math",
    course_number: "2010",
    professor_id: null,
    year: 2025,
    semester: "Fall",
    assignment_type: "Midterm",
    assignment_number: 1,
    document_variant: "Answer Key",
    tags: null,
    is_redacted: false,
    storage_path: `chapter/${id}.pdf`,
    created_at: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`,
    ...over,
  };
}

const classes = () =>
  backworkClasses(
    toLibraryRows(
      [
        file("mid-1", { professor_id: "p-hale" }),
        file("final", {
          assignment_type: "Final Exam",
          assignment_number: null,
        }),
        file("mid-2", {
          assignment_number: 2,
          semester: "Spring",
          year: 2026,
          professor_id: "p-hale",
        }),
        file("algebra", { course_number: "210", title: "Practice set" }),
        file("loose", {
          department_id: null,
          course_number: null,
          assignment_type: null,
          assignment_number: null,
          storage_path: "chapter/loose.xlsx",
        }),
        file("phys", { department_id: "d-phys", course_number: "1100" }),
      ],
      departments,
      professors,
      courses,
    ),
  );

describe("backworkClasses", () => {
  it("makes a card of each class, A to Z by code, and one of what names none", () => {
    expect(
      classes().map(({ code, name, about }) => [code, name, about]),
    ).toEqual([
      // Nobody has named it, so its card says its department.
      ["MATH 210", null, "Mathematics"],
      ["MATH 2010", "Calculus II", "Calculus II"],
      ["PHYS 1100", null, "Physics"],
      ["Other files", null, null],
    ]);
    expect(classes().at(-1)).toMatchObject({
      key: OTHER_CLASS_KEY,
      color: "plain",
    });
  });

  it("fills its own department and number in on a file added to it", () => {
    expect(classes().map(({ course }) => course)).toEqual([
      { department_code: "MATH", course_number: "210" },
      { department_code: "MATH", course_number: "2010" },
      { department_code: "PHYS", course_number: "1100" },
      null,
    ]);
  });

  it("keeps a class whole when its number was typed two ways", () => {
    const honors = backworkClasses(
      toLibraryRows(
        [
          file("upper", { course_number: "2010H" }),
          file("lower", { course_number: "2010h" }),
        ],
        departments,
        professors,
        courses,
      ),
    );
    expect(honors.map(({ code, rows }) => [code, rows.length])).toEqual([
      ["MATH 2010H", 2],
    ]);
  });

  it("colours a department one way, and no two alike while there are enough", () => {
    const [algebra, calculus, physics] = classes();
    expect(algebra!.color).toBe(calculus!.color);
    expect(physics!.color).not.toBe(calculus!.color);
    expect(classes().map(({ color }) => color)).toEqual(
      classes().map(({ color }) => color),
    );
  });

  it("says how much is in it, and on its page who teaches it", () => {
    const calculus = classes()[1]!;
    expect(backworkClassLine(calculus)).toBe("3 files");
    expect(backworkClassLine(calculus, { teachers: true })).toBe(
      "Professor Hale · 3 files",
    );
    expect(backworkClassLabel(calculus)).toBe(
      "MATH 2010, Calculus II, 3 files",
    );
    const taughtBy = (...names: string[]) =>
      backworkClassLine({ ...calculus, professors: names }, { teachers: true });
    expect(taughtBy("Dr. Ito", "Dr. Bram")).toBe(
      "Dr. Ito and Dr. Bram · 3 files",
    );
    expect(taughtBy("Dr. Ito", "Dr. Bram", "Professor Hale")).toBe(
      "3 professors · 3 files",
    );
    expect(taughtBy()).toBe("3 files");
  });

  it("leads Resources' strip with the class added to last", () => {
    expect(recentClasses(classes()).map(({ code }) => code)).toEqual([
      "PHYS 1100",
      "Other files",
      "MATH 210",
      "MATH 2010",
    ]);
  });
});

describe("a class's files", () => {
  it("stand by kind in the library's order, newest term first", () => {
    expect(
      backworkClassKinds(classes()[1]!).map(({ heading, rows }) => [
        heading,
        rows.map(({ title, meta }) => [title, meta]),
      ]),
    ).toEqual([
      [
        "Midterms",
        [
          ["Midterm 2", "Spring 2026 · Answer Key"],
          ["Midterm 1", "Fall 2025 · Answer Key"],
        ],
      ],
      ["Finals", [["Final Exam", "Fall 2025 · Answer Key"]]],
    ]);
  });

  it("keep a file of no kind, under Other, and its own title when it has one", () => {
    const [algebra] = classes();
    expect(backworkClassKinds(algebra!)[0]!.rows[0]!.title).toBe(
      "Practice set",
    );
    const [other] = backworkClassKinds(classes().at(-1)!);
    expect(other).toMatchObject({
      heading: "Other",
      rows: [{ title: "File", says: "XLS" }],
    });
  });
});

describe("backworkAddedLately", () => {
  it("lists the last files added, each naming its class", () => {
    expect(
      backworkAddedLately(classes(), 4).map(({ title, meta }) => [title, meta]),
    ).toEqual([
      ["PHYS 1100, Midterm 1", "Fall 2025 · Answer Key"],
      ["File", "Fall 2025 · Answer Key"],
      ["Practice set", "MATH 210 · Fall 2025 · Answer Key"],
      ["Calculus II, Midterm 2", "Spring 2026 · Answer Key"],
    ]);
  });
});
