"use client";

import { useMemo, useRef, useState } from "react";
import {
  formatDayTime,
  formatEventDayTime,
  formatEventWhenOr,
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
import {
  flattenReportRow,
  reportRowsOf,
  reportTruncationSummary,
} from "./report-rows";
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

// A report's rows and their files, shared with today's page: `./report-rows`.
export {
  flattenReportRow,
  reportRowsOf,
  reportRowsToTsv,
  reportRowsToXlsx,
  reportTruncationSummary,
  type ReportXlsxCell,
} from "./report-rows";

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
    // Who can change it is the switch's lock, not a sentence (2026-12-14).
    footnote: privacySettingsFootnote(true),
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
