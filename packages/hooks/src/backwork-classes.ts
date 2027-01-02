"use client";

import { useMemo } from "react";
import type { TicketColour } from "@repo/theme/paper";
import {
  ASSIGNMENT_TYPES,
  EVENT_TYPE_COLOR_KEYS,
  backworkCourseNumber,
} from "@repo/validation";
import type { BackworkCourseFields } from "./backwork-fields";
import {
  compareByTerm,
  NO_FILTERS,
  queryLibrary,
  type LibraryResult,
  type LibraryRow,
} from "./backwork-library";
import { classifyFile } from "./document-library";
import { fileTile } from "./file-tile";

/**
 * Backwork as the classes its files are for, each a card in its
 * department's colour, and one class as its files by kind. Worked out from
 * the library's rows, so a class is there as long as a file is.
 */

export type BackworkClass = {
  /** What its address names it by: its code, or `OTHER_CLASS_KEY`. */
  key: string;
  /** What the college calls it: "MATH 2010". */
  code: string;
  /** What a file added to it starts with; null for the files of no class. */
  course: BackworkCourseFields | null;
  /** What it is, once someone has named it: "Calculus II". */
  name: string | null;
  /** Under its code: its name, or its department's while it has none. */
  about: string | null;
  color: TicketColour;
  /** Who teaches it, as far as its files say. */
  professors: readonly string[];
  /** Its files, newest term first. */
  rows: readonly LibraryRow[];
};

/** The card for files that name no class. */
export const OTHER_CLASS_KEY = "other-files";

const OTHER_CLASS = "Other files";

/** How many cards show before Show all, and on Resources' own strip. */
export const CLASSES_SHOWN = 24;
const RECENT_CLASSES_SHOWN = 12;

const CODE_ORDER = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

/** One class however its files typed its number: "2010h" is "2010H". */
export function backworkClassKey(row: LibraryRow): string {
  return row.course?.toUpperCase() ?? OTHER_CLASS_KEY;
}

function courseFields({
  department,
  resource,
}: LibraryRow): BackworkCourseFields {
  return {
    department_code: department?.code ?? "",
    course_number: backworkCourseNumber(
      department?.code,
      resource.course_number ?? "",
    ),
  };
}

/** Where a department starts looking for its colour, the same every time. */
function colourStart(code: string): number {
  let sum = 0;
  for (const letter of code.toUpperCase()) {
    sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  }
  return sum % EVENT_TYPE_COLOR_KEYS.length;
}

/**
 * Each department's colour. One keeps the colour its letters give it unless
 * another before it has that one, so departments side by side differ until
 * there are more of them than colours.
 */
function departmentColours(
  codes: Iterable<string>,
): ReadonlyMap<string, TicketColour> {
  const colours = new Map<string, TicketColour>();
  const taken = new Set<TicketColour>();
  for (const code of [...new Set(codes)].sort(CODE_ORDER.compare)) {
    const start = colourStart(code);
    const inTurn = EVENT_TYPE_COLOR_KEYS.map(
      (_, step) =>
        EVENT_TYPE_COLOR_KEYS[(start + step) % EVENT_TYPE_COLOR_KEYS.length]!,
    );
    const colour = inTurn.find((one) => !taken.has(one)) ?? inTurn[0]!;
    taken.add(colour);
    colours.set(code, colour);
  }
  return colours;
}

/** The classes A to Z, with whatever names no class last. */
export function backworkClasses(rows: readonly LibraryRow[]): BackworkClass[] {
  const colours = departmentColours(
    rows.flatMap((row) =>
      row.course && row.department ? [row.department.code] : [],
    ),
  );
  const byKey = new Map<string, LibraryRow[]>();
  for (const row of rows) {
    const key = backworkClassKey(row);
    const inIt = byKey.get(key);
    if (inIt) inIt.push(row);
    else byKey.set(key, [row]);
  }
  return [...byKey]
    .map(([key, inIt]): BackworkClass => {
      const first = inIt[0]!;
      const other = key === OTHER_CLASS_KEY;
      return {
        key,
        code: other ? OTHER_CLASS : key,
        course: other ? null : courseFields(first),
        name: other ? null : (first.courseEntry?.name ?? null),
        about: other ? null : first.courseLabel,
        color:
          (!other && first.department && colours.get(first.department.code)) ||
          "plain",
        professors: [
          ...new Set(
            inIt.flatMap((row) => (row.professor ? [row.professor.name] : [])),
          ),
        ],
        rows: [...inIt].sort(compareByTerm),
      };
    })
    .sort(
      (a, b) =>
        Number(a.key === OTHER_CLASS_KEY) - Number(b.key === OTHER_CLASS_KEY) ||
        CODE_ORDER.compare(a.code, b.code),
    );
}

const filesWord = (count: number) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"}`;

/** Under a class's name: "3 files", and on its own page who teaches it first. */
export function backworkClassLine(
  entry: BackworkClass,
  { teachers = false }: { teachers?: boolean } = {},
): string {
  const { professors } = entry;
  const who =
    professors.length > 2
      ? `${professors.length} professors`
      : professors.join(" and ");
  return [teachers ? who : "", filesWord(entry.rows.length)]
    .filter(Boolean)
    .join(" · ");
}

/** A class's card said aloud. */
export function backworkClassLabel(
  entry: BackworkClass,
  options?: { teachers?: boolean },
): string {
  return [entry.code, entry.about, backworkClassLine(entry, options)]
    .filter(Boolean)
    .join(", ");
}

const newest = (rows: readonly LibraryRow[]) =>
  rows.reduce(
    (at, row) => (row.resource.created_at > at ? row.resource.created_at : at),
    "",
  );

/** The classes someone added to last come first: Resources' own strip. */
export function recentClasses(
  classes: readonly BackworkClass[],
  shown = RECENT_CLASSES_SHOWN,
): BackworkClass[] {
  return classes
    .map((entry) => ({ entry, at: newest(entry.rows) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, shown)
    .map(({ entry }) => entry);
}

/** One file, as a class's page and the last ones added list it. */
export type BackworkFileRow = {
  row: LibraryRow;
  title: string;
  /** Its term and which copy it is, after its class where it isn't said. */
  meta: string;
  /** The letters on its tile, or null for a symbol. */
  says: string | null;
  color: TicketColour;
  /** Its names are blacked out. */
  redacted: boolean;
};

const typeAndNumber = ({ resource }: LibraryRow) =>
  [resource.assignment_type ?? "File", resource.assignment_number]
    .filter((part) => part !== null)
    .join(" ");

/** The letters on a backwork file's tile, from the file it is stored as. */
function backworkFileSays(row: LibraryRow): string | null {
  return fileTile(
    classifyFile({
      storage_path: row.resource.storage_path,
      content_type: null,
    }).kind,
  ).says;
}

function fileRow(
  row: LibraryRow,
  entry: BackworkClass,
  { nameClass, nickname }: { nameClass: boolean; nickname?: string | null },
): BackworkFileRow {
  const own = row.resource.title?.trim();
  const inClass = nameClass && entry.key !== OTHER_CLASS_KEY;
  return {
    row,
    title:
      own ||
      (inClass
        ? `${entry.name ?? entry.code}, ${typeAndNumber(row)}`
        : typeAndNumber(row)),
    meta: [
      // The nickname a search matched, so the row says why it is there.
      nickname && inClass
        ? `${entry.code} (${nickname})`
        : own && inClass
          ? entry.code
          : null,
      row.term,
      row.resource.document_variant,
    ]
      .filter(Boolean)
      .join(" · "),
    says: backworkFileSays(row),
    color: entry.color,
    redacted: row.resource.is_redacted,
  };
}

/** A kind of file, as the heading over all of them says it. */
export const KIND_HEADINGS: Record<(typeof ASSIGNMENT_TYPES)[number], string> =
  {
    Exam: "Exams",
    Midterm: "Midterms",
    "Final Exam": "Finals",
    Quiz: "Quizzes",
    Homework: "Homework",
    Lab: "Labs",
    Project: "Projects",
    "Study Guide": "Study guides",
    Notes: "Notes",
    Slides: "Slides",
    Activity: "Activities",
    Other: "Other",
  };

/** One class's files, a run for each kind it has, newest term first in each. */
export function backworkClassKinds(
  entry: BackworkClass,
): { heading: string; rows: BackworkFileRow[] }[] {
  const kindOf = (row: LibraryRow) =>
    ASSIGNMENT_TYPES.find((type) => type === row.resource.assignment_type) ??
    "Other";
  return ASSIGNMENT_TYPES.flatMap((type) => {
    const rows = entry.rows.filter((row) => kindOf(row) === type);
    return rows.length > 0
      ? [
          {
            heading: KIND_HEADINGS[type],
            rows: rows.map((row) => fileRow(row, entry, { nameClass: false })),
          },
        ]
      : [];
  });
}

/** The last files anyone added, whatever their class. */
export function backworkAddedLately(
  classes: readonly BackworkClass[],
  shown = 5,
): BackworkFileRow[] {
  return classes
    .flatMap((entry) => entry.rows.map((row) => ({ row, entry })))
    .sort((a, b) =>
      b.row.resource.created_at.localeCompare(a.row.resource.created_at),
    )
    .slice(0, shown)
    .map(({ row, entry }) => fileRow(row, entry, { nameClass: true }));
}

/** What a search or a filter found, each saying its class and what it is. */
export function backworkFound(
  results: readonly LibraryResult[],
  classes: readonly BackworkClass[],
): BackworkFileRow[] {
  const byKey = new Map(classes.map((entry) => [entry.key, entry]));
  return results.flatMap(({ item, nickname }) => {
    const entry = byKey.get(backworkClassKey(item));
    return entry ? [fileRow(item, entry, { nameClass: true, nickname })] : [];
  });
}

/** The classes of a library, once it is read. */
export function useBackworkClasses(
  rows: readonly LibraryRow[] | null,
): BackworkClass[] {
  return useMemo(() => (rows ? backworkClasses(rows) : []), [rows]);
}

/** The backwork a search of all of Resources finds. */
export function useBackworkFound(
  rows: readonly LibraryRow[] | null,
  query: string,
): BackworkFileRow[] {
  const classes = useBackworkClasses(rows);
  return useMemo(
    () =>
      rows && query.trim()
        ? backworkFound(queryLibrary(rows, query, NO_FILTERS), classes)
        : [],
    [rows, classes, query],
  );
}

/** One class with only the files a search of it finds. */
export function useClassFound(
  entry: BackworkClass | null,
  query: string,
): BackworkClass | null {
  return useMemo(
    () =>
      entry && query.trim()
        ? {
            ...entry,
            rows: queryLibrary(entry.rows, query, NO_FILTERS).map(
              ({ item }) => item,
            ),
          }
        : entry,
    [entry, query],
  );
}
