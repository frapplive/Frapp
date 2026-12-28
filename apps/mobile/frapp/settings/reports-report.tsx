import { useRef } from "react";
import { StyleSheet, View } from "react-native";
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
import { useConnection } from "@/lib/connection/use-connection";
import { shareCsv } from "@/lib/chat/share-csv";
import { shareNamedFile } from "@/lib/more/document-file";
import { space, size } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Chip } from "@repo/ui/phone/chip";
import { DateField } from "@repo/ui/phone/date-field";
import { Header } from "../ui/header";
import { Menu, type MenuEntry, useMenu } from "@repo/ui/phone/menu";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("reports-report: line");

/**
 * One report as its own screen on the phone (3F10, #7452;
 * `settingsPageRoute({ id: "reports" }, { item: kind })`): the same filters,
 * Generate and preview as web's `ReportView`, from the one model
 * (`useReportRun`). The phone has no table, so the preview's rows are list
 * rows: the first column as the title, the next ones as its line. Export
 * goes through the share sheet: a CSV of the preview (`shareCsv`, the
 * phone's form and sign-up exports' writer), or the server's PDF
 * (`shareNamedFile`, which a meeting's minutes and a chat report's files
 * use).
 */
export function ReportScreen({ kind }: { kind: ReportKindKey }) {
  const report = useReportRun({ kind, tell });
  // A report changes nothing, so a chat only chapter still runs one (#8877).
  const hold = useConnection().isOffline ? CHAT_CARD_WORDS.offline : null;
  return (
    <Screen
      bar={{ backTo: WORDS.title }}

      header={<Header title={WORDS.kinds[kind]} />}
    >
      <View style={styles.stack}>
        <View>
          <Filters report={report} />
          <GroupNote>{WORDS.holds[kind]}</GroupNote>
        </View>
        <View style={styles.action}>
          <Button
            variant="main"
            label={WORDS.generate}
            unmet={reportGenerateUnmet(report, hold)}
            pending={report.generating}
            onPress={() => void report.run()}
          />
        </View>
        <Preview report={report} hold={hold} />
      </View>
    </Screen>
  );
}

function Filters({ report }: { report: ReportRun }) {
  const rows = reportFilterRows(report).map((row) => (
    <Row
      key={row.key}
      size="compact"
      title={row.title}
      meta={row.meta}
      trailing={
        row.kind === "retry" ? (
          <Button size="small" label={WORDS.retry} onPress={row.retry} />
        ) : row.kind === "date" ? (
          <DateField size="small" {...row.field} />
        ) : (
          <Picker<string> size="small" {...row.picker} />
        )
      }
    />
  ));
  if (rows.length === 0) return null;
  return <Group>{rows}</Group>;
}

function Preview({ report, hold }: { report: ReportRun; hold: string | null }) {
  const { kind, preview, truncation } = report;
  const exporting = useMenu();
  const exportButton = useRef<View>(null);
  const sharing = useRef<string | null>(null);
  const hasRows = preview !== null && preview.length > 0;

  const csv = () => {
    const rows = report.exportRows();
    if (rows.length === 0) return;
    void shareCsv(rows, kind, WORDS.kinds[kind]).then((shared) => {
      if (!shared) return tell(WORDS.shareFailed, "failed");
      const notice = report.exportedNotice(false);
      if (notice) tell(notice);
    });
  };
  const pdf = () => {
    void report.pdf().then((envelope) => {
      if (!envelope) return;
      const key = envelope.storage_path;
      sharing.current = key;
      void shareNamedFile(
        {
          key,
          url: envelope.url,
          fileName: envelope.filename,
          contentType: "application/pdf",
        },
        () => sharing.current === key,
      )
        .then((shared) => {
          if (!shared && sharing.current === key)
            tell(WORDS.shareFailed, "failed");
          else if (envelope.truncated) tell(WORDS.pdfReady(kind, envelope));
        })
        .catch(() => tell(WORDS.shareFailed, "failed"))
        .finally(() => {
          if (sharing.current === key) sharing.current = null;
        });
    });
  };
  const entries: MenuEntry[] = [
    {
      label: WORDS.shareCsv,
      icon: "sheet",
      onSelect: csv,
      disabled: !hasRows,
    },
    {
      // The whole report, rendered by the server: it doesn't need a preview.
      label: WORDS.sharePdf,
      icon: "document",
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
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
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
    const [first, ...rest] = report.columns;
    body = (
      <Group>
        {state.rows.slice(0, REPORT_PREVIEW_ROWS).map((row, index) => {
          const flat = flattenReportRow(row);
          return (
            <Row
              key={index}
              size="large"
              title={(first ? flat[first] : "") || "-"}
              meta={rest
                .slice(0, 3)
                .map((column) => flat[column])
                .filter(Boolean)
                .join(" · ")}
            />
          );
        })}
      </Group>
    );
  }

  return (
    <View>
      <SectionHeader
        title={reportPreviewHeading(report.total)}
        action={
          <View ref={exportButton} collapsable={false}>
            <Button
              size="small"
              label={WORDS.export}
              symbol="share"
              onPress={(event) => exporting.openAt(event, exportButton.current)}
            />
          </View>
        }
      />
      {truncation?.truncated ? (
        <View style={styles.cut}>
          <View style={styles.edge}>
            <Chip label={WORDS.incomplete} />
          </View>
          {report.cutLine ? <GroupNote>{report.cutLine}</GroupNote> : null}
        </View>
      ) : null}
      {body}
      <Menu
        at={exporting.at}
        entries={entries}
        onClose={exporting.close}
        label={WORDS.export}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  // On the edge the groups and notes start on (2026-12-19).
  action: { alignItems: "flex-start", paddingHorizontal: size.screenInset },
  cut: { gap: space[1], alignItems: "flex-start", marginBottom: space[2] },
  edge: { paddingHorizontal: size.screenInset },
});
