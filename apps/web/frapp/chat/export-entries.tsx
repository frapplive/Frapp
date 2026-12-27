"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { REPORTS_PAGE_WORDS } from "@repo/hooks/reports-settings";
import {
  exportReportRows,
  type ReportExportFormat,
} from "../settings/reports-export";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "../ui/toast";

/**
 * A card's Export menu (#7590), today's file types: a `.csv`, an `.xlsx`,
 * or the rows on the clipboard for a Google Sheet, through Reports' own
 * writer (`exportReportRows`) under today's file names (`filenamePrefix`,
 * from `cardExportFilenamePrefix`). The rows are built when a type is
 * picked, so the file holds the card as it is then; with none, nothing is
 * written. A sign-up card and a form's Responses both use it.
 */
export function exportEntries(
  filenamePrefix: string,
  rowsOf: () => Record<string, string>[],
): MenuEntry[] {
  const run = (format: ReportExportFormat) => {
    const rows = rowsOf();
    if (rows.length === 0) return;
    exportReportRows(rows, filenamePrefix, format)
      .then(() => {
        if (format === "sheets") {
          toast({
            line: REPORTS_PAGE_WORDS.copied(rows.length),
            track: "export-entries: copied",
          });
        }
      })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(
            error,
            format === "sheets"
              ? REPORTS_PAGE_WORDS.copyFailed
              : REPORTS_PAGE_WORDS.exportFailed,
          ),
          track: "export-entries: export failed",
        }),
      );
  };
  return [
    {
      label: REPORTS_PAGE_WORDS.csv,
      icon: <Symbol name="document" />,
      onSelect: () => run("csv"),
    },
    {
      label: REPORTS_PAGE_WORDS.xlsx,
      icon: <Symbol name="sheet" />,
      onSelect: () => run("xlsx"),
    },
    {
      label: REPORTS_PAGE_WORDS.sheets,
      icon: <Symbol name="copyForSheets" />,
      onSelect: () => run("sheets"),
    },
  ];
}
