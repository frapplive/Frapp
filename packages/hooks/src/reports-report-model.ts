import { POINTS_PERIODS } from "@repo/validation";
import {
  REPORTS_PAGE_WORDS as WORDS,
  type ReportDates,
  type ReportPointsWindow,
  type ReportRun,
} from "./reports-settings";

/*
 * One report's filters and preview states (3F10, #7452), as both apps draw
 * them: web's `ReportView` (`apps/web/frapp/settings/reports-report.tsx`)
 * and the phone's `ReportScreen` (`apps/mobile/.../reports-report.tsx`).
 * The run's own rules are `useReportRun`'s; this is the part above each
 * app's drawing: which rows a kind shows, in what order, with what values.
 */

/** The picker's "everyone" value; the run sends nothing for it. */
const ALL = "__all__";

type ReportList = ReportRun["events"];

/** A picker's props, as both apps' `Picker`s take them. */
type ReportPicker = {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
};

/** A filter row, in the order the report shows them. */
export type ReportFilterRow = {
  key: "event" | "member" | "window" | "dates" | "from" | "to";
  title: string;
  /** The line under it: a list failed or is empty, or Custom wants a date. */
  meta: string | undefined;
  /** From and To sit under Dates, set in. */
  indented: boolean;
} & (
  | { kind: "pick"; picker: ReportPicker }
  /** A list that didn't load: Retry in place of its picker. */
  | { kind: "retry"; retry: () => void }
  | {
      kind: "date";
      field: {
        label: string;
        value: string | null;
        min: string | undefined;
        max: string | undefined;
        onChange: (value: string) => void;
      };
    }
);

/** A named list's row: All first, then the names; never a typed id. */
function listRow(
  key: "event" | "member",
  label: string,
  allLabel: string,
  noun: string,
  value: string,
  onChange: (value: string) => void,
  list: ReportList,
): ReportFilterRow {
  const meta = list.isError
    ? WORDS.listFailed(noun)
    : !list.isPending && list.options.length === 0
      ? WORDS.listEmpty(noun)
      : undefined;
  if (list.isError) {
    return {
      key,
      title: label,
      meta,
      indented: false,
      kind: "retry",
      retry: list.retry,
    };
  }
  return {
    key,
    title: label,
    meta,
    indented: false,
    kind: "pick",
    picker: {
      label,
      value: value === "" ? ALL : value,
      disabled: list.isPending,
      options: [{ value: ALL, label: allLabel }, ...list.options],
      onChange: (next) => onChange(next === ALL ? "" : next),
    },
  };
}

/** The filter rows a report's kind shows: none for a report with no filter. */
export function reportFilterRows(report: ReportRun): ReportFilterRow[] {
  const { kind, filters } = report;
  const rows: ReportFilterRow[] = [];
  if (kind === "attendance") {
    rows.push(
      listRow(
        "event",
        WORDS.event,
        WORDS.allEvents,
        "events",
        filters.eventId,
        filters.setEventId,
        report.events,
      ),
    );
  }
  if (kind === "points" || kind === "service") {
    rows.push(
      listRow(
        "member",
        WORDS.member,
        WORDS.allMembers,
        "members",
        filters.memberId,
        filters.setMemberId,
        report.members,
      ),
    );
  }
  if (kind === "points") {
    rows.push({
      key: "window",
      title: WORDS.timeWindow,
      meta: undefined,
      indented: false,
      kind: "pick",
      picker: {
        label: WORDS.timeWindow,
        value: filters.pointsWindow,
        options: POINTS_PERIODS,
        onChange: (next) => filters.setPointsWindow(next as ReportPointsWindow),
      },
    });
  }
  if (report.usesDates) {
    rows.push({
      key: "dates",
      title: WORDS.dates,
      meta: report.customNeedsDate ? WORDS.customNeedsDate : undefined,
      indented: false,
      kind: "pick",
      picker: {
        label: WORDS.dates,
        value: filters.dates,
        options: [
          ...(report.semesterUnavailable
            ? []
            : [{ value: "semester" as const, label: WORDS.thisSemester }]),
          { value: "all", label: WORDS.allTime },
          { value: "custom", label: WORDS.custom },
        ],
        onChange: (next) => filters.setDates(next as ReportDates),
      },
    });
    if (filters.dates === "custom") {
      rows.push(
        {
          key: "from",
          title: WORDS.from,
          meta: undefined,
          indented: true,
          kind: "date",
          field: {
            label: WORDS.from,
            value: filters.startDate || null,
            min: undefined,
            max: filters.endDate || undefined,
            onChange: filters.setStartDate,
          },
        },
        {
          key: "to",
          title: WORDS.to,
          meta: undefined,
          indented: true,
          kind: "date",
          field: {
            label: WORDS.to,
            value: filters.endDate || null,
            min: filters.startDate || undefined,
            max: undefined,
            onChange: filters.setEndDate,
          },
        },
      );
    }
  }
  return rows;
}

/** Why Generate waits (the plan's hold, then the Dates row), or `null`. */
export function reportGenerateUnmet(
  report: ReportRun,
  hold: string | null,
): string | null {
  return report.busy ? null : (hold ?? report.datesUnmet);
}

/**
 * The PDF waits on what Generate does: it is the whole report, rendered by
 * the server, so it doesn't need a preview.
 */
export function reportPdfDisabled(
  report: ReportRun,
  hold: string | null,
): boolean {
  return hold !== null || report.busy || report.datesUnmet !== null;
}

/** What the preview shows under its heading. */
export type ReportPreviewState =
  | { kind: "loading"; label: string }
  | { kind: "failed"; title: string; body: string; retry: boolean }
  | { kind: "empty"; line: string }
  | { kind: "rows"; rows: readonly Record<string, unknown>[] };

export function reportPreviewState(
  report: ReportRun,
  hold: string | null,
): ReportPreviewState {
  if (report.generating || report.pdfPending) {
    return {
      kind: "loading",
      label: report.pdfPending ? WORDS.preparingPdf : WORDS.generating,
    };
  }
  if (report.previewError) {
    return {
      kind: "failed",
      title: WORDS.failed(report.kind),
      body: report.previewError,
      retry: !hold,
    };
  }
  if (report.preview === null) return { kind: "empty", line: WORDS.idle };
  if (report.preview.length === 0) return { kind: "empty", line: WORDS.none };
  return { kind: "rows", rows: report.preview };
}
