"use client";

import {
  ChevronLeft,
  ClipboardCopy,
  FileSpreadsheet,
  FileText,
  FileDown,
} from "lucide-react";
import {
  REPORT_PREVIEW_ROWS,
  REPORTS_PAGE_WORDS as WORDS,
  flattenReportRow,
  useReportRun,
  type ReportDates,
  type ReportPointsWindow,
  type ReportRun,
} from "@repo/hooks/reports-settings";
import {
  POINTS_PERIODS,
  reportPreviewHeading,
  type ReportKindKey,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Menu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import {
  downloadLink,
  exportReportRows,
  type ReportExportFormat,
} from "./reports-export";

/** The picker's "everyone" value; the run sends nothing for it. */
const ALL = "__all__";

function tell(line: string) {
  toast({ line });
}

/**
 * One report inside the window (3F10, #7452): its filters as rows, Generate,
 * then the preview with Export in its heading, acting on what was
 * generated. The rules are `useReportRun`'s (`@repo/hooks/reports-settings`),
 * which the phone's report screen draws too. Generate and the PDF are paid
 * operations and wait on the chapter's subscription and the connection
 * (`usePaidWriteHold`); CSV, Excel and the clipboard copy serialize the
 * preview in memory, so they never do.
 */
export function ReportView({
  kind,
  onBack,
}: {
  kind: ReportKindKey;
  onBack: () => void;
}) {
  const report = useReportRun({ kind, tell });
  const { hold } = usePaidWriteHold();
  return (
    <section className="fr:flex fr:flex-col fr:gap-4">
      <div>
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {WORDS.title}
        </LinkButton>
      </div>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.kinds[kind]} />
        <Filters report={report} />
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {WORDS.holds[kind]}
        </p>
      </div>
      <div>
        <Button
          variant="main"
          unmet={report.busy ? null : (hold ?? report.datesUnmet)}
          pending={report.generating}
          onClick={() => void report.run()}
        >
          {WORDS.generate}
        </Button>
      </div>
      <Preview report={report} hold={hold} />
    </section>
  );
}

function Filters({ report }: { report: ReportRun }) {
  const { kind, filters } = report;
  const rows = [];
  if (kind === "attendance") {
    rows.push(
      <ListRow
        key="event"
        label={WORDS.event}
        allLabel={WORDS.allEvents}
        noun="events"
        value={filters.eventId}
        onChange={filters.setEventId}
        list={report.events}
      />,
    );
  }
  if (kind === "points" || kind === "service") {
    rows.push(
      <ListRow
        key="member"
        label={WORDS.member}
        allLabel={WORDS.allMembers}
        noun="members"
        value={filters.memberId}
        onChange={filters.setMemberId}
        list={report.members}
      />,
    );
  }
  if (kind === "points") {
    rows.push(
      <Row
        key="window"
        size="compact"
        title={WORDS.timeWindow}
        trailing={
          <Picker<ReportPointsWindow>
            size="chip"
            align="end"
            label={WORDS.timeWindow}
            value={filters.pointsWindow}
            options={POINTS_PERIODS}
            onChange={filters.setPointsWindow}
          />
        }
      />,
    );
  }
  if (report.usesDates) {
    rows.push(
      <Row
        key="dates"
        size="compact"
        title={WORDS.dates}
        meta={report.customNeedsDate ? WORDS.customNeedsDate : undefined}
        trailing={
          <Picker<ReportDates>
            size="chip"
            align="end"
            label={WORDS.dates}
            value={filters.dates}
            options={[
              ...(report.semesterUnavailable
                ? []
                : [{ value: "semester" as const, label: WORDS.thisSemester }]),
              { value: "all", label: WORDS.allTime },
              { value: "custom", label: WORDS.custom },
            ]}
            onChange={filters.setDates}
          />
        }
      />,
    );
    if (filters.dates === "custom") {
      rows.push(
        <Row
          key="from"
          size="compact"
          title={WORDS.from}
          className="fr:pl-10"
          trailing={
            <DateField
              size="chip"
              label={WORDS.from}
              value={filters.startDate || null}
              max={filters.endDate || undefined}
              onChange={filters.setStartDate}
            />
          }
        />,
        <Row
          key="to"
          size="compact"
          title={WORDS.to}
          className="fr:pl-10"
          trailing={
            <DateField
              size="chip"
              label={WORDS.to}
              value={filters.endDate || null}
              min={filters.startDate || undefined}
              onChange={filters.setEndDate}
            />
          }
        />,
      );
    }
  }
  if (rows.length === 0) return null;
  return <Group>{rows}</Group>;
}

/** A named list's picker: All first, then the names; never a typed id. */
function ListRow({
  label,
  allLabel,
  noun,
  value,
  onChange,
  list,
}: {
  label: string;
  allLabel: string;
  noun: string;
  value: string;
  onChange: (value: string) => void;
  list: ReportRun["events"];
}) {
  const meta = list.isError
    ? WORDS.listFailed(noun)
    : !list.isPending && list.options.length === 0
      ? WORDS.listEmpty(noun)
      : undefined;
  return (
    <Row
      size="compact"
      title={label}
      meta={meta}
      trailing={
        list.isError ? (
          <Button size="small" onClick={list.retry}>
            {WORDS.retry}
          </Button>
        ) : (
          <Picker<string>
            size="chip"
            align="end"
            label={label}
            value={value === "" ? ALL : value}
            disabled={list.isPending}
            options={[{ value: ALL, label: allLabel }, ...list.options]}
            onChange={(next) => onChange(next === ALL ? "" : next)}
          />
        )
      }
    />
  );
}

/** The preview: its heading with Export, the cut it carries, its rows. */
function Preview({ report, hold }: { report: ReportRun; hold: string | null }) {
  const { kind, preview, truncation } = report;
  const exportTo = (format: ReportExportFormat) => {
    const rows = report.exportRows();
    if (rows.length === 0) return;
    exportReportRows(rows, kind, format)
      .then(() => {
        const notice = report.exportedNotice(format === "sheets");
        if (notice) tell(notice);
        else if (format === "sheets") tell(WORDS.copied(rows.length));
      })
      .catch(() =>
        tell(format === "sheets" ? WORDS.copyFailed : WORDS.exportFailed),
      );
  };
  const pdf = () => {
    void report.pdf().then((envelope) => {
      if (!envelope) return;
      downloadLink(envelope.url, envelope.filename);
      tell(WORDS.pdfReady(kind, envelope));
    });
  };
  const hasRows = preview !== null && preview.length > 0;
  const entries: MenuEntry[] = [
    {
      label: WORDS.csv,
      icon: <FileText />,
      onSelect: () => exportTo("csv"),
      disabled: !hasRows,
    },
    {
      label: WORDS.xlsx,
      icon: <FileSpreadsheet />,
      onSelect: () => exportTo("xlsx"),
      disabled: !hasRows,
    },
    {
      label: WORDS.sheets,
      icon: <ClipboardCopy />,
      onSelect: () => exportTo("sheets"),
      disabled: !hasRows,
    },
    "separator",
    {
      // The whole report, rendered by the server: it doesn't need a preview.
      label: WORDS.pdf,
      icon: <FileDown />,
      onSelect: pdf,
      disabled: hold !== null || report.busy || report.datesUnmet !== null,
    },
  ];

  let body;
  if (report.generating || report.pdfPending) {
    body = (
      <Skeleton
        label={report.pdfPending ? WORDS.preparingPdf : WORDS.generating}
      >
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  } else if (report.previewError) {
    body = (
      <ErrorCard
        title={WORDS.failed(kind)}
        body={report.previewError}
        onRetry={hold ? undefined : () => void report.run()}
      />
    );
  } else if (preview === null) {
    body = <EmptyLine>{WORDS.idle}</EmptyLine>;
  } else if (preview.length === 0) {
    body = <EmptyLine>{WORDS.none}</EmptyLine>;
  } else {
    body = <PreviewTable rows={preview} columns={report.columns} />;
  }

  return (
    <section
      aria-label={reportPreviewHeading(report.total)}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={reportPreviewHeading(report.total)}
        count={
          truncation?.truncated ? <Chip>{WORDS.incomplete}</Chip> : undefined
        }
        action={
          <Menu
            label={WORDS.export}
            entries={entries}
            trigger={<Button size="small">{WORDS.export}</Button>}
          />
        }
      />
      {report.cutLine ? (
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {report.cutLine}
        </p>
      ) : null}
      {body}
    </section>
  );
}

function PreviewTable({
  rows,
  columns,
}: {
  rows: readonly Record<string, unknown>[];
  columns: readonly string[];
}) {
  return (
    <div className="fr:overflow-x-auto fr:rounded-group fr:border fr:border-line">
      <table className="fr:w-full fr:border-collapse fr:text-label">
        <thead>
          <tr>
            {columns.map((key) => (
              <th
                key={key}
                scope="col"
                className="fr:px-3 fr:py-2 fr:text-left fr:font-medium fr:whitespace-nowrap fr:text-text-muted"
              >
                {key}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, REPORT_PREVIEW_ROWS).map((row, index) => {
            const flat = flattenReportRow(row);
            return (
              <tr key={index} className="fr:border-t fr:border-line">
                {columns.map((key) => (
                  <td
                    key={key}
                    className="fr:px-3 fr:py-2 fr:whitespace-nowrap"
                  >
                    {flat[key] ?? ""}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
