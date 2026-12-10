"use client";

import { ChevronRight, Hash } from "lucide-react";
import { useState } from "react";
import {
  BIRTHDAY_POSTS_COPY,
  birthdayPostChoices,
  type BirthdayChannelRow,
} from "@repo/hooks/chapter-tab";
import {
  CHAT_REPORT_REASON_LABEL,
  CHAT_REPORT_TABS,
  chatReportActionLabel,
  chatReportCopy,
  namesAuditLogEntry,
  removalFailureMessage,
  reportAge,
  reportedMessageSubject,
  resolutionFailureMessage,
} from "@repo/hooks/chat-report-copy";
import { reportedMessageTimeline } from "@repo/chat-core/reported-message-reads";
import {
  CHAPTER_CHAT_WORDS,
  SETTINGS_INDEX,
  memberFallbackLabel,
  resolveAuthorLabel,
  settingWebPath,
  useChannels,
  useChatReports,
  useMemberDisplayNames,
  useMyPermissions,
  useNow,
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
  useRemoveReportedMessage,
  useResolveChatReport,
  type ChatReport,
  type ChatReportResolution,
  type ChatReportStatus,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import {
  ANNOUNCEMENTS_CHANNEL_COPY,
  CHAT_REPORT_QUEUE_PERMISSIONS,
  CONTROL_WORDS,
  can,
  isAnnouncementChannel,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Choice } from "../ui/segments";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type OpenFeatureView,
} from "./feature-page";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Chat (3F7, #7449; R12Chapter, R12Map): three tabs,
 * Chat, Announcements and Polls. Chat admin moves here: the Chat tab's Tools
 * are the chapter's channels and the report queue (Paul, 2026-11-11: reports
 * stay "on the DL", behind a row that counts them), then Discord import,
 * which opens today's wizard until 3H's one-sheet look (#6458). Birthday
 * posts sits under Tools. Announcements holds the announcements channel,
 * where who can post is set; Polls holds its switch and Who can.
 *
 * The phone's page is `apps/mobile/frapp/settings/chapter-chat-screen.tsx`:
 * the same tabs, sections, words and order.
 */
export function ChapterChatPage({ view }: { view?: SettingsPageView }) {
  // A new report's notification opens the queue (`?view=reports`).
  const opened =
    view === "reports"
      ? {
          key: "reports",
          title: CHAPTER_CHAT_WORDS.reports,
          body: <ReportQueue />,
        }
      : undefined;
  return <FeaturePage id="chapter-chat" parts={chatParts} opened={opened} />;
}

const CHANNELS_ENTRY = SETTINGS_INDEX.find((entry) => entry.id === "channels");
const DISCORD_ENTRY = SETTINGS_INDEX.find(
  (entry) => entry.id === "discord-import",
);

/**
 * A channel's own settings where they are today: Chat admin's channel page,
 * an address today's app keeps (`/settings?tab=`), so the preview never
 * takes it.
 */
function todayChannelSettings(channelId: string): string {
  const base = CHANNELS_ENTRY ? settingWebPath(CHANNELS_ENTRY) : null;
  return `${base ?? "/settings?tab=chat&page=chat-admin"}&channel=${encodeURIComponent(channelId)}`;
}

function chatParts(tab: FeatureTab, open: OpenFeatureView): FeatureTabParts {
  if (tab.id === "chat") {
    return {
      tools: <ChatTools open={open} />,
      more: <BirthdayPosts />,
    };
  }
  if (tab.id === "announcements") return { tools: <AnnouncementsChannel /> };
  return {};
}

type ChannelRow = {
  id: string;
  name: string;
  type?: string | null;
  is_read_only?: boolean | null;
  is_audit_log?: boolean | null;
};

function useChannelRows() {
  const query = useChannels();
  const rows = Array.isArray(query.data) ? (query.data as ChannelRow[]) : [];
  return { query, rows };
}

function usePermissions(): readonly string[] {
  const granted = useMyPermissions().data?.permissions;
  return Array.isArray(granted) ? (granted as string[]) : [];
}

/** Channels, the report queue and Discord import, each for who holds it. */
function ChatTools({ open }: { open: OpenFeatureView }) {
  const permissions = usePermissions();
  const manages = can("channels:manage", permissions);
  const reviews = CHAT_REPORT_QUEUE_PERMISSIONS.every((key) =>
    can(key, permissions),
  );
  if (!manages && !reviews) return null;
  return (
    <Group>
      {manages ? (
        <ChannelsRow
          onOpen={() =>
            open({
              key: "channels",
              title: CHAPTER_CHAT_WORDS.channels,
              body: <ChannelsList />,
            })
          }
        />
      ) : null}
      {reviews ? (
        <ReportsRow
          onOpen={() =>
            open({
              key: "reports",
              title: CHAPTER_CHAT_WORDS.reports,
              body: <ReportQueue />,
            })
          }
        />
      ) : null}
      {manages && DISCORD_ENTRY ? (
        <Row
          title={CHAPTER_CHAT_WORDS.discordImport}
          href={settingWebPath(DISCORD_ENTRY) ?? undefined}
          trailing={<Opens />}
        />
      ) : null}
    </Group>
  );
}

function Opens() {
  return (
    <ChevronRight
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}

function ChannelsRow({ onOpen }: { onOpen: () => void }) {
  const { query, rows } = useChannelRows();
  return (
    <Row
      title={CHAPTER_CHAT_WORDS.channels}
      onOpen={onOpen}
      trailing={
        <>
          {query.data !== undefined ? (
            <RowValue>{CHAPTER_CHAT_WORDS.channelCount(rows.length)}</RowValue>
          ) : null}
          <Opens />
        </>
      }
    />
  );
}

/**
 * The chapter's channels, each opening its own settings where they are
 * today (R12 rule 3: a setting about one thing stays on that thing).
 */
function ChannelsList() {
  const { query, rows } = useChannelRows();
  if (query.data === undefined && query.isError) {
    return (
      <ErrorCard
        title={CHAPTER_CHAT_WORDS.channelsFailed}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data === undefined) {
    return (
      <Skeleton label={CHAPTER_CHAT_WORDS.channels}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  if (rows.length === 0)
    return <EmptyLine>{CHAPTER_CHAT_WORDS.noChannels}</EmptyLine>;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <Group>
        {[...rows]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((channel) => (
            <Row
              key={channel.id}
              size="compact"
              lead={
                <Hash
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-faint"
                />
              }
              title={channel.name}
              href={todayChannelSettings(channel.id)}
              trailing={<Opens />}
            />
          ))}
      </Group>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {CHAPTER_CHAT_WORDS.channelsLine}
      </p>
    </div>
  );
}

function ReportsRow({ onOpen }: { onOpen: () => void }) {
  const query = useChatReports("open");
  return (
    <Row
      title={CHAPTER_CHAT_WORDS.reports}
      onOpen={onOpen}
      trailing={
        <>
          {query.data !== undefined ? (
            <RowValue>
              {CHAPTER_CHAT_WORDS.openReports(query.data?.length ?? 0)}
            </RowValue>
          ) : null}
          <Opens />
        </>
      }
    />
  );
}

/**
 * The chapter's report queue (#2257, #2311; `spec/behavior/chat/README.md`
 * § Report and block): the evidence each report kept, never the
 * conversation and never who reported it; Remove takes the report, asks
 * first, and is offered only on an open report whose message is still there.
 */
export function ReportQueue() {
  const [status, setStatus] = useState<ChatReportStatus>("open");
  const tab = CHAT_REPORT_TABS.find((each) => each.status === status)!;
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {chatReportCopy.description}
      </p>
      <Choice<ChatReportStatus>
        label={CHAPTER_CHAT_WORDS.reportStatus}
        value={status}
        onChange={setStatus}
        options={CHAT_REPORT_TABS.map((each) => ({
          value: each.status,
          label: each.label,
        }))}
      />
      <ReportList key={status} tab={tab} />
    </div>
  );
}

type Busy = ChatReportResolution | "remove";

function ReportList({ tab }: { tab: (typeof CHAT_REPORT_TABS)[number] }) {
  const query = useChatReports(tab.status);
  const { isOffline } = useNetwork();
  const { nameFor } = useMemberDisplayNames();
  const now = useNow();
  const resolve = useResolveChatReport();
  const remove = useRemoveReportedMessage(reportedMessageTimeline);
  const { rows: channels } = useChannelRows();
  const auditLogId =
    channels.find((channel) => channel.is_audit_log === true)?.id ?? null;
  const [busy, setBusy] = useState<Readonly<Record<string, Busy>>>({});
  const [asking, setAsking] = useState<{
    report: ChatReport;
    author: string;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const mark = (id: string, action: Busy | null) =>
    setBusy((current) => {
      const next = { ...current };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });

  const settle = (report: ChatReport, next: ChatReportResolution) => {
    mark(report.id, next);
    resolve
      .mutateAsync({ id: report.id, status: next })
      .then(() => toast({ line: chatReportCopy.toast[next] }))
      .catch((error: unknown) =>
        toast({ line: resolutionFailureMessage(error, next) }),
      )
      .finally(() => mark(report.id, null));
  };

  const removeIt = () => {
    if (!asking) return;
    const { report } = asking;
    setConfirming(false);
    mark(report.id, "remove");
    remove
      .mutateAsync(report)
      .then((result) =>
        toast({
          line: result.message_already_deleted
            ? chatReportCopy.toast.alreadyRemoved
            : chatReportCopy.toast.removed,
        }),
      )
      .catch((error: unknown) => toast({ line: removalFailureMessage(error) }))
      .finally(() => mark(report.id, null));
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
      return <EmptyLine>{chatReportCopy.offlineDescription}</EmptyLine>;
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
        <EmptyLine>{tab.empty}</EmptyLine>
      ) : (
        <ul
          aria-label={`${tab.label} reports`}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0"
        >
          {reports.map((report) => {
            const author = resolveAuthorLabel(
              {
                sender_id: report.reported_sender_id,
                author_name: report.reported_author_name,
              },
              nameFor,
              null,
            );
            return (
              <ReportItem
                key={report.id}
                report={report}
                author={author}
                resolvedVerb={tab.resolvedVerb}
                now={now}
                resolvedBy={
                  report.resolved_by
                    ? (nameFor(report.resolved_by) ??
                      memberFallbackLabel(report.resolved_by))
                    : null
                }
                busy={busy[report.id] ?? null}
                offline={isOffline}
                auditLogEntry={namesAuditLogEntry(report, auditLogId)}
                onResolve={(next) => settle(report, next)}
                onRemove={() => {
                  setAsking({ report, author });
                  setConfirming(true);
                }}
              />
            );
          })}
        </ul>
      )}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={chatReportCopy.removeConfirm.title(asking?.author ?? "")}
        line={chatReportCopy.removeConfirm.description(
          asking?.report.reported_content,
        )}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="danger" onClick={removeIt}>
              {chatReportCopy.removeConfirm.confirmLabel}
            </Button>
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
}: {
  report: ChatReport;
  author: string;
  resolvedVerb: string;
  resolvedBy: string | null;
  now: number;
  busy: Busy | null;
  offline: boolean;
  auditLogEntry: boolean;
  onResolve: (next: ChatReportResolution) => void;
  onRemove: () => void;
}) {
  const open = report.status === "open";
  const gone = report.message_id === null;
  const held = busy !== null || offline;
  const content = report.reported_content?.trim();
  const note = report.details?.trim();
  const subject = reportedMessageSubject(author, report.reported_content);
  const reason = CHAT_REPORT_REASON_LABEL[report.reason];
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
        {content ? (
          content
        ) : (
          <span className="fr:text-text-muted">{chatReportCopy.noContent}</span>
        )}
      </blockquote>
      {report.reported_attachments.length > 0 ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {chatReportCopy.attachments.label(report.reported_attachments.length)}
        </p>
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
            <Button
              size="small"
              pending={busy === "reviewed"}
              disabled={held}
              aria-label={chatReportActionLabel.reviewed(subject, reason)}
              onClick={() => onResolve("reviewed")}
            >
              {CHAPTER_CHAT_WORDS.markReviewed}
            </Button>
            <Button
              size="small"
              pending={busy === "dismissed"}
              disabled={held}
              aria-label={chatReportActionLabel.dismissed(subject, reason)}
              onClick={() => onResolve("dismissed")}
            >
              {CHAPTER_CHAT_WORDS.dismiss}
            </Button>
            {gone ? (
              <Button
                size="small"
                pending={busy === "actioned"}
                disabled={held}
                aria-label={chatReportActionLabel.actioned(subject, reason)}
                onClick={() => onResolve("actioned")}
              >
                {CHAPTER_CHAT_WORDS.markActioned}
              </Button>
            ) : auditLogEntry ? null : (
              <Button
                size="small"
                variant="danger"
                pending={busy === "remove"}
                disabled={held}
                aria-label={chatReportActionLabel.remove(subject, reason)}
                onClick={onRemove}
              >
                {CHAPTER_CHAT_WORDS.remove}
              </Button>
            )}
          </div>
        </>
      ) : null}
    </li>
  );
}

const OFF = "off";

/**
 * Birthday posts (#5960): which channel Frapp wishes members a happy
 * birthday in, or Off. It reads the chapter's config, which only a viewer
 * who can change it is shown here (`chapter-config:manage`).
 */
function BirthdayPosts() {
  const permissions = usePermissions();
  const manages = can("chapter-config:manage", permissions);
  const config = useOrgConfig({ enabled: manages });
  const channelsQuery = useChannels();
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("birthday_channel_id");
  const { isOffline } = useNetwork();
  if (!manages) return null;
  const stored = (config.data as { birthday_channel_id?: unknown } | undefined)
    ?.birthday_channel_id;
  const channelId = typeof stored === "string" ? stored : null;
  const { loaded, channels, paused, value } = birthdayPostChoices(
    channelsQuery.data as BirthdayChannelRow[] | undefined,
    channelId,
  );
  const options = [
    { value: OFF, label: BIRTHDAY_POSTS_COPY.off },
    ...channels.map((channel) => ({
      value: channel.id,
      label: `#${channel.name}`,
    })),
    ...(paused && channelId
      ? [
          {
            value: channelId,
            label: `${value ?? ""} ${BIRTHDAY_POSTS_COPY.pausedSuffix}`,
          },
        ]
      : []),
  ];
  const line =
    channelsQuery.isError && !loaded
      ? CHAPTER_CHAT_WORDS.birthdayFailed
      : paused
        ? BIRTHDAY_POSTS_COPY.paused
        : BIRTHDAY_POSTS_COPY.when;
  return (
    <section
      id="settings-birthday-posts"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={BIRTHDAY_POSTS_COPY.title} />
      <Group>
        {config.data === undefined ? (
          config.isError ? (
            <ErrorCard
              error={config.error}
              onRetry={() => void config.refetch()}
            />
          ) : (
            <SkeletonRow lead="none" size="compact" />
          )
        ) : (
          <Row
            size="compact"
            title={BIRTHDAY_POSTS_COPY.label}
            meta={BIRTHDAY_POSTS_COPY.hint}
            trailing={
              <Picker<string>
                size="chip"
                align="end"
                label={BIRTHDAY_POSTS_COPY.title}
                value={channelId ?? OFF}
                options={options}
                disabled={!loaded || pending || isOffline}
                onChange={(next) =>
                  patch
                    .mutateAsync({
                      birthday_channel_id: next === OFF ? null : next,
                    })
                    .catch(() =>
                      toast({ line: BIRTHDAY_POSTS_COPY.saveFailed }),
                    )
                }
              />
            }
          />
        )}
      </Group>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{line}</p>
    </section>
  );
}

/**
 * The chapter's announcements channel (#6030), found the way `/announce`
 * and the push worker find it, opening that channel's own settings, where
 * who can post in it is set since #3722. Only for a viewer who manages
 * channels; a chapter with no such channel gets no row.
 */
function AnnouncementsChannel() {
  const permissions = usePermissions();
  const { rows } = useChannelRows();
  if (!can("channels:manage", permissions)) return null;
  const channel = rows.find((candidate) =>
    isAnnouncementChannel({
      name: candidate.name,
      type: candidate.type ?? "",
      is_read_only: candidate.is_read_only ?? null,
    }),
  );
  if (!channel) return null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <Group>
        <Row
          title={ANNOUNCEMENTS_CHANNEL_COPY.label}
          href={todayChannelSettings(channel.id)}
          trailing={
            <>
              <RowValue>#{channel.name}</RowValue>
              <Opens />
            </>
          }
        />
      </Group>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {ANNOUNCEMENTS_CHANNEL_COPY.footnote}
      </p>
    </div>
  );
}
