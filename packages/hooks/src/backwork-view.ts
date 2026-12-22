"use client";

import { useEffect, useMemo } from "react";
import {
  backworkCourseCode,
  backworkCourseNumber,
  canAny,
  isModuleEnabled,
  MAX_BACKWORK_ZIP_FILES,
  MAX_BACKWORK_ZIP_LABEL,
  type ShellAccess,
} from "@repo/validation";
import { formatDay } from "@repo/formatting";
import {
  filterOptions,
  hasActiveFilters,
  liveFilters,
  NO_FILTERS,
  OPTION_FOR,
  queryLibrary,
  toLibraryRows,
  type BackworkCourse,
  type BackworkDepartment,
  type BackworkProfessor,
  type BackworkResource,
  type LibraryFilters,
  type LibraryResult,
  type LibraryRow,
} from "./backwork-library";
import { anyFilterRow, filtersOn, type FilterRow } from "./filter-rows";
import { useKeptShowAll, useKeptView } from "./kept-view";
import {
  useBackworkCourses,
  useBackworkDrafts,
  useBackworkResources,
  useDepartments,
  useProfessors,
} from "./use-backwork";

/**
 * Backwork, Resources' second view, as both apps draw it in the new look
 * (cutover 3C12, #7304). No board draws it: it takes R4Docs' and R4Search's
 * row language (a thing symbol, the title, one meta line, the quiet word at
 * the edge) and today's `/backwork` behaviour (`spec/behavior/backwork.md`
 * § Browsing and Search). The search, filters and order are
 * `backwork-library.ts`, which today's page reads too; this module holds the
 * words, who sees the view, a row's lines, the menu's rows and the reads,
 * so web's view and the phone's draw one thing in one order.
 */

/** Every word the Backwork view says, on web and on the phone. */
export const BACKWORK_WORDS = {
  /** The field says how much it searches, as Documents' does (R4Docs). */
  searchAll: (count: number) =>
    `Search ${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"}`,
  /** "12 of 812 files", or "812 files" with nothing narrowing. */
  count: (shown: number, total: number, narrowed: boolean) =>
    narrowed
      ? `${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${total === 1 ? "file" : "files"}`
      : `${total.toLocaleString("en-US")} ${total === 1 ? "file" : "files"}`,
  files: "Files",
  newestTermFirst: "Newest term first",
  bestMatchFirst: "Best match first",
  loading: "Loading Backwork",
  cantLoad: "Backwork didn't load",
  noFiles: "No backwork yet",
  /** Who may upload is told what goes here; anyone else, who puts it here. */
  noFilesUploader:
    "Old exams, quizzes, notes and keys go here, so the chapter can study from them.",
  noFilesMember: "Members who upload put old exams, quizzes and notes here.",
  noMatch: "No files match",
  clearAll: "Clear search and filters",
  /** The zip (§ Browsing and Search, "Zip download, capped"). */
  zip: (count: number) =>
    `Download ${count.toLocaleString("en-US")} as a zip`,
  zipNarrow: `Narrow to ${MAX_BACKWORK_ZIP_FILES} files or fewer for a zip`,
  zipping: (done: number, total: number) => `Zipping ${done} of ${total}`,
  zipPartial: (added: number, total: number) =>
    `Zipped ${added} of ${total} files. Download the rest one at a time.`,
  zipTooLarge: `These files add up to more than ${MAX_BACKWORK_ZIP_LABEL}. Narrow the list, or download them one at a time.`,
  cantZip: "Couldn't make the zip",
  /** The drafts line (§ Drafts and the Review Table, "On /backwork"). */
  drafts: (count: number) =>
    count === 1
      ? "1 of your uploads is a draft only you can see"
      : `${count.toLocaleString("en-US")} of your uploads are drafts only you can see`,
  reviewDrafts: "Review and publish",
  /** The phone has no upload: the drafts are finished on the web. */
  finishOnWeb: "Finish them on the web",
  upload: "Upload",
  /**
   * An admin's clean-up list (`?view=backwork&panel=cleanup`, #7713): every
   * named course, with rename and Delete; every department and professor,
   * each with rename and merge, and Delete for one no file uses
   * (§ Course Names, § Taxonomy Admin).
   */
  cleanUp: "Clean up courses, professors and departments",
  cleanUpTitle: "Clean up",
  cleanUpLine:
    "Rename or delete course names, and rename, merge or delete the departments and professors uploads made. A department or professor a file still uses can only be merged into another.",
  backToBackwork: "Backwork",
  courses: "Courses",
  departments: "Departments",
  professors: "Professors",
  noneYet: "None yet",
  /** A department's or professor's line: how many files it holds. */
  usedBy: (count: number) =>
    count === 0
      ? "No files"
      : `${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"}`,
  rename: "Rename",
  nameIt: "Name",
  mergeEntry: "Merge into another",
  deleteEntry: (label: string) => `Delete ${label}?`,
  deleteEntryLine: "No file uses it. This can't be undone.",
  /**
   * Deleting a course takes only its name and nicknames: its files keep
   * their department and number (§ Course Names).
   */
  deleteCourseLine: (label: string, files: number) =>
    files === 0
      ? "Its name and nicknames go. This can't be undone."
      : `Its name and nicknames go. Its ${files === 1 ? "file stays" : `${files.toLocaleString("en-US")} files stay`} under ${label}.`,
  deletedEntry: (label: string) => `Deleted ${label}`,
  /** A course's Delete takes its name and nicknames, not its files. */
  deletedCourseName: (label: string) => `Took the name off ${label}`,
  /** The menu's answers. */
  cantDownload: "Couldn't download the file",
  deleteFile: (title: string) => `Delete ${title}?`,
  deleteFileLine:
    "It's gone from the library for everyone in the chapter. This can't be undone.",
  delete: "Delete",
  cancel: "Cancel",
  close: "Close",
  deleted: "Deleted",
  cantDelete: "Couldn't delete it",
  /** The lock after a redacted file's title, for a screen reader. */
  redacted: "Redacted",
  /** Details: the file's facts, one to a line. */
  details: "Details",
  detailCourse: "Course",
  detailProfessor: "Professor",
  detailTerm: "Term",
  detailType: "Type",
  detailCopy: "Copy",
  detailRedacted: "Names blacked out",
  detailTags: "Tags",
  detailAdded: "Added",
  yes: "Yes",
  save: "Save",
  /** A course's name and nicknames (§ Course Names). */
  nameCourse: (label: string) => `Name ${label}`,
  nameCourseLine: "What members call this class. Any of these names finds its files.",
  courseName: "Course name",
  courseNameHint: "Calculus I",
  nameLocked: "Only a backwork admin can change a name that's set.",
  namedMeanwhile:
    "Someone just named this course. Only a backwork admin can change it.",
  alsoCalled: "Also called",
  nicknameHint: "Calc 1, then Enter",
  nicknames: "Nicknames",
  numbersMatch: "Numbers match either way: \u201cCalc 1\u201d also finds \u201cCalc I\u201d.",
  removeNickname: (text: string) => `Remove ${text}`,
  nothingChanged: "Nothing changed",
  savedCourse: (label: string) => `Saved ${label}`,
  cantSaveCourse: "Couldn't save the course",
  /** An admin's rename and merge (§ Taxonomy Admin). */
  renameProfessor: (name: string) => `Rename ${name}`,
  nameDepartment: (code: string) => `Name the ${code} department`,
  renameLine: "Every file filed under it shows the new name.",
  fullName: "Full name",
  name: "Name",
  departmentHint: "Computer Science",
  professorHint: "Dr. Lastname",
  saved: (name: string) => `Saved ${name}`,
  cantRename: "Couldn't rename it",
  mergeTitle: (label: string) => `Merge ${label}`,
  mergeLine:
    "Every file filed under it moves to the one you pick, then it's deleted. This can't be undone.",
  mergeInto: "Merge into",
  mergeIntoHint: "Pick one",
  merge: "Merge",
  merged: (label: string, count: number) =>
    `Merged ${label}. ${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"} moved.`,
  cantMerge: "Couldn't merge it",
  showMore: (count: number) => `Show all ${count.toLocaleString("en-US")}`,
} as const;

/** One course, department or professor on the clean-up list. */
export type BackworkCleanupRow = {
  entity: "course" | "department" | "professor";
  id: string;
  /** A course's code ("MATH 1010"), a department's code, or a professor's name. */
  label: string;
  /** A course's or department's name under its code; null for a professor. */
  fullName: string | null;
  /** What Rename starts from: a professor's name, a department's full name, a course's name. */
  current: string;
  /** How many of the library's files are filed under it. */
  files: number;
  /** A course's department and number, for the course dialog; null otherwise. */
  course: { departmentId: string; courseNumber: string } | null;
};

/**
 * The clean-up list (§ Course Names, § Taxonomy Admin): the chapter's named
 * courses by code, departments by code and professors by name, each with how
 * many files use it. A department or professor gets Delete only when none
 * does; the server refuses a delete while any file (a draft too, which the
 * library doesn't hold) still uses one, and that refusal is shown as its own
 * words. A course's Delete takes only its name and nicknames, so it is
 * offered whatever its count.
 */
export function backworkCleanupRows(library: {
  rows: readonly LibraryRow[] | null;
  departments: readonly BackworkDepartment[];
  professors: readonly BackworkProfessor[];
  courses?: readonly BackworkCourse[];
}): {
  courses: BackworkCleanupRow[];
  departments: BackworkCleanupRow[];
  professors: BackworkCleanupRow[];
} {
  const byDepartment = new Map<string, number>();
  const byProfessor = new Map<string, number>();
  const byCourse = new Map<string, number>();
  for (const row of library.rows ?? []) {
    if (row.department) {
      byDepartment.set(row.department.id, (byDepartment.get(row.department.id) ?? 0) + 1);
    }
    if (row.professor) {
      byProfessor.set(row.professor.id, (byProfessor.get(row.professor.id) ?? 0) + 1);
    }
    if (row.courseEntry) {
      byCourse.set(row.courseEntry.id, (byCourse.get(row.courseEntry.id) ?? 0) + 1);
    }
  }
  const departmentById = new Map(library.departments.map((d) => [d.id, d]));
  const byLabel = (a: BackworkCleanupRow, b: BackworkCleanupRow) =>
    a.label.localeCompare(b.label, "en-US", { sensitivity: "base" });
  // "MATH 210" before "MATH 1010".
  const byCode = (a: BackworkCleanupRow, b: BackworkCleanupRow) =>
    a.label.localeCompare(b.label, "en-US", { sensitivity: "base", numeric: true });
  const courses: BackworkCleanupRow[] = [];
  for (const entry of library.courses ?? []) {
    const department = departmentById.get(entry.department_id);
    const code = department
      ? backworkCourseCode(department.code, entry.course_number)
      : null;
    if (!department || !code) continue;
    courses.push({
      entity: "course",
      id: entry.id,
      label: code,
      fullName: entry.name ?? (entry.nicknames.length ? entry.nicknames.join(", ") : null),
      current: entry.name ?? "",
      files: byCourse.get(entry.id) ?? 0,
      course: {
        departmentId: department.id,
        courseNumber: backworkCourseNumber(department.code, entry.course_number),
      },
    });
  }
  return {
    courses: courses.sort(byCode),
    departments: library.departments
      .map((department) => ({
        entity: "department" as const,
        id: department.id,
        label: department.code,
        fullName: department.name,
        current: department.name ?? "",
        files: byDepartment.get(department.id) ?? 0,
        course: null,
      }))
      .sort(byLabel),
    professors: library.professors
      .map((professor) => ({
        entity: "professor" as const,
        id: professor.id,
        label: professor.name,
        fullName: null,
        current: professor.name,
        files: byProfessor.get(professor.id) ?? 0,
        course: null,
      }))
      .sort(byLabel),
  };
}

/** How many rows show before Show all, so a library of hundreds opens at once. */
export const BACKWORK_SHOWN = 50;

/** The filters' rows, in today's order (Course, Professor, Term, Type, Copy). */
const FILTERS: readonly {
  key: keyof LibraryFilters;
  label: string;
  anyLabel: string;
}[] = [
  { key: "course", label: "Course", anyLabel: "Any course" },
  { key: "professorId", label: "Professor", anyLabel: "Any professor" },
  { key: "term", label: "Term", anyLabel: "Any term" },
  { key: "type", label: "Type", anyLabel: "Any type" },
  { key: "variant", label: "Copy", anyLabel: "Any copy" },
];

/**
 * The views Resources has for this member: Documents where documents or
 * minutes are on, and Backwork where it is on and the member may browse it
 * (`backwork:upload` or `backwork:admin`, the library's read gate). The
 * same rule as the shell's Resources place (`hasShellPlace`), split by
 * view: until 3C12 the switch showed Backwork to everyone.
 */
export function resourcesViews(
  access: ShellAccess,
): readonly ("documents" | "backwork")[] {
  const on = (key: string) => isModuleEnabled(access.enabledModules, key);
  const views: ("documents" | "backwork")[] = [];
  if (on("documents") || on("meetings")) views.push("documents");
  if (mayBrowseBackwork(access)) views.push("backwork");
  // A council has neither; the page then keeps its Documents view.
  return views.length > 0 ? views : ["documents"];
}

/** Whether the Backwork view is this member's. */
export function mayBrowseBackwork(access: ShellAccess): boolean {
  return (
    access.kind !== "council" &&
    isModuleEnabled(access.enabledModules, "backwork") &&
    canAny(["backwork:upload", "backwork:admin"], access.permissions)
  );
}

/** What a member may do in Backwork, from their permissions. */
export type BackworkViewer = {
  /** `backwork:upload`: bulk upload, and naming a course. */
  uploads: boolean;
  /** `backwork:admin`: rename and merge, delete. */
  admin: boolean;
};

export function backworkViewer(
  permissions: readonly string[] | null | undefined,
): BackworkViewer {
  return {
    uploads: canAny(["backwork:upload"], permissions),
    admin: canAny(["backwork:admin"], permissions),
  };
}

/**
 * A row's lines (R4Docs' row language): the title, then one meta line with
 * the course ("MATH 1010 · Calculus I", with the nickname a search matched
 * in brackets), the type and its number, and the copy; the term at the
 * edge, where Documents puts when a file changed. A redacted file carries
 * the lock after its title.
 */
export type BackworkRowLines = {
  title: string;
  meta: string;
  term: string | null;
  redacted: boolean;
};

function backworkCourseLine(
  row: LibraryRow,
  nickname: string | null = null,
): string | null {
  const parts = [row.course, row.courseLabel].filter(Boolean).join(" · ");
  if (!parts) return null;
  return nickname ? `${parts} (${nickname})` : parts;
}

function backworkTypeLine(resource: BackworkResource): string | null {
  if (!resource.assignment_type) return null;
  return resource.assignment_number != null
    ? `${resource.assignment_type} ${resource.assignment_number}`
    : resource.assignment_type;
}

export function backworkRowLines(result: LibraryResult): BackworkRowLines {
  const row = result.item;
  return {
    title: row.title,
    meta: [
      backworkCourseLine(row, result.nickname),
      backworkTypeLine(row.resource),
      row.resource.document_variant,
    ]
      .filter(Boolean)
      .join(" · "),
    term: row.term,
    redacted: row.resource.is_redacted,
  };
}

/** A file's Details, one fact to a line, as Documents' Details lists them. */
export function backworkDetails(
  row: LibraryRow,
): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value) lines.push({ label, value });
  };
  add(BACKWORK_WORDS.detailCourse, backworkCourseLine(row));
  add(BACKWORK_WORDS.detailProfessor, row.professor?.name);
  add(BACKWORK_WORDS.detailTerm, row.term);
  add(BACKWORK_WORDS.detailType, backworkTypeLine(row.resource));
  add(BACKWORK_WORDS.detailCopy, row.resource.document_variant);
  add(
    BACKWORK_WORDS.detailRedacted,
    row.resource.is_redacted ? BACKWORK_WORDS.yes : null,
  );
  add(BACKWORK_WORDS.detailTags, row.resource.tags?.join(", "));
  add(BACKWORK_WORDS.detailAdded, formatDay(row.resource.created_at));
  return lines;
}

export type BackworkMenuAction =
  | "download"
  | "details"
  | "name-course"
  | "rename-professor"
  | "merge-professor"
  | "name-department"
  | "merge-department"
  | "delete";

export type BackworkMenuRow = {
  action: BackworkMenuAction;
  label: string;
  /** 0 reading it, 1 the officer's tidying, 2 Delete, each ruled apart. */
  group: 0 | 1 | 2;
  /**
   * What it acts on, as the row's quieter second line ("MATH 1010", "Dr.
   * Alvarez"), so a long name never cuts the action short.
   */
  detail?: string;
  /** A paid write: greyed on a lapsed chapter or offline (§ Browsing). */
  write?: true;
  destructive?: true;
};

/**
 * The one menu on a Backwork file, right click and "..." on web and a long
 * press on the phone: Download and Details; the course's entry for whoever
 * may name it (§ Course Names); an admin's rename and merge of the row's
 * professor and department (§ Taxonomy Admin); and Delete last, for an
 * admin. On the phone a tap already saves or shares the file, and the
 * officer's tidying stays on the web (plan 245's question 3), as 3C5 made
 * the phone's Resources menu smaller.
 */
export function backworkMenu(
  row: LibraryRow,
  viewer: BackworkViewer,
  options: {
    /** The course list has loaded: before then a named course looks unnamed. */
    coursesReady: boolean;
    phone?: boolean;
  },
): BackworkMenuRow[] {
  const rows: BackworkMenuRow[] = [
    {
      action: "download",
      label: options.phone ? "Save or share" : "Download",
      group: 0,
    },
    { action: "details", label: BACKWORK_WORDS.details, group: 0 },
  ];
  if (!options.phone) {
    const { course, professor, department } = row;
    const courseName = row.courseEntry?.name;
    if (
      options.coursesReady &&
      department &&
      course &&
      row.resource.course_number &&
      (viewer.admin || viewer.uploads)
    ) {
      rows.push({
        action: "name-course",
        label: !courseName
          ? "Name the course"
          : viewer.admin
            ? "Rename the course"
            : "Add a nickname",
        detail: course,
        group: 1,
        write: true,
      });
    }
    if (viewer.admin) {
      if (professor) {
        rows.push(
          {
            action: "rename-professor",
            label: "Rename the professor",
            detail: professor.name,
            group: 1,
            write: true,
          },
          {
            action: "merge-professor",
            label: "Merge the professor into another",
            detail: professor.name,
            group: 1,
            write: true,
          },
        );
      }
      if (department) {
        rows.push(
          {
            action: "name-department",
            label: "Name the department",
            detail: department.code,
            group: 1,
            write: true,
          },
          {
            action: "merge-department",
            label: "Merge the department into another",
            detail: department.code,
            group: 1,
            write: true,
          },
        );
      }
    }
  }
  if (viewer.admin) {
    rows.push({
      action: "delete",
      label: BACKWORK_WORDS.delete,
      group: 2,
      write: true,
      destructive: true,
    });
  }
  return rows;
}

/**
 * The course a row's "Name the course" entry edits, as the API stores it
 * (#5580), so the dialog finds the course the row joins even when its
 * number still holds the code.
 */
export function backworkCourseTarget(row: LibraryRow): {
  departmentId: string;
  courseNumber: string;
  label: string;
} | null {
  const { department, course } = row;
  const number = row.resource.course_number;
  if (!department || !course || !number) return null;
  return {
    departmentId: department.id,
    courseNumber: backworkCourseNumber(department.code, number),
    label: course,
  };
}

export type BackworkLibrary = {
  /** Every file with its course, professor and term, once the reads are in. */
  rows: readonly LibraryRow[] | null;
  /** The chapter's named courses have loaded (the course entry waits on them). */
  coursesReady: boolean;
  departments: readonly BackworkDepartment[];
  professors: readonly BackworkProfessor[];
  courses: readonly BackworkCourse[];
  failed: boolean;
  error: unknown;
  retrying: boolean;
  retry: () => void;
};

/**
 * The library, read whole once for the view (§ Browsing and Search: the
 * list comes back complete and is searched in memory), joined on its
 * departments and professors. Course names are extra: rows show the
 * department's name until they arrive, and a failed read leaves them so.
 * `enabled` is false for a member who can't browse it, whose reads would
 * only be refused.
 */
export function useBackworkLibrary(enabled: boolean): BackworkLibrary {
  const resources = useBackworkResources({ enabled });
  const departments = useDepartments({ enabled });
  const professors = useProfessors({ enabled });
  const courses = useBackworkCourses({ enabled });
  const rows = useMemo(
    () =>
      resources.data && departments.data && professors.data
        ? toLibraryRows(
            resources.data as BackworkResource[],
            departments.data as BackworkDepartment[],
            professors.data as BackworkProfessor[],
            (courses.data ?? []) as BackworkCourse[],
          )
        : null,
    [resources.data, departments.data, professors.data, courses.data],
  );
  const failed =
    enabled &&
    !rows &&
    (resources.isError || departments.isError || professors.isError);
  return {
    rows,
    coursesReady: courses.data !== undefined,
    departments: (departments.data ?? []) as BackworkDepartment[],
    professors: (professors.data ?? []) as BackworkProfessor[],
    courses: (courses.data ?? []) as BackworkCourse[],
    failed,
    error: resources.error ?? departments.error ?? professors.error ?? undefined,
    retrying:
      resources.isFetching || departments.isFetching || professors.isFetching,
    retry: () => {
      if (resources.isError) void resources.refetch();
      if (departments.isError) void departments.refetch();
      if (professors.isError) void professors.refetch();
    },
  };
}

export type BackworkSearch = {
  results: readonly LibraryResult[];
  /** The Filter button's rows (`FilterRowsBody`, the phone's sheet). */
  filterRows: readonly FilterRow[];
  /** How many filters are on, for the Filter button. */
  filterCount: number;
  /** A query or a filter narrows the list: the zip shows. */
  narrowed: boolean;
  setFilter: (key: keyof LibraryFilters, value: string | null) => void;
  clearFilters: () => void;
  /** The whole list shows, not only its start; for this search alone. */
  all: boolean;
  showAll: () => void;
};

/**
 * The filters and the query over the rows, as today's `/backwork` runs
 * them. A filter whose value no file has any more (a merge deleted the
 * professor it named) drops out rather than emptying the list, and stays
 * dropped. A filter with nothing to offer is left off.
 */
export function useBackworkSearch(
  rows: readonly LibraryRow[] | null,
  query: string,
): BackworkSearch {
  // Kept with the search over it, so the list is as it was left.
  const [filters, setFilters] = useKeptView<LibraryFilters>(
    "backwork:filters",
    NO_FILTERS,
  );
  const options = useMemo(() => filterOptions(rows ?? []), [rows]);
  const applied = useMemo(
    () => (rows ? liveFilters(filters, options) : filters),
    [rows, filters, options],
  );
  // Only `applied` is drawn, so the stale value never paints.
  useEffect(() => {
    if (applied !== filters) setFilters(applied);
  }, [applied, filters, setFilters]);
  const results = useMemo(
    () => (rows ? queryLibrary(rows, query, applied) : []),
    [rows, query, applied],
  );
  const setFilter = (key: keyof LibraryFilters, value: string | null) =>
    setFilters((prev) => ({ ...prev, [key]: value }));
  const filterRows = FILTERS.filter(
    (filter) =>
      options[OPTION_FOR[filter.key]].length > 0 || applied[filter.key] !== null,
  ).map((filter) =>
    anyFilterRow({
      key: filter.key,
      label: filter.label,
      anyLabel: filter.anyLabel,
      options: options[OPTION_FOR[filter.key]],
      value: applied[filter.key],
      onChange: (value) => setFilter(filter.key, value),
    }),
  );
  const [all, showAll] = useKeptShowAll(
    "backwork:all",
    [query, ...filterRows.map((row) => row.value)].join("\u0000"),
  );
  return {
    results,
    all,
    showAll,
    filterRows,
    filterCount: filtersOn(filterRows).length,
    narrowed: query.trim() !== "" || hasActiveFilters(applied),
    setFilter,
    clearFilters: () => setFilters(NO_FILTERS),
  };
}

/** Whether the zip may be made of this many files (the cap, § Browsing). */
export function zipAllowed(count: number): boolean {
  return count > 0 && count <= MAX_BACKWORK_ZIP_FILES;
}

/** The member's own drafts, for the line over the list; uploaders only. */
export function useBackworkDraftCount(enabled: boolean): number {
  const drafts = useBackworkDrafts({ enabled });
  return drafts.data?.length ?? 0;
}
