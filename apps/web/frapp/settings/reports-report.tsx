"use client";

import {
  REPORT_PREVIEW_ROWS,
  REPORTS_PAGE_WORDS as WORDS,
  flattenReportRow,
  useReportRun,
  type ReportRun,
} from "@repo/hooks/reports-settings";
import {
  reportFilterRows,
  reportGenerateUnmet,
  reportPdfDisabled,
  reportPreviewState,
} from "@repo/hooks/reports-report-model";
import {
  CHAT_CARD_WORDS,
  reportPreviewHeading,
  type ReportKindKey,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { DateField } from "../ui/date-field";
import { Menu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";
import {
  downloadLink,
  exportReportRows,
  type ReportExportFormat,
} from "./reports-export";

const tell = tellAs("reports-report: line");

/**
 * One report inside the window (3F10, #7452): its filters as rows, Generate,
 * then the preview with Export in its heading, acting on what was
 * generated. The rules are `useReportRun`'s (`@repo/hooks/reports-settings`),
 * which the phone's report screen draws too. Generate and the PDF wait on the
 * connection; CSV, Excel and the clipboard copy serialize the preview in
 * memory, so they never do. A report changes nothing, so a chat only chapter
 * still runs one (#8877).
 */
export function ReportView({
  kind,
  onBack,
}: {
  kind: ReportKindKey;
  onBack: () => void;
}) {
  const report = useReportRun({ kind, tell });
  const hold = useNetwork().isOffline ? CHAT_CARD_WORDS.offline : null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-4">
      <div>
        <LinkButton label={WORDS.title} symbol="back" onClick={onBack} />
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
          label={WORDS.generate}
          variant="main"
          unmet={reportGenerateUnmet(report, hold)}
          pending={report.generating}
          onClick={() => void report.run()}
        />
      </div>
      <Preview report={report} hold={hold} />
    </section>
  );
}

function Filters({ report }: { report: ReportRun }) {
  const rows = reportFilterRows(report).map((row) => (
    <Row
      key={row.key}
      size="compact"
      title={row.title}
      meta={row.meta}
      className={row.indented ? "fr:pl-10" : undefined}
      trailing={
        row.kind === "retry" ? (
          <Button label={WORDS.retry} size="small" onClick={row.retry} />
        ) : row.kind === "date" ? (
          <DateField size="chip" {...row.field} />
        ) : (
          <Picker<string> size="chip" align="end" {...row.picker} />
        )
      }
    />
  ));
  if (rows.length === 0) return null;
  return <Group>{rows}</Group>;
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
        tell(
          format === "sheets" ? WORDS.copyFailed : WORDS.exportFailed,
          "failed",
        ),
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
      icon: <Symbol name="document" />,
      onSelect: () => exportTo("csv"),
      disabled: !hasRows,
    },
    {
      label: WORDS.xlsx,
      icon: <Symbol name="sheet" />,
      onSelect: () => exportTo("xlsx"),
      disabled: !hasRows,
    },
    {
      label: WORDS.sheets,
      icon: <Symbol name="copyForSheets" />,
      onSelect: () => exportTo("sheets"),
      disabled: !hasRows,
    },
    "separator",
    {
      // The whole report, rendered by the server: it doesn't need a preview.
      label: WORDS.pdf,
      icon: <Symbol name="exportPdf" />,
      onSelect: pdf,
      disabled: reportPdfDisabled(report, hold),
    },
  ];

  const state = reportPreviewState(report, hold);
  let body;
  if (state.kind === "loading") {
    body = (
      <Skeleton label={state.label}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  } else if (state.kind === "failed") {
    body = (
      <ErrorCard
        title={state.title}
        body={state.body}
        onRetry={state.retry ? () => void report.run() : undefined}
      />
    );
  } else if (state.kind === "empty") {
    body = <EmptyLine line={state.line} />;
  } else {
    body = <PreviewTable rows={state.rows} columns={report.columns} />;
  }

  return (
    <section
      aria-label={reportPreviewHeading(report.total)}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={reportPreviewHeading(report.total)}
        action={
          <Menu
            label={WORDS.export}
            entries={entries}
            trigger={<Button label={WORDS.export} size="small" />}
          />
        }
      />
      {truncation?.truncated ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pb-1">
          <Chip label={WORDS.incomplete} />
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {report.cutLine}
          </p>
        </div>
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
