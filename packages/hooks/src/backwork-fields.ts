import {
  ASSIGNMENT_TYPES,
  DOCUMENT_VARIANTS,
  SEMESTERS,
  WEB_ADDRESS_PARAMS,
  backworkCourseCode,
  isUnredactedStudentCopy,
  parseGuardedInt,
} from "@repo/validation";
import { BACKWORK_UPLOAD_WORDS } from "./backwork-upload";
import { titleFromFilename } from "./document-file-upload";

/**
 * The details of a backwork file as someone types them, on web and the phone.
 * In a batch (#3499) every field but the title and the number carries to the
 * next document, because a folder of exams is usually one course, one
 * professor, one term.
 */
export type BackworkFields = {
  title: string;
  department_code: string;
  course_number: string;
  professor_name: string;
  year: string;
  semester: string;
  assignment_type: string;
  assignment_number: string;
  document_variant: string;
  tags: string;
};

/** No details yet, and no copy picked. */
export const EMPTY_BACKWORK_FIELDS: BackworkFields = {
  title: "",
  department_code: "",
  course_number: "",
  professor_name: "",
  year: "",
  semester: "",
  assignment_type: "",
  assignment_number: "",
  document_variant: "",
  tags: "",
};

/** What the next document of a batch starts with. */
export function nextDocumentFields(
  sticky: BackworkFields,
  fileName: string,
): BackworkFields {
  return {
    ...sticky,
    title: titleFromFilename(fileName),
    assignment_number: "",
  };
}

/** The API's `@Min` on a Backwork resource's `year` (`backwork.dto.ts`). */
export const BACKWORK_YEAR_MIN = 1900;

/** How far back the phone's list of years goes. */
const YEARS_LISTED = 30;

/** The years the phone lists, this one first. */
export const backworkYears = (now: Date): string[] =>
  Array.from({ length: YEARS_LISTED + 1 }, (_, back) =>
    String(now.getFullYear() - back),
  );

/** Each copy, as its choice says it. */
export const BACKWORK_COPY_LABELS: Record<
  (typeof DOCUMENT_VARIANTS)[number],
  string
> = {
  "Student Copy": "Student copy",
  "Blank Copy": "Blank",
  "Answer Key": "Answer key",
};

function tagsOf(raw: string): string[] | undefined {
  const tags = raw
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  return tags.length > 0 ? tags : undefined;
}

function oneOf<T extends string>(
  list: readonly T[],
  value: string,
): T | undefined {
  return (list as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** The details as `POST /v1/backwork` takes them: a blank one is left out. */
export function confirmBackworkFields(
  fields: BackworkFields,
  fallbackTitle: string,
) {
  return {
    title: fields.title.trim() || fallbackTitle,
    department_code: fields.department_code.trim() || undefined,
    course_number: fields.course_number.trim() || undefined,
    professor_name: fields.professor_name.trim() || undefined,
    year: parseGuardedInt(fields.year, BACKWORK_YEAR_MIN),
    semester: oneOf(SEMESTERS, fields.semester),
    assignment_type: oneOf(ASSIGNMENT_TYPES, fields.assignment_type),
    assignment_number: parseGuardedInt(fields.assignment_number, 1),
    document_variant: oneOf(DOCUMENT_VARIANTS, fields.document_variant),
    tags: tagsOf(fields.tags),
  };
}

/** The class a file is added to, as Upload's address and its form hold it. */
export type BackworkCourseFields = Pick<
  BackworkFields,
  "department_code" | "course_number"
>;

const { department: DEPARTMENT, number: NUMBER } =
  WEB_ADDRESS_PARAMS.backworkUpload;

/** How Upload's address names the class it was opened from: the same on both apps. */
export function backworkUploadSearch(
  course: BackworkCourseFields | null | undefined,
): string {
  const params = new URLSearchParams();
  if (course?.department_code) params.set(DEPARTMENT, course.department_code);
  if (course?.course_number) params.set(NUMBER, course.course_number);
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** The class an address names, or null for one that names none. */
export function backworkUploadCourse(
  param: (name: string) => string | null | undefined,
): BackworkCourseFields | null {
  const department_code = param(DEPARTMENT)?.trim() ?? "";
  const course_number = param(NUMBER)?.trim() ?? "";
  return department_code || course_number
    ? { department_code, course_number }
    : null;
}

/** The class Upload was opened from, by its key, or null for none. */
export function backworkCourseKey(
  course: BackworkCourseFields | null,
): string | null {
  return course
    ? (backworkCourseCode(
        course.department_code,
        course.course_number,
      )?.toUpperCase() ?? null)
    : null;
}

/**
 * Why the phone can't send its one file yet, or null. It is filed for the
 * chapter straight away, so its copy has to be picked, and a Student copy's
 * names are only covered on web.
 */
export function backworkFileUnmet(
  fields: BackworkFields,
  { picked }: { picked: boolean },
): string | null {
  if (!picked) return BACKWORK_UPLOAD_WORDS.pickFileFirst;
  if (isUnredactedStudentCopy(fields.document_variant, false)) {
    return BACKWORK_UPLOAD_WORDS.studentCopyOnWeb;
  }
  return fields.document_variant ? null : BACKWORK_UPLOAD_WORDS.pickCopyFirst;
}
