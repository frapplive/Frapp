"use client";

import { exportFileName, rowsToCsv } from "@repo/formatting";
import {
  reportRowsToTsv,
  reportRowsToXlsx,
} from "@repo/hooks/reports-settings";

/**
 * Handing a report's rows over on web (3F10, #7452): a `.csv` download, an
 * `.xlsx` download, or tab-separated text on the clipboard for a Google
 * Sheet, under today's names (`frapp-<kind>-<date>.<ext>`). Today's
 * `exportRows` (`apps/web/lib/utils.ts`) does the same behind the fence;
 * the cells' rules are shared (`@repo/formatting`'s CSV,
 * `@repo/hooks/reports-settings`' TSV and workbook grid).
 */
export type ReportExportFormat = "csv" | "xlsx" | "sheets";

/** In-memory bytes to a download; the object URL and anchor always go. */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }
}

/** A signed link (the PDF) to a download, keeping its filename. */
export function downloadLink(url: string, filename: string): void {
  if (typeof window === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.rel = "noopener";
  anchor.download = filename;
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}

/** Rejects when the workbook can't be built or the clipboard is refused. */
export async function exportReportRows(
  rows: Record<string, string>[],
  prefix: string,
  format: ReportExportFormat,
): Promise<void> {
  if (format === "sheets") {
    await navigator.clipboard.writeText(reportRowsToTsv(rows));
    return;
  }
  if (format === "csv") {
    downloadBlob(
      new Blob([rowsToCsv(rows)], { type: "text/csv;charset=utf-8" }),
      exportFileName(prefix, "csv"),
    );
    return;
  }
  // The writer reaches the browser only when someone picks Excel.
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const data = reportRowsToXlsx(rows).map((row, index) =>
    index === 0
      ? row.map((cell) =>
          cell ? { ...cell, fontWeight: "bold" as const } : cell,
        )
      : row,
  );
  const headers = data[0] ?? [];
  const columns = headers.map((_, column) => ({
    width: Math.min(
      60,
      Math.max(
        ...data.map((row) => String(row[column]?.value ?? "").length),
      ) + 2,
    ),
  }));
  const blob = await writeXlsxFile(data, {
    stickyRowsCount: 1,
    columns,
  }).toBlob();
  downloadBlob(blob, exportFileName(prefix, "xlsx"));
}
