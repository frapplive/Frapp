import {
  CURRENCY_AMOUNT,
  exportHeaders,
  neutralizeFormulaCell,
} from "@repo/formatting";
import type { ReportTruncation } from "./use-reports";

/**
 * A report's rows and the files made from them, with no React and no
 * reads, so both the new Settings (`./reports-settings`, which re-exports
 * these) and today's web (`reports-page.tsx`, and `apps/web/lib/utils.ts`'s
 * `rowsToTsv` and `rowsToXlsxData`) use the one copy.
 */

type ReportRow = Record<string, unknown>;

/** A report's payload as rows: `{ rows }`, `{ entries }`, or a bare array. */
export function reportRowsOf(payload: unknown): ReportRow[] {
  if (Array.isArray(payload)) return payload as ReportRow[];
  if (payload && typeof payload === "object") {
    const bag = payload as Record<string, unknown>;
    for (const key of ["rows", "entries", "members", "items", "data"]) {
      const candidate = bag[key];
      if (Array.isArray(candidate)) return candidate as ReportRow[];
    }
  }
  return [];
}

/** One row's keys flattened (`a.b`), each value a string; arrays as JSON. */
export function flattenReportRow(
  value: unknown,
  prefix = "",
): Record<string, string> {
  const result: Record<string, string> = {};
  if (value === null || value === undefined) return result;
  if (typeof value !== "object") {
    result[prefix || "value"] = String(value);
    return result;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      Object.assign(result, flattenReportRow(child, next));
    } else if (Array.isArray(child)) {
      result[next] = JSON.stringify(child);
    } else {
      result[next] = child === null || child === undefined ? "" : String(child);
    }
  }
  return result;
}

/**
 * One sentence naming what the API said was cut. The server's note wins
 * over the row cap: a roster truncated by its transaction read is the right
 * length with wrong balances, so a row limit it never reached reads as a
 * false alarm. Without either, the new Settings says "the server" and
 * today's page (`reports-page.tsx`) keeps its own "the API".
 */
export function reportTruncationSummary(
  truncation: ReportTruncation,
  reporter: "server" | "API" = "server",
): string {
  if (truncation.note) {
    return `${truncation.note[0]?.toUpperCase()}${truncation.note.slice(1)}.`;
  }
  return truncation.rowLimit
    ? `Capped at ${truncation.rowLimit.toLocaleString("en-US")} rows.`
    : `The ${reporter} reported this report as incomplete.`;
}

/**
 * Rows as tab-separated text for the clipboard, the shape Google Sheets
 * splits into cells on paste. A tab or line break inside a cell would start
 * a new cell or row there, so each becomes a space; formula-shaped cells are
 * made inert the way the CSV's are, before the flattening, so a cell that
 * led with a tab still gets its apostrophe. A cell holding a double quote is
 * quoted the way the CSV's is: a paste reads a leading `"` as the start of a
 * quoted cell and would otherwise swallow the cells after it.
 */
export function reportRowsToTsv(rows: Record<string, string>[]): string {
  if (rows.length === 0) return "";
  const headers = exportHeaders(rows);
  const cell = (value: string) => {
    const flat = neutralizeFormulaCell(value).replace(/[\t\r\n]+/g, " ");
    return flat.includes('"') ? `"${flat.replace(/"/g, '""')}"` : flat;
  };
  const lines = [headers.map(cell).join("\t")];
  for (const row of rows) {
    lines.push(headers.map((header) => cell(row[header] ?? "")).join("\t"));
  }
  return lines.join("\n");
}

/** One `.xlsx` cell: a typed value with its number format, or empty. */
export type ReportXlsxCell =
  | { value: string; type: StringConstructor }
  | { value: number; type: NumberConstructor; format?: string }
  | { value: Date; type: DateConstructor; format: string }
  | null;

type XlsxColumnKind = "number" | "currency" | "date" | "datetime" | "text";

// No leading zeros (a zip code or a roll number is text) and at most 15
// digits, the most a spreadsheet number holds exactly.
const XLSX_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function xlsxCellKind(value: string): XlsxColumnKind {
  if (XLSX_NUMBER.test(value) && value.replace(/\D/g, "").length <= 15) {
    return "number";
  }
  if (CURRENCY_AMOUNT.test(value)) return "currency";
  if (ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))) return "date";
  if (ISO_DATETIME.test(value) && !Number.isNaN(Date.parse(value))) {
    return "datetime";
  }
  return "text";
}

/**
 * Rows as a typed `.xlsx` grid: a header row, then a row per record, a
 * column typed only when every non-empty cell in it is that type, so one
 * stray value can't split a column into two types that sort apart.
 * Timestamps are written in UTC, since a workbook cell carries no time
 * zone, and text cells are typed as text, so a formula-shaped string is
 * shown, never evaluated.
 */
export function reportRowsToXlsx(
  rows: Record<string, string>[],
): ReportXlsxCell[][] {
  const headers = exportHeaders(rows);
  const kinds = headers.map((header): XlsxColumnKind => {
    let kind: XlsxColumnKind | null = null;
    for (const row of rows) {
      const value = row[header] ?? "";
      if (value === "") continue;
      const cellKind = xlsxCellKind(value);
      if (kind !== null && kind !== cellKind) return "text";
      kind = cellKind;
    }
    return kind ?? "text";
  });
  const data: ReportXlsxCell[][] = [
    headers.map((header) => ({ value: header, type: String })),
  ];
  for (const row of rows) {
    data.push(
      headers.map((header, index): ReportXlsxCell => {
        const value = row[header] ?? "";
        if (value === "") return null;
        switch (kinds[index]) {
          case "number":
            return { value: Number(value), type: Number };
          case "currency":
            return {
              value: Number(value.replace(/[$,]/g, "")),
              type: Number,
              format: "$#,##0.00",
            };
          case "date":
            return { value: new Date(value), type: Date, format: "yyyy-mm-dd" };
          case "datetime":
            return {
              value: new Date(value),
              type: Date,
              format: "yyyy-mm-dd hh:mm:ss",
            };
          default:
            return { value, type: String };
        }
      }),
    );
  }
  return data;
}
