import {
  exportFileName,
  exportHeaders,
  rowsToCsv,
} from "@repo/formatting";
import { type ErrorCopyOptions, errorCopy } from "@repo/hooks/error-copy";
import {
  reportRowsToTsv as rowsToTsv,
  reportRowsToXlsx as rowsToXlsxData,
} from "@repo/hooks/report-rows";
import { downloadBlob } from "@/frapp/download";
import { signetDarkTokens } from "@repo/theme/signet";
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge sorts a `text-*` class it does not recognise as a size into
 * the text-colour group, and it cannot recognise the Signet type keys
 * (`text-caption`, `text-label`, …): they are names, not lengths or t-shirt
 * sizes. Unregistered, `cn("text-muted-foreground", "text-caption")` returns
 * `"text-caption"`, dropping the colour as a "conflict", and the reverse order
 * drops the size. It shipped that way: the 404/error crest's code label
 * (`crest-page.tsx`) lost its `text-caption` to `text-primary` and rendered at
 * 16px (#2842). The keys are the §7 roles, which the shared preset binds one to
 * one; `utils.spec.ts` holds the two lists together.
 */
/**
 * The same trap for foundations §9's control steps (`h-control-row`,
 * `min-h-control-list-row`, `size-control-small`, #6115): a name rather than a
 * length, so unregistered, `cn("h-control-small", "h-control-row")` kept both
 * and a caller's height lost to the component's by stylesheet order.
 */
const CONTROL_STEPS = Object.keys(signetDarkTokens.control).map(
  (step) => `control-${step.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
);

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: Object.keys(signetDarkTokens.typography.role) }],
      h: [{ h: CONTROL_STEPS }],
      "min-h": [{ "min-h": CONTROL_STEPS }],
      w: [{ w: CONTROL_STEPS }],
      "min-w": [{ "min-w": CONTROL_STEPS }],
      size: [{ size: CONTROL_STEPS }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export { asArray } from "./as-array";
import { guardDraft, guardIntDraft, parseGuardedInt } from "./parse-guarded-int";

export { guardIntDraft, parseGuardedInt };

/** Up-to-two-letter avatar fallback for a display name (e.g. "Jane Smith" → "JS"). */
export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

/**
 * {@link parseGuardedInt}'s sibling for a field that takes a decimal (service
 * hours, where `1.5` is 90 minutes as on mobile): a finite number >= `min`,
 * no larger than `Number.MAX_SAFE_INTEGER`, or `undefined`.
 */
export function parseGuardedDecimal(raw: string, min = 0): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min) return undefined;
  if (parsed > Number.MAX_SAFE_INTEGER) return undefined;
  return parsed;
}



/** {@link guardIntDraft} for a decimal field; see {@link parseGuardedDecimal}. */
export function guardDecimalDraft(raw: string): string | undefined {
  return guardDraft(raw, (text) => parseGuardedDecimal(text));
}

/**
 * The member's words for a caught error (a toast description, an inline
 * error): what to do next, from the shared map in `@repo/hooks`
 * (`errorCopy`), with `fallback` for a failure whose meaning depends on the
 * screen. It never shows a raw server message (principles.md P2.3).
 */
export function getErrorMessage(
  error: unknown,
  fallback: string,
  options?: ErrorCopyOptions,
): string {
  return errorCopy(error, fallback, options);
}

/**
 * `"Due Fri, Nov 6"`: a label before a formatted value, or null when the value
 * didn't format. The house date helpers return null for a value they can't
 * read, so guarding on the raw field and interpolating the result printed
 * "Due null" for a malformed date. Guard on the formatted value instead.
 */
export function labelled(
  label: string,
  formatted: string | null,
): string | null {
  return formatted ? `${label} ${formatted}` : null;
}

/**
 * Rows as tab-separated text for the clipboard, and as a typed `.xlsx` grid:
 * one copy, shared with the new Settings' Reports, in
 * `@repo/hooks/report-rows`.
 */
export { rowsToTsv, rowsToXlsxData };
export type { ReportXlsxCell as XlsxCell } from "@repo/hooks/report-rows";

/**
 * A browser download of in-memory bytes, with its object URL and anchor
 * always cleaned up: one copy, shared with the new Frapp, in
 * `frapp/download.ts`.
 */
export { downloadBlob };

/**
 * Serialize rows to CSV and download them as `frapp-<filenamePrefix>-<date>.csv`.
 * Shared so the MIME type and filename convention live in one place.
 */
export function downloadCsv(
  rows: Record<string, string>[],
  filenamePrefix: string,
): void {
  const blob = new Blob([rowsToCsv(rows)], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, exportFileName(filenamePrefix, "csv"));
}

/**
 * Write rows to a real Excel workbook and download it as
 * `frapp-<filenamePrefix>-<date>.xlsx`.
 *
 * The writer (`write-excel-file`) is imported here, on demand, so it reaches
 * the browser only when someone picks Excel, never with a page's first load.
 */
export async function downloadXlsx(
  rows: Record<string, string>[],
  filenamePrefix: string,
): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const data = rowsToXlsxData(rows).map((row, rowIndex) =>
    rowIndex === 0
      ? row.map((cell) =>
          cell ? { ...cell, fontWeight: "bold" as const } : cell,
        )
      : row,
  );
  // The writer does no auto-fit, and a date cell wider than its column shows
  // as ######## in Excel, so size each column to its longest value.
  const columns = exportHeaders(rows).map((header) => ({
    width: Math.min(
      60,
      Math.max(
        header.length,
        ...rows.map((row) => (row[header] ?? "").length),
      ) + 2,
    ),
  }));
  const blob = await writeXlsxFile(data, {
    stickyRowsCount: 1,
    columns,
  }).toBlob();
  downloadBlob(blob, exportFileName(filenamePrefix, "xlsx"));
}

/** The file types an export offers, in menu order. */
export const EXPORT_FORMATS = ["csv", "xlsx", "sheets"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * Hand rows to the member in the format they picked: a `.csv` download, an
 * `.xlsx` download, or tab-separated text on the clipboard to paste into a
 * Google Sheet (no Google account connection involved). The one entry point
 * behind `ExportMenu`, so Points, Billing and Reports cannot drift apart.
 * Rejects when the workbook cannot be built or the clipboard is refused.
 */
export async function exportRows(
  rows: Record<string, string>[],
  filenamePrefix: string,
  format: ExportFormat,
): Promise<void> {
  if (format === "xlsx") {
    await downloadXlsx(rows, filenamePrefix);
  } else if (format === "sheets") {
    await navigator.clipboard.writeText(rowsToTsv(rows));
  } else {
    downloadCsv(rows, filenamePrefix);
  }
}

const EXPORT_FORMAT_STORAGE_KEY = "frapp.export-format";

/**
 * The file type this browser last exported with, or null. localStorage,
 * best-effort: a private window or blocked site data throws or reads empty,
 * and the menu then marks nothing.
 */
export function readLastExportFormat(): ExportFormat | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(EXPORT_FORMAT_STORAGE_KEY);
    return EXPORT_FORMATS.find((format) => format === stored) ?? null;
  } catch {
    return null;
  }
}

export function rememberExportFormat(format: ExportFormat): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EXPORT_FORMAT_STORAGE_KEY, format);
  } catch {
    // Remembering is a convenience; the export itself already happened.
  }
}
