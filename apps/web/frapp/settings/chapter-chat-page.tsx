"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState, type ReactNode } from "react";
import { BIRTHDAY_POSTS_COPY } from "@repo/hooks/chapter-tab";
import {
  chatReportActionLabel,
  chatReportCopy,
  namesAuditLogEntry,
  reportAge,
} from "@repo/hooks/chat-report-copy";
import {
  BIRTHDAY_POSTS_OFF,
  announcementsChannelOf,
  birthdayPostsPatch,
  birthdayPostsView,
  chatToolAccess,
  reportItemActions,
  reportItemFacts,
  reportQueueRows,
  useReportQueue,
  type ReportItemProps,
  type ReportListProps,
} from "@repo/hooks/chapter-chat-model";
import { isViewableImage } from "@repo/chat-core/attachments";
import { reportedMessageTimeline } from "@repo/chat-core/reported-message-reads";
import { formatBytes } from "@repo/formatting";
import {
  CHAPTER_CHAT_WORDS,
  useChannelTree,
  CHAT_REPORTS_NOTIFICATION_SCREEN,
  DISCORD_IMPORT_NOTIFICATION_SCREEN,
  useChannels,
  useChatReportAttachments,
  useChatReports,
  useMemberDisplayNames,
  useNow,
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
  useMarkNotificationScreensSeen,
  useMyPermissions,
  usePermissionList,
  type ChatReport,
  type ChatReportStatus,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  ANNOUNCEMENTS_CHANNEL_COPY,
  CONTROL_WORDS,
  can,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import {
  chatAddress,
  useGoToConversation,
  useOpenChannel,
} from "../shell/open-channel";
import { usePageVisible } from "../shell/use-page-visible";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Picker } from "../ui/picker";
import { LockedValue, ViewOnly } from "../ui/locked";
import { Group, Row } from "../ui/row";
import { Choice } from "../ui/segments";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast, tellAs } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type OpenFeatureView,
} from "./feature-page";
import { ChannelsView } from "./chapter-channels";
import {
  DiscordImportGate,
  DiscordImportView,
  useDiscordReturn,
  type DiscordReturn,
} from "./discord-import/discord-import-view";
import { DiscordImportRowValue } from "./discord-import/states";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Chat (3F7, #7449; R12Chapter, R12Map): three tabs,
 * Chat, Announcements and Polls. Chat admin moves here: the Chat tab's Tools
 * are the chapter's channels and the report queue (Paul, 2026-11-11: reports
 * stay "on the DL", behind a row that counts them), then Discord import
 * (3H step 5, #7697; `discord-import/`), each a view. Birthday
 * posts sits under Tools. Announcements holds the announcements channel,
 * where who can post is set; Polls holds its switch and Who can.
 *
 * The phone's page is `apps/mobile/frapp/settings/chapter-chat-screen.tsx`:
 * the same tabs, sections, words and order.
 */
export function ChapterChatPage({
  view,
  item,
}: {
  view?: SettingsPageView;
  /** With `view=reports`: one channel's reports only, from its Details (#7899). */
  item?: string;
}) {
  const access = useChatToolAccess();
  const permissions = useMyPermissions();
  const { isOffline } = useNetwork();
  // Read, announced and taken off the address whatever the viewer may do:
  // the one-time handshake never waits on the permission read.
  const discordReturn = useDiscordReturn();
  // An address opens a tool only for who its row is shown to: a new
  // report's notification opens the queue (`?view=reports`, and a channel's
  // Details its own reports with `&item=<channel>`), today's Chat
  // admin link opens the channels (`?view=channels`, `old-links.ts`), and
  // today's Discord import link, Discord's return among them, opens the
  // import (`?view=discord-import`). Anyone else gets the page without it,
  // and the queue asks nothing.
  const opened =
    view === "reports" && access.reviews
      ? reportsView(item)
      : view === "channels" && access.manages
        ? channelsView()
        : view === "discord-import"
          ? discordImportOpened(
              access.manages,
              permissions,
              isOffline,
              discordReturn,
            )
          : undefined;
  // The view is read once, when the page mounts, so the page remounts when
  // the permissions arrive and the address's view becomes allowed.
  return (
    <FeaturePage
      key={
        opened?.key === "reports" && item
          ? `reports:${item}`
          : (opened?.key ?? "page")
      }
      id="chapter-chat"
      parts={chatParts}
      opened={opened}
    />
  );
}

function reportsView(channelId?: string) {
  return {
    key: "reports",
    title: CHAPTER_CHAT_WORDS.reports,
    body: (
      <>
        <ReadNotices screen={CHAT_REPORTS_NOTIFICATION_SCREEN} />
        <ReportQueue channelId={channelId} />
      </>
    ),
  };
}

function channelsView() {
  return {
    key: "channels",
    title: CHAPTER_CHAT_WORDS.channels,
    body: <OpenableChannels />,
  };
}

/**
 * The chapter's channels, each opening its Details in Chat (#7899 row 8),
 * the pane where an officer changes it: the channel opens and asks for its
 * Details, as the sidebar's Channel details does.
 */
function OpenableChannels() {
  const openDetails = useOpenChannelDetails();
  return <ChannelsView onOpenChannel={openDetails} />;
}

/** Opens a channel in Chat with its Details pane open. */
function useOpenChannelDetails() {
  const { askDetails } = useOpenChannel();
  const go = useGoToConversation();
  return (channelId: string) => {
    askDetails(channelId);
    go(chatAddress(channelId));
  };
}

function discordImportView(discordReturn?: DiscordReturn) {
  return {
    key: "discord-import",
    title: CHAPTER_CHAT_WORDS.discordImportTitle,
    body: (
      <>
        <ReadNotices screen={DISCORD_IMPORT_NOTIFICATION_SCREEN} />
        <DiscordImportView discordReturn={discordReturn} />
      </>
    ),
  };
}

/**
 * Reads the notifications about a view while it is open and the tab shows
 * (`spec/behavior/notifications.md` § How an in-app row is marked read): the
 * report queue and Discord import have no page of their own for the shell's
 * `seen-screens.ts` to map.
 */
function ReadNotices({ screen }: { screen: string }) {
  useMarkNotificationScreensSeen([screen], { enabled: usePageVisible() });
  return null;
}

/**
 * Discord import opened by its address (Discord's return among them): the
 * import for who manages channels, and otherwise today's gate, which says
 * why rather than dropping the view. Still loading, the page waits, and
 * remounts with the view when the permissions arrive.
 */
function discordImportOpened(
  manages: boolean,
  permissions: ReturnType<typeof useMyPermissions>,
  isOffline: boolean,
  discordReturn: DiscordReturn,
) {
  if (manages) return discordImportView(discordReturn);
  const gate = (body: ReactNode) => ({
    key: "discord-import-gate",
    title: CHAPTER_CHAT_WORDS.discordImportTitle,
    body,
  });
  const retry = () => void permissions.refetch();
  if (permissions.data !== undefined) {
    return gate(<DiscordImportGate reason="denied" />);
  }
  if (permissions.isError) {
    return gate(
      <DiscordImportGate
        reason="error"
        error={permissions.error}
        onRetry={retry}
      />,
    );
  }
  if (isOffline || permissions.isPaused) {
    return gate(<DiscordImportGate reason="offline" onRetry={retry} />);
  }
  return undefined;
}

/** Who sees the Chat tab's tools: Channels, and the report queue. */
function useChatToolAccess() {
  return chatToolAccess(usePermissionList());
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

/** Channels, the report queue and Discord import, each for who holds it. */
function ChatTools({ open }: { open: OpenFeatureView }) {
  const { manages, reviews } = useChatToolAccess();
  if (!manages && !reviews) return null;
  return (
    <Group>
      {manages ? <ChannelsRow onOpen={() => open(channelsView())} /> : null}
      {reviews ? <ReportsRow onOpen={() => open(reportsView())} /> : null}
      {manages ? (
        <Row
          setting="discord-import"
          title={CHAPTER_CHAT_WORDS.discordImport}
          onOpen={() => open(discordImportView())}
          trailing={
            <>
              <RowValue>
                <DiscordImportRowValue />
              </RowValue>
              <Opens />
            </>
          }
        />
      ) : null}
    </Group>
  );
}

function Opens() {
  return (
    <S.open
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}

function ChannelsRow({ onOpen }: { onOpen: () => void }) {
  const tree = useChannelTree();
  return (
    <Row
      setting="channels"
      title={CHAPTER_CHAT_WORDS.channels}
      onOpen={onOpen}
      trailing={
        <>
          {tree.loaded ? (
            <RowValue>
              {CHAPTER_CHAT_WORDS.channelCount(tree.channels.length)}
            </RowValue>
          ) : null}
          <Opens />
        </>
      }
    />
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
export function ReportQueue({ channelId }: { channelId?: string } = {}) {
  const { status, setStatus, tab, statusOptions, actions } = useReportQueue({
    timeline: reportedMessageTimeline,
    tell: tellAs("chapter-chat-page: line"),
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
  const { reviews } = useChatToolAccess();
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
        track="chapter-chat-page: remove confirm title"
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
            <Button
              track="chapter-chat-page: confirm label"
              variant="danger"
              onClick={removeIt}
            >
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
        {content ? (
          content
        ) : (
          <span className="fr:text-text-muted">{chatReportCopy.noContent}</span>
        )}
      </blockquote>
      {report.reported_attachments.length > 0 ? (
        <ReportAttachments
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
                  track="chapter-chat-page: label"
                  key={action}
                  size="small"
                  variant={action === "remove" ? "danger" : undefined}
                  pending={busy === action}
                  disabled={held}
                  aria-label={accessibilityLabel}
                  onClick={() =>
                    action === "remove" ? onRemove() : onResolve(action)
                  }
                >
                  {label}
                </Button>
              ),
            )}
          </div>
        </>
      ) : null}
    </li>
  );
}

const MUTED_LINE_CLASS = "fr:m-0 fr:text-meta fr:text-text-muted";

/**
 * A report's attachments (#2481), as today's queue shows them: the report
 * keeps the files while it is open, even after the sender deletes the
 * message, and they load only when the officer asks, never with the queue.
 * A resolved report's files are released, so it lists the names and says
 * so. An image previews and links to its file; any other file is a row that
 * downloads. Both addresses force a download server-side (the chat trust
 * boundary), which an `<img>` ignores.
 */
function ReportAttachments({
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
  const fileRow = (name: string | null | undefined, bytes?: number | null) => (
    <>
      <S.attachment
        aria-hidden="true"
        className="fr:size-icon-small fr:shrink-0 fr:text-text-faint"
      />
      <span className="fr:truncate">{name || words.unnamed}</span>
      {bytes != null ? (
        <span className="fr:shrink-0 fr:text-text-faint">
          {formatBytes(bytes)}
        </span>
      ) : null}
    </>
  );

  let body;
  if (!open || !shown) {
    body = (
      <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
        {files.map((file, index) => (
          // The snapshot has no ids, and two files can share a name.
          <li
            key={index}
            className="fr:flex fr:min-w-0 fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted"
          >
            {fileRow(file.filename, file.byte_size)}
          </li>
        ))}
      </ul>
    );
  } else if (query.isPending) {
    body = <p className={MUTED_LINE_CLASS}>{words.loading}</p>;
  } else if (query.isError || !query.data) {
    body = (
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <p className="fr:m-0 fr:text-meta fr:text-bad">{words.error}</p>
        <Button
          track="chapter-chat-page: retry"
          size="small"
          onClick={() => void query.refetch()}
        >
          {words.retry}
        </Button>
      </div>
    );
  } else {
    const missing = files.length - query.data.length;
    body = (
      <>
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:items-start fr:gap-1.5 fr:p-0">
          {query.data.map((file, index) => (
            <li key={index} className="fr:max-w-full">
              <a
                href={file.download_url}
                target="_blank"
                rel="noreferrer"
                download={file.filename}
                className="fr:flex fr:max-w-full fr:items-center fr:gap-2 fr:rounded-control fr:border fr:border-line fr:px-2 fr:py-1.5 fr:text-meta fr:text-text"
              >
                {isViewableImage(file.content_type) ? (
                  /* A plain <img>, as in the chat timeline: the src is a
                     per-request signed Storage URL that /_next/image would
                     strip the signature from. */
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={file.download_url}
                    alt={file.filename}
                    className="fr:max-h-photo fr:max-w-full fr:rounded-control"
                  />
                ) : (
                  fileRow(file.filename, file.byte_size)
                )}
              </a>
            </li>
          ))}
        </ul>
        {missing > 0 ? (
          <p className="fr:m-0 fr:text-meta fr:text-bad">
            {words.partial(missing)}
          </p>
        ) : null}
      </>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <p className={MUTED_LINE_CLASS}>
        <span className="fr:font-semibold fr:text-text">
          {words.label(files.length)}
        </span>{" "}
        {open ? words.kept : words.released}
      </p>
      {body}
      {open && !shown ? (
        <div>
          <Button
            track="chapter-chat-page: show"
            size="small"
            aria-label={chatReportActionLabel.showAttachments(subject, reason)}
            onClick={() => setShown(true)}
          >
            {words.show}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Birthday posts (#5960): which channel Frapp wishes members a happy
 * birthday in, or Off. It reads the chapter's config (`chapter-config:view`);
 * a viewer without `chapter-config:manage` sees the pick as a fact, with
 * "View only" (#2571).
 */
function BirthdayPosts() {
  const permissions = usePermissionList();
  const manages = can("chapter-config:manage", permissions);
  const sees = manages || can("chapter-config:view", permissions);
  const config = useOrgConfig({ enabled: sees });
  const channelsQuery = useChannels();
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("birthday_channel_id");
  const { isOffline } = useNetwork();
  if (!sees) return null;
  const { channelId, loaded, channels, paused, value, line } =
    birthdayPostsView(config.data, channelsQuery, manages);
  const options = [
    { value: BIRTHDAY_POSTS_OFF, label: BIRTHDAY_POSTS_COPY.off },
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
  return (
    <section
      id="settings-birthday-posts"
      {...settingMark("birthday-posts")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={BIRTHDAY_POSTS_COPY.title}
        action={manages ? undefined : <ViewOnly />}
      />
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
              !manages ? (
                // Null while the channel's name isn't known: no guess.
                value === null ? undefined : (
                  <LockedValue>{value}</LockedValue>
                )
              ) : (
                <Picker<string>
                  size="chip"
                  align="end"
                  label={BIRTHDAY_POSTS_COPY.title}
                  value={channelId ?? BIRTHDAY_POSTS_OFF}
                  options={options}
                  disabled={!loaded || pending || isOffline}
                  onChange={(next) =>
                    patch
                      .mutateAsync(birthdayPostsPatch(next))
                      .catch((error: unknown) =>
                        errorToast({
                          line: failureLine(
                            error,
                            BIRTHDAY_POSTS_COPY.saveFailed,
                          ),
                          track: "chapter-chat-page: save failed",
                        }),
                      )
                  }
                />
              )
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
 * and the push worker find it, opening that channel's Details in Chat
 * (#7899 row 8), where who can post in it is set since #3722 and shown, so
 * no line under the row says so. Only for a viewer who manages channels; a
 * chapter with no such channel gets no row.
 */
function AnnouncementsChannel() {
  const permissions = usePermissionList();
  const openDetails = useOpenChannelDetails();
  const { channels } = useChannelTree();
  if (!can("channels:manage", permissions)) return null;
  const channel = announcementsChannelOf(channels);
  if (!channel) return null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <Group>
        <Row
          title={ANNOUNCEMENTS_CHANNEL_COPY.label}
          onOpen={() => openDetails(channel.id)}
          trailing={
            <>
              <RowValue>#{channel.name}</RowValue>
              <Opens />
            </>
          }
        />
      </Group>
    </div>
  );
}
