import {
  SORT_OPTIONS,
  type DocumentMarkFilter,
  type DocumentSort,
  type FileKind,
} from "./document-library";
import {
  anyFilterRow,
  type FilterRow,
  type FilterRowOption,
} from "./filter-rows";

/**
 * Documents' filter rows (#5569), built once in the order and words of web's
 * Filters menu (`apps/web/components/documents/document-filters.tsx`):
 * Uploaded by, Date added, File type, Pinned and Starred, then Sort. The
 * phone's `FilterSheet` draws them behind its one Filters chip, with Folder
 * leading, since a phone has no room for web's folder rail.
 *
 * A filter with nothing to offer is left out, as `directoryFilterRows` does:
 * Folder while the chapter has none, Uploaded by while nobody has uploaded,
 * File type while the library holds no file.
 *
 * Web's custom date range is not a row: it holds two date fields, which a
 * `FilterRow`'s list of options can't, and a phone date picker waits for a
 * store build. Moving web's menu onto `FilterMenu` and these rows is #6272.
 */

/** Date added's presets, the ones both apps offer by name. */
export type DocumentDatePreset = "semester" | "30d";

/**
 * Pinned and Starred as one row's options. Web draws them as two toggles;
 * both on shows a file that is either (#4290), which is the last option here.
 */
export const DOCUMENT_MARK_OPTIONS: readonly {
  value: "pinned" | "starred" | "either";
  label: string;
}[] = [
  { value: "pinned", label: "Pinned" },
  { value: "starred", label: "Starred" },
  { value: "either", label: "Pinned or starred" },
];

/** The mark filter as the row's value: `null` while neither is on. */
export function markFilterValue(
  marks: DocumentMarkFilter,
): "pinned" | "starred" | "either" | null {
  if (marks.pinned && marks.starred) return "either";
  if (marks.pinned) return "pinned";
  if (marks.starred) return "starred";
  return null;
}

/** The row's value back as the mark filter. */
export function markFilterFrom(value: string | null): DocumentMarkFilter {
  return {
    pinned: value === "pinned" || value === "either",
    starred: value === "starred" || value === "either",
  };
}

type AnyFilter = {
  options: readonly FilterRowOption[];
  value: string | null;
  onChange: (value: string | null) => void;
};

export function documentFilterRows(input: {
  /** `null` where the screen keeps the folder elsewhere (web's rail). */
  folder: AnyFilter | null;
  uploader: AnyFilter;
  date: {
    value: DocumentDatePreset | null;
    /** The chapter's semesters have loaded; until then This semester waits. */
    semesterKnown: boolean;
    onChange: (value: DocumentDatePreset | null) => void;
  };
  kind: {
    options: readonly { value: FileKind; label: string }[];
    value: FileKind | null;
    onChange: (value: FileKind | null) => void;
  };
  marks: {
    value: DocumentMarkFilter;
    onChange: (value: DocumentMarkFilter) => void;
  };
  sort: { value: DocumentSort; onChange: (value: DocumentSort) => void };
}): FilterRow[] {
  const { folder, uploader, date, kind, marks, sort } = input;
  return [
    ...(folder && folder.options.length > 0
      ? [
          anyFilterRow({
            key: "folder",
            label: "Folder",
            anyLabel: "All folders",
            ...folder,
          }),
        ]
      : []),
    ...(uploader.options.length > 0
      ? [
          anyFilterRow({
            key: "uploader",
            label: "Uploaded by",
            anyLabel: "Anyone",
            ...uploader,
          }),
        ]
      : []),
    anyFilterRow({
      key: "date",
      label: "Date added",
      anyLabel: "Any time",
      options: [
        ...(date.semesterKnown
          ? [{ value: "semester", label: "This semester" }]
          : []),
        { value: "30d", label: "Last 30 days" },
      ],
      // This semester reads as no filter until the semesters load, as
      // `isActiveDateFilter` has it.
      value:
        date.value === "semester" && !date.semesterKnown ? null : date.value,
      onChange: (value) => date.onChange(value as DocumentDatePreset | null),
    }),
    ...(kind.options.length > 0
      ? [
          anyFilterRow({
            key: "kind",
            label: "File type",
            anyLabel: "Any type",
            options: kind.options,
            value: kind.value,
            onChange: (value) => kind.onChange(value as FileKind | null),
          }),
        ]
      : []),
    anyFilterRow({
      key: "marks",
      label: "Pinned and starred",
      anyLabel: "Any file",
      options: DOCUMENT_MARK_OPTIONS,
      value: markFilterValue(marks.value),
      onChange: (value) => marks.onChange(markFilterFrom(value)),
    }),
    {
      key: "sort",
      label: "Sort",
      options: SORT_OPTIONS,
      value: sort.value,
      anyValue: "name",
      onChange: (value) => sort.onChange(value as DocumentSort),
      isSort: true,
    },
  ];
}
