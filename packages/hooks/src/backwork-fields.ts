import {
  DOCUMENT_VARIANTS,
  WEB_ADDRESS_PARAMS,
  backworkCourseCode,
} from "@repo/validation";

/** The API's `@Min` on a Backwork resource's `year` (`backwork.dto.ts`). */
export const BACKWORK_YEAR_MIN = 1900;

/** Each copy, as its choice says it. */
export const BACKWORK_COPY_LABELS: Record<
  (typeof DOCUMENT_VARIANTS)[number],
  string
> = {
  "Student Copy": "Student copy",
  "Blank Copy": "Blank",
  "Answer Key": "Answer key",
};

/** The class a file is added to, as Upload's address holds it. */
export type BackworkCourseFields = {
  department_code: string;
  course_number: string;
};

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
