import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import {
  filterOptions,
  NO_FILTERS,
  queryLibrary,
  toLibraryRows,
  type BackworkCourse,
  type BackworkDepartment,
  type BackworkProfessor,
  type BackworkResource,
} from "./backwork-library";
import { backworkClasses, backworkFound } from "./backwork-classes";

/**
 * Backwork's search, filters and rows over a library the size of the
 * chapter's Drive class-material folder (`MANIFEST.md` note `s-r4-unsure`:
 * 768 backwork files among 1,893), the real-scale walk 3C13 owes (#7305),
 * and over four times that for headroom. The view searches on every
 * keystroke (deferred), so each query must stay well inside a frame budget
 * a person notices.
 *
 * The limits are several times what a laptop takes, so they catch a rule
 * that went quadratic, not a slow CI runner. With `BACKWORK_SCALE_DUMP` set
 * to the file `node scripts/resources-scale.mjs measure-backwork --dump`
 * saves, the same checks run over the local API's real answers and the
 * timings print.
 */
const REAL = 768;
const HEADROOM = 3200;

const CODES = [
  ["MATH", "Mathematics"],
  ["CHEM", "Chemistry"],
  ["PHYS", "Physics"],
  ["ECON", "Economics"],
  ["CSCI", "Computer Science"],
  ["BIOL", "Biology"],
  ["PSYC", "Psychology"],
  ["HIST", "History"],
  ["ENGL", "English"],
  ["COGS", null],
  ["STAT", "Statistics"],
  ["ACCT", "Accounting"],
] as const;
const TYPES = ["Exam", "Midterm", "Final Exam", "Quiz", "Homework", "Lab", "Study Guide", "Notes"];
const VARIANTS = ["Student Copy", "Blank Copy", "Answer Key"];
const SEMESTERS = ["Spring", "Summer", "Fall", "Winter"];

type Library = {
  resources: BackworkResource[];
  departments: BackworkDepartment[];
  professors: BackworkProfessor[];
  courses: BackworkCourse[];
};

function synthetic(count: number): Library {
  const departments = CODES.map(([code, name], i) => ({ id: `d${i}`, code, name }));
  const professors = Array.from({ length: 60 }, (_, i) => ({
    id: `p${i}`,
    name: `Professor ${String.fromCharCode(65 + (i % 26))}${i}`,
  }));
  const courses: BackworkCourse[] = [];
  departments.forEach((department, d) => {
    for (let c = 0; c < 6; c += 1) {
      const number = `${1000 + c * 110 + d}`;
      if (c % 2 === 0) {
        courses.push({
          id: `c${d}-${c}`,
          department_id: department.id,
          course_number: number,
          course_key: number,
          name: `${department.name ?? department.code} ${["I", "II", "III"][c % 3]}`,
          nicknames: c === 0 ? [`${department.code.toLowerCase()} 1`] : [],
        });
      }
    }
  });
  const resources = Array.from({ length: count }, (_, i): BackworkResource => {
    const d = i % departments.length;
    const c = (i * 7) % 6;
    const type = TYPES[i % TYPES.length]!;
    return {
      id: `bw-${i}`,
      title: i % 5 === 0 ? null : `${departments[d]!.code} ${type} ${i % 4 + 1}`,
      department_id: departments[d]!.id,
      course_number: `${1000 + c * 110 + d}`,
      professor_id: i % 4 === 0 ? null : professors[i % professors.length]!.id,
      year: i % 11 === 0 ? null : 2012 + (i % 14),
      semester: SEMESTERS[i % 4]!,
      assignment_type: type,
      assignment_number: i % 3 === 0 ? null : (i % 4) + 1,
      document_variant: VARIANTS[i % 3]!,
      tags: i % 6 === 0 ? ["review", "practice"] : null,
      is_redacted: i % 3 === 0,
      storage_path: `chapters/c/backwork/${i}/file.pdf`,
      created_at: new Date(Date.UTC(2020, 0, 1) + i * 3_600_000).toISOString(),
    };
  });
  return { resources, departments, professors, courses };
}

// Unset in CI and in an ordinary run, so it is no input to a cached result.
// eslint-disable-next-line turbo/no-undeclared-env-vars
const DUMP = process.env.BACKWORK_SCALE_DUMP;

function time<T>(label: string, run: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = run();
  const ms = performance.now() - started;
  if (DUMP) process.stderr.write(`${label}: ${ms.toFixed(1)} ms\n`);
  return { value, ms };
}

const QUERIES = ["calc 1", "chem midterm", "quiz 2", "hw", "fall 2019", "answer key", "professor q", "zzzz"];

describe.each([
  ["the Drive's class material", DUMP ? null : REAL],
  ["four times that", DUMP ? null : HEADROOM],
])("Backwork at %s", (_label, count) => {
  const library: Library = DUMP
    ? (JSON.parse(readFileSync(DUMP, "utf8")) as Library)
    : synthetic(count!);

  it("joins the library and builds its filters at once", () => {
    const rows = time("rows", () =>
      toLibraryRows(
        library.resources,
        library.departments,
        library.professors,
        library.courses,
      ),
    );
    expect(rows.value).toHaveLength(library.resources.length);
    expect(rows.ms).toBeLessThan(400);
    const options = time("filters", () => filterOptions(rows.value));
    expect(options.value.course.length).toBeGreaterThan(0);
    expect(options.ms).toBeLessThan(150);
    const classes = time("classes", () => backworkClasses(rows.value));
    expect(classes.value.length).toBeGreaterThan(0);
    expect(classes.ms).toBeLessThan(250);
    const lines = time("row lines", () =>
      backworkFound(queryLibrary(rows.value, "", NO_FILTERS), classes.value),
    );
    expect(lines.value).toHaveLength(library.resources.length);
    expect(lines.ms).toBeLessThan(250);
  });

  it("answers each keystroke's search well inside a moment", () => {
    const rows = toLibraryRows(
      library.resources,
      library.departments,
      library.professors,
      library.courses,
    );
    for (const query of QUERIES) {
      const result = time(`search "${query}"`, () =>
        queryLibrary(rows, query, NO_FILTERS),
      );
      expect(result.ms).toBeLessThan(250);
    }
    const filtered = time("a filter and a search", () =>
      queryLibrary(rows, "midterm", { ...NO_FILTERS, type: "Midterm" }),
    );
    expect(filtered.ms).toBeLessThan(250);
  });
});
