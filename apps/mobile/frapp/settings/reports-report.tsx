import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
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
import { shareCsv } from "@/lib/chat/share-csv";
import { shareNamedFile } from "@/lib/more/document-file";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Header } from "../ui/header";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/** The picker's "everyone" value; the run sends nothing for it. */
const ALL = "__all__";

function tell(line: string) {
  toast({ line });
}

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
  const { hold } = usePaidWriteHold();
  return (
    <Screen
      header={
        <Header lead="back" backTo={WORDS.title} title={WORDS.kinds[kind]} />
      }
    >
      <View style={styles.stack}>
        <View>
          <Filters report={report} />
          <Text style={styles.footnote}>{WORDS.holds[kind]}</Text>
        </View>
        <View style={styles.action}>
          <Button
            variant="main"
            label={WORDS.generate}
            unmet={report.busy ? null : (hold ?? report.datesUnmet)}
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
          <Button size="base" label={WORDS.retry} onPress={list.retry} />
        ) : (
          <Picker<string>
            size="chip"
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

function Preview({ report, hold }: { report: ReportRun; hold: string | null }) {
  const { kind, preview, truncation } = report;
  const [exporting, setExporting] = useState(false);
  const sharing = useRef<string | null>(null);
  const hasRows = preview !== null && preview.length > 0;

  const csv = () => {
    const rows = report.exportRows();
    if (rows.length === 0) return;
    void shareCsv(rows, kind, WORDS.kinds[kind]).then((shared) => {
      if (!shared) return tell(WORDS.shareFailed);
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
          if (!shared && sharing.current === key) tell(WORDS.shareFailed);
          else if (envelope.truncated) tell(WORDS.pdfReady(kind, envelope));
        })
        .catch(() => tell(WORDS.shareFailed))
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
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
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
    body = <EmptyLine line={WORDS.idle} />;
  } else if (preview.length === 0) {
    body = <EmptyLine line={WORDS.none} />;
  } else {
    body = (
      <Group>
        {preview.slice(0, REPORT_PREVIEW_ROWS).map((row, index) => {
          const flat = flattenReportRow(row);
          const [first, ...rest] = report.columns;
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
          <Button
            size="base"
            label={WORDS.export}
            symbol="share"
            onPress={() => setExporting(true)}
          />
        }
      />
      {truncation?.truncated ? (
        <View style={styles.cut}>
          <Chip label={WORDS.incomplete} />
          {report.cutLine ? (
            <Text style={styles.footnote}>{report.cutLine}</Text>
          ) : null}
        </View>
      ) : null}
      {body}
      <MenuSheet
        open={exporting}
        entries={entries}
        onClose={() => setExporting(false)}
        title={WORDS.export}
        label={WORDS.export}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  action: { alignItems: "flex-start" },
  cut: { gap: space[1], alignItems: "flex-start", marginBottom: space[2] },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
