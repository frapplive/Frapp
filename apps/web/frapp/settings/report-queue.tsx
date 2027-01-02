"use client";

import { useState } from "react";
import {
  chatReportCopy,
  namesAuditLogEntry,
  reportAge,
} from "@repo/hooks/chat-report-copy";
import {
  chatToolAccess,
  reportItemActions,
  reportItemFacts,
  reportQueueRows,
  useReportQueue,
  type ReportItemProps,
  type ReportListProps,
} from "@repo/hooks/chapter-chat-model";
import { reportedMessageTimeline } from "@repo/chat-core/reported-message-reads";
import {
  CHAPTER_CHAT_WORDS,
  useChatReportAttachments,
  useChatReports,
  useMemberDisplayNames,
  useNow,
  usePermissionList,
  type ChatReport,
  type ChatReportStatus,
} from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import {
  ReportAttachments,
  ReportedFileLine,
  ReportedWords,
} from "../chat/report-parts";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Group } from "@repo/ui/web/group";
import { Choice } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";

/**
 * The chapter's report queue (#2257, #2311; `spec/behavior/chat/README.md`
 * § Report and block): the evidence each report kept, never the
 * conversation and never who reported it; Remove takes the report, asks
 * first, and is offered only on an open report whose message is still there.
 * Opened for one channel, it holds that channel's alone.
 */
export function ReportQueue({ channelId }: { channelId?: string }) {
  const { status, setStatus, tab, statusOptions, actions } = useReportQueue({
    timeline: reportedMessageTimeline,
    tell: tellAs("report-queue: line"),
  });
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {chatReportCopy.description}
      </p>
      <Choice<ChatReportStatus>
        label={CHAPTER_CHAT_WORDS.reportStatus}
        value={status}
        onChange={setStatus}
        options={statusOptions}
      />
      <ReportList
        key={status}
        tab={tab}
        actions={actions}
        channelId={channelId}
      />
    </div>
  );
}

function ReportList({
  tab,
  actions,
  channelId,
}: ReportListProps & { channelId?: string }) {
  const { reviews } = chatToolAccess(usePermissionList());
  const query = useChatReports(tab.status, channelId, reviews);
  const { isOffline } = useNetwork();
  const { nameFor } = useMemberDisplayNames();
  const now = useNow();
  const { busy, auditLogId } = actions;
  const [asking, setAsking] = useState<{
    report: ChatReport;
    author: string;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const removeIt = () => {
    if (!asking) return;
    setConfirming(false);
    void actions.remove(asking.report);
  };

  if (query.data === undefined) {
    if (query.isError) {
      return (
        <ErrorCard
          title={chatReportCopy.errorTitle}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      );
    }
    if (isOffline || query.isPaused) {
      return <EmptyLine line={chatReportCopy.offlineDescription} />;
    }
    return (
      <Skeleton label={chatReportCopy.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  }
  const reports = query.data ?? [];
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {query.isError ? (
        <p className="fr:m-0 fr:text-meta fr:text-warn">
          {chatReportCopy.stale}
        </p>
      ) : null}
      {tab.status === "open" && reports.length > 0 ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {chatReportCopy.openHint}
        </p>
      ) : null}
      {reports.length === 0 ? (
        <Group>
          <EmptyPlace place={tab.status === "open" ? "reports" : "records"} />
        </Group>
      ) : (
        <ul
          aria-label={`${tab.label} reports`}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0"
        >
          {reportQueueRows(reports, nameFor).map(
            ({ report, author, resolvedBy }) => (
              <ReportItem
                key={report.id}
                report={report}
                author={author}
                resolvedVerb={tab.resolvedVerb}
                now={now}
                resolvedBy={resolvedBy}
                busy={busy[report.id] ?? null}
                offline={isOffline}
                auditLogEntry={namesAuditLogEntry(report, auditLogId)}
                onResolve={(next) => void actions.resolve(report, next)}
                onRemove={() => {
                  setAsking({ report, author });
                  setConfirming(true);
                }}
              />
            ),
          )}
        </ul>
      )}
      <Dialog
        track="report-queue: remove confirm title"
        open={confirming}
        onOpenChange={setConfirming}
        title={chatReportCopy.removeConfirm.title(asking?.author ?? "")}
        line={chatReportCopy.removeConfirm.description(
          asking?.report.reported_content,
        )}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={() => setConfirming(false)}
            />
            <Button
              label={chatReportCopy.removeConfirm.confirmLabel}
              track="report-queue: confirm label"
              variant="danger"
              onClick={removeIt}
            />
          </>
        }
      />
    </div>
  );
}

function ReportItem({
  report,
  author,
  resolvedVerb,
  resolvedBy,
  now,
  busy,
  offline,
  auditLogEntry,
  onResolve,
  onRemove,
}: ReportItemProps) {
  const { open, gone, content, note, subject, reason } = reportItemFacts(
    report,
    author,
  );
  const held = busy !== null || offline;
  return (
    <li
      aria-busy={busy !== null || undefined}
      className="fr:flex fr:flex-col fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3"
    >
      <div className="fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-2">
        <span className="fr:font-semibold fr:text-text">{author}</span>
        <span className="fr:text-label fr:text-text-muted">{reason}</span>
        <time
          dateTime={report.created_at}
          className="fr:ml-auto fr:text-meta fr:text-text-faint"
        >
          {CHAPTER_CHAT_WORDS.reported(reportAge(report.created_at, now))}
        </time>
      </div>
      <blockquote className="fr:m-0 fr:whitespace-pre-wrap fr:break-words fr:border-l-2 fr:border-line-strong fr:pl-3 fr:text-body fr:text-text">
        <ReportedWords words={content} />
      </blockquote>
      {report.reported_attachments.length > 0 ? (
        <ItemAttachments
          report={report}
          open={open}
          subject={subject}
          reason={reason}
        />
      ) : null}
      {note ? (
        <p className="fr:m-0 fr:break-words fr:text-meta fr:text-text-muted">
          <span className="fr:font-semibold fr:text-text">
            {chatReportCopy.detailsLabel}:
          </span>{" "}
          {note}
        </p>
      ) : null}
      {!open && report.resolved_at ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {resolvedVerb}
          {resolvedBy ? ` by ${resolvedBy}` : ""}{" "}
          {reportAge(report.resolved_at, now)}
        </p>
      ) : null}
      {open ? (
        <>
          {gone || auditLogEntry ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {gone ? chatReportCopy.messageGone : chatReportCopy.auditLogEntry}
            </p>
          ) : null}
          <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
            {reportItemActions({ gone, auditLogEntry, subject, reason }).map(
              ({ action, label, accessibilityLabel }) => (
                <Button
                  label={label}
                  track="report-queue: label"
                  key={action}
                  size="small"
                  variant={action === "remove" ? "danger" : undefined}
                  pending={busy === action}
                  disabled={held}
                  says={accessibilityLabel}
                  onClick={() =>
                    action === "remove" ? onRemove() : onResolve(action)
                  }
                />
              ),
            )}
          </div>
        </>
      ) : null}
    </li>
  );
}

/**
 * A report's attachments (#2481). A resolved report's files are released, so
 * it lists the names and says so.
 */
function ItemAttachments({
  report,
  open,
  subject,
  reason,
}: {
  report: ChatReport;
  open: boolean;
  subject: string;
  reason: string;
}) {
  const [shown, setShown] = useState(false);
  const query = useChatReportAttachments(report.id, open && shown);
  const files = report.reported_attachments;
  const words = chatReportCopy.attachments;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        <span className="fr:font-semibold fr:text-text">
          {words.label(files.length)}
        </span>{" "}
        {open ? words.kept : words.released}
      </p>
      <ReportAttachments
        count={files.length}
        before={
          <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
            {files.map((file, index) => (
              // The snapshot has no ids, and two files can share a name.
              <li key={index} className="fr:min-w-0 fr:text-text-muted">
                <ReportedFileLine
                  name={file.filename || words.unnamed}
                  bytes={file.byte_size}
                />
              </li>
            ))}
          </ul>
        }
        open={open}
        shown={shown}
        onShow={() => setShown(true)}
        files={query}
        subject={subject}
        reason={reason}
      />
    </div>
  );
}
