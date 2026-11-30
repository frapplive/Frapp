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
 * Documents' filter rows (#5569, #6272): Uploaded by, Date added, File type,
 * Pinned and starred, then Sort. Web's `FilterMenu` and the phone's
 * `FilterSheet` both draw them; the phone leads with Folder, since a phone
 * has no room for web's folder rail.
 *
 * A filter with nothing to offer is left out, as `directoryFilterRows` does:
 * Folder while the chapter has none, Uploaded by while nobody has uploaded,
 * File type while the library holds no file.
 *
 * Web's custom date range is one more Date added option, "Custom range…",
 * which hands off to the screen (`date.custom.onPick`) to ask for its two
 * dates, as Google Drive's Date modified menu opens its Custom date range
 * dialog. The row then names the range it holds. The phone leaves `custom`
 * out and offers the presets: its date picker waits for a store build.
 */

/** Date added's presets, the ones both apps offer by name. */
export type DocumentDatePreset = "semester" | "30d";

/** Date added's value as the row holds it: a preset, or web's custom range. */
type DocumentDateChoice = DocumentDatePreset | "custom";

/** The Custom range option's label in the list; the "…" says a dialog follows. */
const CUSTOM_RANGE_OPTION = "Custom range…";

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
    value: DocumentDateChoice | null;
    /** The chapter's semesters have loaded; until then This semester waits. */
    semesterKnown: boolean;
    /** A preset picked, or `null` for Any time. */
    onChange: (value: DocumentDatePreset | null) => void;
    /**
     * Web's custom range: offers Custom range… and asks the screen for the
     * dates when it's picked. `label` names the range that's set ("Since
     * 2026-09-01"), shown on the row and its applied chip.
     */
    custom?: { label: string | null; onPick: () => void };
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
        ...(date.custom
          ? [
              {
                value: "custom",
                label: CUSTOM_RANGE_OPTION,
                short: date.custom.label ?? "Custom range",
              },
            ]
          : []),
      ],
      // This semester reads as no filter until the semesters load, as
      // `isActiveDateFilter` has it, and so does a custom range with no
      // dates, or one on a screen that doesn't offer it.
      value:
        (date.value === "semester" && !date.semesterKnown) ||
        (date.value === "custom" && !date.custom?.label)
          ? null
          : date.value,
      onChange: (value) => {
        if (value === "custom") date.custom?.onPick();
        else date.onChange(value as DocumentDatePreset | null);
      },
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
