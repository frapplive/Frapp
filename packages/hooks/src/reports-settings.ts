"use client";

import { useMemo, useRef, useState } from "react";
import {
  CURRENCY_AMOUNT,
  exportHeaders,
  formatDayTime,
  formatEventDayTime,
  formatEventWhenOr,
  neutralizeFormulaCell,
} from "@repo/formatting";
import {
  PRIVACY_SETTINGS_COPY,
  REPORTS_COPY,
  can,
  privacySettingsFootnote,
  type ReportKindKey,
} from "@repo/validation";
import { memberLabel } from "./display-names";
import { describeLoadFailure, errorCopy } from "./error-copy";
import { useServiceSemesterStart } from "./standings";
import { useEvents } from "./use-events";
import { useMembers, type MemberProfile } from "./use-members";
import {
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
} from "./use-org-config";
import {
  isReportExportEnvelope,
  useAttendanceReport,
  usePointsReport,
  useRosterReport,
  useServiceReport,
  type ReportExportEnvelope,
  type ReportFormat,
  type ReportResponse,
  type ReportTruncation,
} from "./use-reports";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Reports and data (3F10, #7452; R15Settings): the four
 * reports as rows (Attendance, Points, Member roster, Service hours), each
 * opening a report with its dates, a preview and an Export menu, and
 * Chapter analytics, which was the Privacy page's one switch. Web's page and
 * the phone's screens both draw this model; the report's rules are today's
 * (`reports-page.tsx`'s export form, #6031), moved here so both apps keep
 * them.
 *
 * Who sees what is the API's: the reports are POSTs on `ReportController`
 * under `reports:export`, and only while the chapter has Reports on (the
 * search entry's `module`). Generating one is a paid operation (#841), so
 * the apps hold Generate and PDF behind the chapter's subscription; the
 * Export menu's CSV, Excel and clipboard copy serialize the preview already
 * in memory and never reach the API. Chapter analytics reads the chapter's
 * config (`chapter-config:view`) and saves through its audited PATCH
 * (`chapter-config:manage`).
 */

export const REPORT_KINDS: readonly ReportKindKey[] = [
  "attendance",
  "points",
  "roster",
  "service",
];

/** How many rows the preview draws. */
export const REPORT_PREVIEW_ROWS = 25;

const lower = (kind: ReportKindKey) => REPORTS_COPY.kinds[kind].toLowerCase();

export const REPORTS_PAGE_WORDS = {
  ...REPORTS_COPY,
  title: "Reports and data",
  reports: "Reports",
  privacy: PRIVACY_SETTINGS_COPY.title,
  analytics: PRIVACY_SETTINGS_COPY.label,
  analyticsLine: PRIVACY_SETTINGS_COPY.line,
  analyticsFootnote: privacySettingsFootnote,
  analyticsFailed: "Couldn't load the chapter's privacy settings.",
  analyticsSaveFailed: (reason: string) =>
    `${PRIVACY_SETTINGS_COPY.saveFailed}. ${reason}`,
  loading: "Loading reports",
  /** A report opened by a link whose kind isn't one. */
  noSuchReport: "That report isn't here.",
  cantExport:
    "Your role can't export chapter data. Ask your chapter president for access.",
  /** The Export menu's rows. */
  csv: "CSV",
  xlsx: "Excel (.xlsx)",
  sheets: "Copy for Google Sheets",
  pdf: "PDF",
  /** The phone's Export sheet's rows: each goes to the share sheet. */
  shareCsv: "Share as CSV",
  sharePdf: "Share as PDF",
  idle: "Generate a report to preview it here.",
  none: "Nothing in this chapter matches these filters.",
  generating: "Generating report",
  preparingPdf: "Preparing PDF",
  incomplete: "Incomplete report",
  incompleteLine: (summary: string) =>
    `${summary} This preview and any export built from it are not a complete record of the chapter.`,
  failed: (kind: ReportKindKey) => `Couldn't generate ${lower(kind)} report`,
  pdfFailed: (kind: ReportKindKey) => `Couldn't export ${lower(kind)} PDF`,
  noLink: "The server didn't send a download link.",
  pdfReady: (kind: ReportKindKey, envelope: ReportExportEnvelope) =>
    envelope.truncated
      ? `${REPORTS_COPY.kinds[kind]} PDF ready, but incomplete: ${
          envelope.truncation_note ??
          `capped at ${envelope.row_limit.toLocaleString("en-US")} rows`
        }. The link expires in one hour.`
      : `${REPORTS_COPY.kinds[kind]} PDF ready. The link expires in one hour.`,
  copied: (rows: number) =>
    `Copied ${rows.toLocaleString("en-US")} ${rows === 1 ? "row" : "rows"}. Paste into a Google Sheet.`,
  copyFailed:
    "Couldn't copy the rows. Export a CSV and open it in Google Sheets instead.",
  exportFailed: "Couldn't export. Try again, or export a CSV instead.",
  shareFailed: "Couldn't share the report. Try again.",
  exportedIncomplete: (summary: string, copied: boolean) =>
    `${copied ? "Copied" : "Exported"} an incomplete report. ${summary} Don't treat it as a complete record of the chapter.`,
  /** A picker's line when its list didn't load or is empty. */
  listFailed: (noun: string) => `Couldn't load ${noun}.`,
  listEmpty: (noun: string) => `No ${noun} yet, so the report is chapter-wide.`,
  /** The Dates row while This semester's start is still being read. */
  waitingForSemester: "Reading when this semester started.",
  retry: "Retry",
} as const;

/** What the viewer has on the page. */
export function reportsAccess(
  permissions: readonly string[] | null | undefined,
  isModuleEnabled: ((key: string) => boolean) | undefined,
): {
  /** The report rows: `reports:export`, while Reports is on. */
  exports: boolean;
  analytics: { reads: boolean; manages: boolean };
} {
  const granted = permissions ?? [];
  return {
    exports:
      can("reports:export", granted) &&
      isModuleEnabled !== undefined &&
      isModuleEnabled("reports"),
    analytics: {
      reads: can("chapter-config:view", granted),
      manages: can("chapter-config:manage", granted),
    },
  };
}

/** The report a `?item=` names, or `undefined`. */
export function reportKindFrom(
  item: string | null | undefined,
): ReportKindKey | undefined {
  return REPORT_KINDS.find((kind) => kind === item);
}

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

/** The preview's columns: every key of its first rows, in first-seen order. */
export function reportPreviewColumns(preview: readonly ReportRow[]): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const row of preview.slice(0, REPORT_PREVIEW_ROWS)) {
    for (const key of Object.keys(flattenReportRow(row))) {
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  }
  return keys;
}

/**
 * One sentence naming what the API said was cut. The server's note wins
 * over the row cap: a roster truncated by its transaction read is the right
 * length with wrong balances, so a row limit it never reached reads as a
 * false alarm.
 */
export function reportTruncationSummary(truncation: ReportTruncation): string {
  if (truncation.note) {
    return `${truncation.note[0]?.toUpperCase()}${truncation.note.slice(1)}.`;
  }
  return truncation.rowLimit
    ? `Capped at ${truncation.rowLimit.toLocaleString("en-US")} rows.`
    : "The server reported this report as incomplete.";
}

export type ReportPickerOption = { value: string; label: string };

/** The Event picker: name and start, so two same-named events stay apart. */
export function reportEventOptions(data: unknown): ReportPickerOption[] {
  const list = Array.isArray(data) ? (data as unknown[]) : [];
  return list.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const event = entry as Record<string, unknown>;
    const id = typeof event.id === "string" ? event.id : "";
    if (!id) return [];
    const name =
      typeof event.name === "string" && event.name
        ? event.name
        : "Untitled event";
    const when = formatEventWhenOr(
      event,
      (start) => formatDayTime(start),
      (record) => formatEventDayTime(record),
    );
    return [{ value: id, label: [name, when].filter(Boolean).join(" · ") }];
  });
}

/** The Member picker: the shared name, with the email beside it. */
export function reportMemberOptions(
  members: readonly MemberProfile[],
): ReportPickerOption[] {
  return members.flatMap((member) => {
    const id = member.user_id;
    if (!id) return [];
    const name = memberLabel(member.display_name, id);
    return [
      { value: id, label: member.email ? `${name} (${member.email})` : name },
    ];
  });
}

/**
 * Rows as tab-separated text for the clipboard, the shape Google Sheets
 * splits into cells on paste. A copy of `rowsToTsv` in
 * `apps/web/lib/utils.ts`, which the new tree can't import across the
 * fence; that one can point here.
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
 * column typed only when every non-empty cell in it is that type. A copy of
 * `rowsToXlsxData` in `apps/web/lib/utils.ts`, as `reportRowsToTsv` is.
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

/** The Dates row's one menu: this semester, all time, or two dates. */
export type ReportDates = "semester" | "all" | "custom";

export type ReportPointsWindow = "all" | "semester" | "month";

type ReportResult = {
  key: string;
  preview: ReportRow[] | null;
  truncation: ReportTruncation | null;
  error: string | null;
};

/**
 * One report's filters, its run and its preview, for web's report view and
 * the phone's report screen. Today's rules, kept (#6031):
 *
 * - One event's attendance is that event, so once one is picked the Dates
 *   row goes and no dates are sent.
 * - This semester starts after the chapter's last rollover; a viewer the
 *   archives refuse gets All time, and a run waits for the start rather
 *   than run as all time under a row that says This semester.
 * - Custom with neither date waits for one.
 * - A preview belongs to the request it came from: change a filter, or the
 *   range under This semester, and it is cleared; a run started under old
 *   filters never writes its rows under new ones.
 */
export function useReportRun({
  kind,
  enabled = true,
  tell,
}: {
  kind: ReportKindKey;
  enabled?: boolean;
  tell: (line: string) => void;
}) {
  const attendance = useAttendanceReport();
  const points = usePointsReport();
  const roster = useRosterReport();
  const service = useServiceReport();
  const events = useEvents({ enabled: enabled && kind === "attendance" });
  const members = useMembers({
    enabled: enabled && (kind === "points" || kind === "service"),
  });
  const eventOptions = useMemo(
    () => reportEventOptions(events.data),
    [events.data],
  );
  const memberOptions = useMemo(
    () => reportMemberOptions(members.data ?? []),
    [members.data],
  );

  const [dates, setDatesValue] = useState<ReportDates>("semester");
  const [startDate, setStartValue] = useState("");
  const [endDate, setEndValue] = useState("");
  const [memberId, setMemberValue] = useState("");
  const [eventId, setEventValue] = useState("");
  const [pointsWindow, setWindowValue] = useState<ReportPointsWindow>("all");
  const [result, setResult] = useState<ReportResult | null>(null);
  const [pdfPending, setPdfPending] = useState(false);
  const runToken = useRef(0);

  const semester = useServiceSemesterStart();
  const semesterUnavailable = semester.start === undefined && semester.isError;
  const semesterPending = semester.start === undefined && !semester.isError;
  const shownDates: ReportDates =
    dates === "semester" && semesterUnavailable ? "all" : dates;
  const range: { start_date?: string; end_date?: string } =
    shownDates === "custom"
      ? { start_date: startDate || undefined, end_date: endDate || undefined }
      : shownDates === "semester" && semester.start
        ? { start_date: semester.start }
        : {};
  const usesDates =
    kind === "service" || (kind === "attendance" && eventId === "");
  const waitingForDates =
    usesDates && shownDates === "semester" && semesterPending;
  const customNeedsDate =
    usesDates && shownDates === "custom" && !startDate && !endDate;
  const datesUnmet = waitingForDates
    ? REPORTS_PAGE_WORDS.waitingForSemester
    : customNeedsDate
      ? REPORTS_COPY.customNeedsDate
      : null;

  const requestKey = JSON.stringify([
    kind,
    kind === "attendance" ? eventId : "",
    kind === "points" || kind === "service" ? memberId : "",
    kind === "points" ? pointsWindow : "",
    usesDates ? range : null,
  ]);
  const current = result !== null && result.key === requestKey ? result : null;
  const preview = current?.preview ?? null;
  const truncation = current?.truncation ?? null;

  const active =
    kind === "attendance"
      ? attendance
      : kind === "points"
        ? points
        : kind === "roster"
          ? roster
          : service;
  const generating = active.isPending && !pdfPending;
  const busy = pdfPending || active.isPending;

  const clearing =
    <T>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      runToken.current += 1;
      setResult(null);
    };

  async function invoke(
    format: ReportFormat,
  ): Promise<ReportResponse<unknown>> {
    if (kind === "attendance") {
      return attendance.mutateAsync({
        format,
        body: { event_id: eventId || undefined, ...(usesDates ? range : {}) },
      });
    }
    if (kind === "points") {
      return points.mutateAsync({
        format,
        body: { user_id: memberId || undefined, window: pointsWindow },
      });
    }
    if (kind === "roster") return roster.mutateAsync({ format });
    return service.mutateAsync({
      format,
      body: { user_id: memberId || undefined, ...range },
    });
  }

  async function run(): Promise<void> {
    runToken.current += 1;
    const token = runToken.current;
    const key = requestKey;
    setResult((last) =>
      last && last.key === key
        ? { ...last, truncation: null, error: null }
        : null,
    );
    try {
      const { payload, truncation: cut } = await invoke("json");
      if (token !== runToken.current) return;
      const rows = reportRowsOf(payload);
      setResult({ key, preview: rows, truncation: cut, error: null });
      // A cut report must not read as a finished one just before Export.
      if (rows.length > 0 && cut.truncated) {
        tell(
          `${REPORTS_PAGE_WORDS.incomplete}. ${reportTruncationSummary(cut)}`,
        );
      }
    } catch (error) {
      if (token !== runToken.current) return;
      const line = errorCopy(error, describeLoadFailure(error));
      // Both: the toast says it now, the preview keeps saying it after.
      setResult({ key, preview: null, truncation: null, error: line });
      tell(`${REPORTS_PAGE_WORDS.failed(kind)}. ${line}`);
    }
  }

  /**
   * The PDF goes back to the API: the server renders the whole result, not
   * the preview's rows, and hands back a signed link that expires in an
   * hour. `null` when it failed, which it has said.
   */
  async function pdf(): Promise<ReportExportEnvelope | null> {
    setPdfPending(true);
    try {
      const { payload } = await invoke("pdf");
      if (!isReportExportEnvelope(payload)) {
        throw new Error(REPORTS_PAGE_WORDS.noLink);
      }
      return payload;
    } catch (error) {
      tell(
        `${REPORTS_PAGE_WORDS.pdfFailed(kind)}. ${errorCopy(
          error,
          error instanceof Error ? error.message : describeLoadFailure(error),
        )}`,
      );
      return null;
    } finally {
      setPdfPending(false);
    }
  }

  return {
    kind,
    filters: {
      eventId,
      setEventId: clearing(setEventValue),
      memberId,
      setMemberId: clearing(setMemberValue),
      pointsWindow,
      setPointsWindow: clearing(setWindowValue),
      dates: shownDates,
      setDates: clearing(setDatesValue),
      startDate,
      setStartDate: clearing(setStartValue),
      endDate,
      setEndDate: clearing(setEndValue),
    },
    events: {
      options: eventOptions,
      isPending: events.isPending && events.fetchStatus !== "idle",
      isError: events.isError,
      retry: () => void events.refetch(),
    },
    members: {
      options: memberOptions,
      isPending: members.isPending && members.fetchStatus !== "idle",
      isError: members.isError,
      retry: () => void members.refetch(),
    },
    usesDates,
    semesterUnavailable,
    customNeedsDate,
    /** Why Generate and PDF wait on the Dates row, or `null`. */
    datesUnmet,
    preview,
    total: preview === null ? null : preview.length,
    columns: preview ? reportPreviewColumns(preview) : [],
    truncation,
    /** Under the preview's heading while what it holds was cut, or `null`. */
    cutLine: truncation?.truncated
      ? REPORTS_PAGE_WORDS.incompleteLine(reportTruncationSummary(truncation))
      : null,
    previewError: current?.error ?? null,
    generating,
    pdfPending,
    busy,
    run,
    pdf,
    /** The preview's rows for an export, flattened, or none. */
    exportRows: (): Record<string, string>[] =>
      preview ? preview.map((row) => flattenReportRow(row)) : [],
    /**
     * After an export: the notice an incomplete one owes, or `null`. The
     * export carries the preview's cut, and this is the last word before the
     * rows leave the app.
     */
    exportedNotice: (copied: boolean): string | null =>
      truncation?.truncated
        ? REPORTS_PAGE_WORDS.exportedIncomplete(
            reportTruncationSummary(truncation),
            copied,
          )
        : null,
  };
}

export type ReportRun = ReturnType<typeof useReportRun>;

/**
 * Chapter analytics, which moved here from Privacy: on is
 * `!analytics_opt_out`, saved the moment it flips through the audited config
 * PATCH. Anyone with `chapter-config:view` reads it; only
 * `chapter-config:manage` changes it.
 */
export function useChapterAnalyticsSetting({
  enabled = true,
  tell,
}: {
  enabled?: boolean;
  tell: (line: string) => void;
}) {
  const granted = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const reads = can("chapter-config:view", granted ?? []);
  const manages = can("chapter-config:manage", granted ?? []);
  const config = useOrgConfig({ enabled: enabled && reads });
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("analytics_opt_out");
  return {
    reads,
    manages,
    status:
      config.data === undefined
        ? config.isError
          ? ("error" as const)
          : ("loading" as const)
        : ("ready" as const),
    on: config.data?.analytics_opt_out !== true,
    pending,
    error: config.error,
    retrying: config.isFetching,
    retry: () => void config.refetch(),
    footnote: privacySettingsFootnote(manages),
    set: async (on: boolean): Promise<boolean> => {
      if (!manages) return false;
      try {
        await patch.mutateAsync({ analytics_opt_out: !on });
        return true;
      } catch (error) {
        tell(REPORTS_PAGE_WORDS.analyticsSaveFailed(errorCopy(error)));
        return false;
      }
    },
  };
}
