// ── Backwork ─────────────────────────────────────────────────────────────────

import { backworkCourseNumber, departmentCodeKey } from "./backwork-courses";
import type { RoleColorKey } from "./role-colors";

export const SEMESTERS = ["Spring", "Summer", "Fall", "Winter"] as const;
export const ASSIGNMENT_TYPES = [
  "Exam",
  "Midterm",
  "Final Exam",
  "Quiz",
  "Homework",
  "Lab",
  "Project",
  "Study Guide",
  "Notes",
  "Other",
] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];

/**
 * The colour of each assignment type's tag on a backwork row (Paul,
 * 2026-11-05: "rows should be differentiable"), one swatch each so no two
 * types read alike (#5580: three reds and two greens carried no meaning).
 * The swatches are the role palette's (`role-colors.ts`), the one set of hues
 * already checked for AA text on every surface a row sits on; it leaves out
 * red and gold on purpose, so an exam reads rose, not error red. Typed by
 * {@link AssignmentType} so a new type can't ship without one, and
 * `backwork.spec.ts` fails if two types share a swatch. The ten types use all
 * ten swatches, so an eleventh type means dropping a hue, not reusing one.
 *
 * The tests people grade by take the strongest, furthest-apart hues; the two
 * quiet swatches go to Notes (sand) and Other (slate).
 */
export const BACKWORK_TYPE_COLOR: Readonly<
  Record<AssignmentType, RoleColorKey>
> = {
  Exam: "rose",
  Midterm: "orange",
  "Final Exam": "violet",
  Quiz: "lime",
  Homework: "sky",
  Lab: "teal",
  Project: "periwinkle",
  "Study Guide": "green",
  Notes: "sand",
  Other: "slate",
};

export const DOCUMENT_VARIANTS = [
  "Student Copy",
  "Blank Copy",
  "Answer Key",
] as const;

function joinNonEmpty(
  parts: readonly (string | number | null | undefined)[],
): string | null {
  const kept = parts.filter(
    (part): part is string | number =>
      part !== null && part !== undefined && part !== "",
  );
  return kept.length ? kept.join(" ") : null;
}

/**
 * "CSCI 1200", "CSCI", "1200", or null: how a file's course is written. The
 * code is never written twice (#5580): a number stored with it typed in again
 * ("CSCI 1200") reads through {@link backworkCourseNumber}, and a number that
 * is only the code reads as the code alone.
 */
export function backworkCourseCode(
  departmentCode: string | null | undefined,
  courseNumber: string | null | undefined,
): string | null {
  const number =
    courseNumber == null
      ? null
      : backworkCourseNumber(departmentCode, courseNumber);
  const repeatsCode =
    !!departmentCode?.trim() &&
    !!number &&
    departmentCodeKey(number) === departmentCodeKey(departmentCode);
  return joinNonEmpty([departmentCode, repeatsCode ? null : number]);
}

/** "Fall 2026", "Fall", "2026", or null. */
export function backworkTerm(file: {
  semester: string | null;
  year: number | null;
}): string | null {
  return joinNonEmpty([file.semester, file.year]);
}

/**
 * What a backwork file is called wherever it is listed: the title it was
 * uploaded with, else its type and number and course ("Midterm 2 · CSCI
 * 1200"), else "Untitled". The `/backwork` library rows and Frapp Intelligence's file
 * sources (#5209) both name files with this, so a file reads the same in both.
 */
export function backworkFileTitle(
  file: {
    title: string | null;
    assignment_type: string | null;
    assignment_number: number | null;
  },
  courseCode: string | null,
): string {
  const fallback = joinNonEmpty([
    file.assignment_type ?? "Resource",
    file.assignment_number,
    courseCode ? `· ${courseCode}` : null,
  ]);
  return file.title?.trim() || fallback || "Untitled";
}

/**
 * A Student Copy carries a student's name, and only the browser can black it
 * out, so one uploaded as-is can't be filed as a Student Copy (spec/behavior/
 * backwork.md § PDF Redaction). The API refuses it; the forms say so first.
 */
export function isUnredactedStudentCopy(
  documentVariant: string | null | undefined,
  isRedacted: boolean,
): boolean {
  return documentVariant === "Student Copy" && !isRedacted;
}
