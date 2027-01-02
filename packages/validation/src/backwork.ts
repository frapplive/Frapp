// ── Backwork ─────────────────────────────────────────────────────────────────

import { backworkCourseNumber, departmentCodeKey } from "./backwork-courses";

export const SEMESTERS = ["Spring", "Summer", "Fall", "Winter"] as const;
export const ASSIGNMENT_TYPES = [
  "Exam",
  "Midterm",
  "Final Exam",
  "Quiz",
  "Homework",
  "Lab",
  "Project",
  "Activity",
  "Study Guide",
  "Notes",
  "Slides",
  "Other",
] as const;

export type BackworkKind = (typeof ASSIGNMENT_TYPES)[number];

/** The kinds as a class's files are listed by them: what is taught, then set. */
export const BACKWORK_KINDS_IN_ORDER: readonly BackworkKind[] = [
  "Slides",
  "Notes",
  "Study Guide",
  "Exam",
  "Midterm",
  "Final Exam",
  "Quiz",
  "Homework",
  "Lab",
  "Project",
  "Activity",
  "Other",
];

export const DOCUMENT_VARIANTS = [
  "Student Copy",
  "Blank Copy",
  "Answer Key",
] as const;

/** The kinds that get handed in and marked, so one may be a student's own. */
const HANDED_IN: ReadonlySet<string> = new Set<BackworkKind>([
  "Exam",
  "Midterm",
  "Final Exam",
  "Quiz",
  "Homework",
  "Lab",
]);

/**
 * Whether a file of this kind may be a student's own work, so it says which
 * copy it is before it can be published. One of no known kind may be. Lecture
 * slides and notes are nobody's answers.
 */
export function backworkAsksCopy(kind: string | null | undefined): boolean {
  return !kind || HANDED_IN.has(kind);
}

/**
 * The details a draft can be unsure of, each by the field that stands for it:
 * `department_code` is the whole class and `semester` the whole term. The
 * uploader setting the field, or agreeing with the guess, settles it.
 */
export const BACKWORK_UNSURE_KEYS = [
  "department_code",
  "professor_name",
  "semester",
  "assignment_type",
  "document_variant",
] as const;
export type BackworkUnsureKey = (typeof BACKWORK_UNSURE_KEYS)[number];

/** Files one `upload-urls` or `batch` call takes, as Documents' import does. */
export const MAX_BACKWORK_UPLOAD_BATCH = 25;

/** What one `POST /v1/backwork/sort` call takes. */
export const MAX_BACKWORK_SORT_FILES = 50;
export const MAX_BACKWORK_SORT_TEXT = 1_500;
export const MAX_BACKWORK_SORT_PATH = 400;

/**
 * What one `POST /v1/backwork/find-names` call takes: pages as JPEG, base64.
 * The API's body limit for the route holds this many at this size.
 */
export const MAX_BACKWORK_NAME_PAGES = 4;
export const MAX_BACKWORK_NAME_PAGE_CHARS = 700_000;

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
