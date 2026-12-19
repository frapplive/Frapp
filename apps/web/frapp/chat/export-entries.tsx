"use client";

import { REPORTS_PAGE_WORDS } from "@repo/hooks/reports-settings";
import {
  exportReportRows,
  type ReportExportFormat,
} from "../settings/reports-export";
import type { MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";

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
      .catch(() =>
        toast({
          line:
            format === "sheets"
              ? REPORTS_PAGE_WORDS.copyFailed
              : REPORTS_PAGE_WORDS.exportFailed,
        }),
      );
  };
  return [
    {
      label: REPORTS_PAGE_WORDS.csv,
      icon: <S.document />,
      onSelect: () => run("csv"),
    },
    {
      label: REPORTS_PAGE_WORDS.xlsx,
      icon: <S.sheet />,
      onSelect: () => run("xlsx"),
    },
    {
      label: REPORTS_PAGE_WORDS.sheets,
      icon: <S.copyForSheets />,
      onSelect: () => run("sheets"),
    },
  ];
}
