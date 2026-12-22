import { failureLine } from "@repo/hooks/error-copy";
import { useRef, useState } from "react";
import { formatBytes } from "@repo/formatting";
import { shareNamedFile } from "@/lib/more/document-file";
import { StyleSheet, Text, View } from "react-native";
import { BIRTHDAY_POSTS_COPY } from "@repo/hooks/chapter-tab";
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
import {
  chatReportActionLabel,
  chatReportCopy,
  namesAuditLogEntry,
  reportAge,
} from "@repo/hooks/chat-report-copy";
import { REPORT_QUEUE_CANT_REVIEW } from "@repo/hooks/report-queue-actions";
import { reportedMessageTimeline } from "@repo/chat-core/reported-message-reads";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  CHAPTER_CHAT_WORDS,
  useChannelTree,
  useChannels,
  useChatReportAttachments,
  useChatReports,
  useMemberDisplayNames,
  useMyPermissions,
  useNow,
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
  usePermissionList,
  type ChatReport,
  type ChatReportStatus,
  type FeatureTab,
} from "@repo/hooks";
import {
  ANNOUNCEMENTS_CHANNEL_COPY,
  CONTROL_WORDS,
  OFFLINE_WORD,
  can,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import {
  SHELL_PATHS,
  channelDetailsPath,
  settingsPageRoute,
} from "../shell/places";
import { ChannelsView } from "./chapter-channels";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, space, text } from "../theme";
import { AboutMark } from "../ui/about-mark";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { LockedValue, ViewOnly } from "../ui/locked";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { Choice } from "../ui/segments";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, tellAs } from "../ui/toast";
import { FeaturePageScreen, type FeatureTabParts } from "./feature-page-screen";
import { appAlert } from "@/lib/ask";

/**
 * Settings › Chapter › Chat on the phone (3F7, #7449; R12Phones): the same
 * tabs, sections, words and order as web's
 * `apps/web/frapp/settings/chapter-chat-page.tsx`. The phone gets the
 * chapter's report queue here (#6104), and the chapter's channels, each
 * opening its details (#7899 row 8). Discord import runs on the web: its
 * row is a fact, a screen symbol whose word, On the web, shows on a tap
 * (#7899 row 16), never a row that looks like it opens.
 */
export function ChapterChatScreen({
  tab,
  can: permission,
  straight,
}: {
  tab?: string;
  can?: string;
  straight?: boolean;
}) {
  return (
    <FeaturePageScreen
      id="chapter-chat"
      tab={tab}
      can={permission}
      straight={straight}
      parts={chatParts}
    />
  );
}

/** The page's title, which its screens go back to. */
const CHAT_TITLE = featurePage("chapter-chat").title;

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

function chatParts(tab: FeatureTab): FeatureTabParts {
  if (tab.id === "chat") {
    return { tools: <ChatTools />, more: <BirthdayPosts /> };
  }
  if (tab.id === "announcements") return { tools: <AnnouncementsChannel /> };
  return {};
}

/**
 * Who sees the Chat tab's tools: Channels, and the report queue. `known` is
 * false until the viewer's permissions have loaded, so an address that
 * opens a tool doesn't say "can't" before it knows.
 */
function useChatToolAccess() {
  const query = useMyPermissions();
  const permissions = usePermissionList();
  return { known: query.data !== undefined, ...chatToolAccess(permissions) };
}

function ChatTools() {
  const open = useShellNav();
  const { manages, reviews } = useChatToolAccess();
  const tree = useChannelTree();
  const reports = useChatReports("open", undefined, reviews);
  if (!manages && !reviews) return null;
  return (
    <Group>
      {manages ? (
        <Row
          size="base"
          setting="channels"
          title={CHAPTER_CHAT_WORDS.channels}
          meta={
            tree.loaded
              ? CHAPTER_CHAT_WORDS.channelCount(tree.channels.length)
              : undefined
          }
          trailing={opens}
          onOpen={() =>
            open(
              settingsPageRoute({ id: "chapter-chat" }, { view: "channels" }),
            )
          }
        />
      ) : null}
      {reviews ? (
        <Row
          size="base"
          title={CHAPTER_CHAT_WORDS.reports}
          meta={
            reports.data !== undefined
              ? CHAPTER_CHAT_WORDS.openReports(reports.data?.length ?? 0)
              : undefined
          }
          trailing={opens}
          onOpen={() =>
            open(settingsPageRoute({ id: "chapter-chat" }, { view: "reports" }))
          }
        />
      ) : null}
      {manages ? (
        <Row
          size="base"
          setting="discord-import"
          title={CHAPTER_CHAT_WORDS.discordImport}
          trailing={<AboutMark word={CHAPTER_CHAT_WORDS.onWeb} mark="web" />}
        />
      ) : null}
    </Group>
  );
}

/** The chapter's channels and categories (`chapter-channels.tsx`). */
export function ChannelsScreen() {
  const open = useShellNav();
  const arranges = can("channels:manage", usePermissionList());
  return (
    <ChannelsView
      backTo={CHAT_TITLE}
      onOpenChannel={(channelId) => open(channelDetailsPath(channelId))}
      onArrange={arranges ? () => open(SHELL_PATHS.arrangeChannels) : undefined}
    />
  );
}

/**
 * The chapter's report queue on the phone (#6104), as web's: the evidence
 * each report kept, never the conversation and never who reported it.
 * Remove asks first with the platform's alert.
 */
export function ReportQueueScreen({
  channelId,
}: {
  /** One channel's reports only, from its details (#7899 row 14). */
  channelId?: string;
} = {}) {
  const access = useChatToolAccess();
  let body;
  if (!access.known) {
    body = null;
  } else if (!access.reviews) {
    // An address (a notification, a link) reaches here for anyone; the
    // queue is only for who its Tools row is shown to, and asks nothing
    // the server would refuse.
    body = <EmptyLine line={REPORT_QUEUE_CANT_REVIEW} />;
  } else {
    body = <ReportQueue channelId={channelId} />;
  }
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={channelId ? undefined : CHAT_TITLE}
          title={CHAPTER_CHAT_WORDS.reports}
        />
      }
    >
      {body}
    </Screen>
  );
}

function ReportQueue({ channelId }: { channelId?: string }) {
  const { status, setStatus, tab, statusOptions, actions } = useReportQueue({
    timeline: reportedMessageTimeline,
    tell: tellAs("chapter-chat-screen: line"),
  });
  return (
    <View style={styles.groups}>
      <Text style={styles.line}>{chatReportCopy.description}</Text>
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
    </View>
  );
}

function ReportList({
  tab,
  actions,
  channelId,
}: ReportListProps & { channelId?: string }) {
  const { reviews } = useChatToolAccess();
  const query = useChatReports(tab.status, channelId, reviews);
  const { isOffline } = useConnection();
  const { nameFor } = useMemberDisplayNames();
  const now = useNow();
  const { busy, auditLogId } = actions;

  const askToRemove = (report: ChatReport, author: string) =>
    appAlert(
      chatReportCopy.removeConfirm.title(author),
      chatReportCopy.removeConfirm.description(report.reported_content),
      [
        { text: CONTROL_WORDS.cancel, style: "cancel" },
        {
          text: chatReportCopy.removeConfirm.confirmLabel,
          style: "destructive",
          onPress: () => void actions.remove(report),
        },
      ],
    );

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
    return null;
  }
  const reports = query.data ?? [];
  return (
    <View style={styles.list}>
      {query.isError ? (
        <Text style={styles.warn}>{chatReportCopy.stale}</Text>
      ) : null}
      {tab.status === "open" && reports.length > 0 ? (
        <Text style={styles.meta}>{chatReportCopy.openHint}</Text>
      ) : null}
      {reports.length === 0 ? (
        <EmptyLine line={tab.empty} />
      ) : (
        reportQueueRows(reports, nameFor).map(
          ({ report, author, resolvedBy }) => (
            <ReportItem
              key={report.id}
              report={report}
              author={author}
              resolvedVerb={tab.resolvedVerb}
              resolvedBy={resolvedBy}
              now={now}
              busy={busy[report.id] ?? null}
              offline={isOffline}
              auditLogEntry={namesAuditLogEntry(report, auditLogId)}
              onResolve={(next) => void actions.resolve(report, next)}
              onRemove={() => askToRemove(report, author)}
            />
          ),
        )
      )}
    </View>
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
  const held = offline ? OFFLINE_WORD : null;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.author}>{author}</Text>
        <Text style={styles.meta}>{reason}</Text>
        <Text style={[styles.meta, styles.age]}>
          {CHAPTER_CHAT_WORDS.reported(reportAge(report.created_at, now))}
        </Text>
      </View>
      <Text style={content ? styles.quote : [styles.quote, styles.faint]}>
        {content || chatReportCopy.noContent}
      </Text>
      {report.reported_attachments.length > 0 ? (
        <ReportAttachments
          report={report}
          open={open}
          subject={subject}
          reason={reason}
        />
      ) : null}
      {note ? (
        <Text style={styles.meta}>
          {chatReportCopy.detailsLabel}: {note}
        </Text>
      ) : null}
      {!open && report.resolved_at ? (
        <Text style={styles.meta}>
          {resolvedVerb}
          {resolvedBy ? ` by ${resolvedBy}` : ""}{" "}
          {reportAge(report.resolved_at, now)}
        </Text>
      ) : null}
      {open ? (
        <>
          {gone || auditLogEntry ? (
            <Text style={styles.meta}>
              {gone ? chatReportCopy.messageGone : chatReportCopy.auditLogEntry}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {reportItemActions({ gone, auditLogEntry, subject, reason }).map(
              ({ action, label, accessibilityLabel }) => (
                <Button
                  track="chapter-chat-screen: label"
                  key={action}
                  size="base"
                  variant={action === "remove" ? "quietDanger" : undefined}
                  label={label}
                  accessibilityLabel={accessibilityLabel}
                  pending={busy === action}
                  unmet={held}
                  onPress={() =>
                    busy === null &&
                    (action === "remove" ? onRemove() : onResolve(action))
                  }
                />
              ),
            )}
          </View>
        </>
      ) : null}
    </View>
  );
}

/**
 * Birthday posts: which channel, or Off, picked from a sheet. A viewer
 * without `chapter-config:manage` sees the pick as a fact (#2571).
 */
function BirthdayPosts() {
  const permissions = usePermissionList();
  const manages = can("chapter-config:manage", permissions);
  const sees = manages || can("chapter-config:view", permissions);
  const config = useOrgConfig({ enabled: sees });
  const channelsQuery = useChannels();
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("birthday_channel_id");
  const [picking, setPicking] = useState(false);
  if (!sees) return null;
  const { channelId, loaded, channels, value, line } = birthdayPostsView(
    config.data,
    channelsQuery,
    manages,
  );
  const save = (next: string) =>
    void patch.mutateAsync(birthdayPostsPatch(next)).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, BIRTHDAY_POSTS_COPY.saveFailed),
        track: "chapter-chat-screen: save failed",
      }),
    );
  return (
    <View>
      <SectionHeader
        title={BIRTHDAY_POSTS_COPY.title}
        action={manages ? undefined : <ViewOnly />}
      />
      {config.data === undefined ? (
        config.isError ? (
          <ErrorCard
            error={config.error}
            onRetry={() => void config.refetch()}
          />
        ) : null
      ) : (
        <Group>
          <Row
            size="base"
            setting="birthday-posts"
            title={BIRTHDAY_POSTS_COPY.label}
            meta={manages ? (value ?? undefined) : undefined}
            trailing={
              manages ? (
                opens
              ) : // Null while the channel's name isn't known: no guess.
              value === null ? undefined : (
                <LockedValue>{value}</LockedValue>
              )
            }
            onOpen={
              manages
                ? () => {
                    if (loaded && !pending) setPicking(true);
                  }
                : undefined
            }
          />
        </Group>
      )}
      <GroupNote>{line}</GroupNote>
      <MenuSheet
        open={picking}
        onClose={() => setPicking(false)}
        title={BIRTHDAY_POSTS_COPY.title}
        label={BIRTHDAY_POSTS_COPY.title}
        entries={[
          {
            label: BIRTHDAY_POSTS_COPY.off,
            icon: "close" as const,
            checked: channelId === null,
            onSelect: () => save(BIRTHDAY_POSTS_OFF),
          },
          ...channels.map((channel) => ({
            label: `#${channel.name}`,
            track: "chapter-chat-screen: channel name",
            icon: "channel" as const,
            checked: channel.id === channelId,
            onSelect: () => save(channel.id),
          })),
        ]}
      />
    </View>
  );
}

/**
 * The chapter's announcements channel, opening its details (#7899 row 8),
 * where who can post in it is set and shown, so no line under it says so.
 */
function AnnouncementsChannel() {
  const open = useShellNav();
  const permissions = usePermissionList();
  const { channels } = useChannelTree();
  if (!can("channels:manage", permissions)) return null;
  const channel = announcementsChannelOf(channels);
  if (!channel) return null;
  return (
    <View>
      <Group>
        <Row
          size="base"
          title={ANNOUNCEMENTS_CHANNEL_COPY.label}
          meta={`#${channel.name}`}
          trailing={opens}
          onOpen={() => open(channelDetailsPath(channel.id))}
        />
      </Group>
    </View>
  );
}

/**
 * A report's attachments (#2481), as web's queue shows them: the names
 * while the report is open, loaded only when the officer asks, and released
 * once it is resolved. A loaded file goes to the share sheet, saved or
 * opened in an app the officer picks, never shown as a page
 * (`chapter-docs.md` § Two links), one sheet at a time (lesson 120).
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
  const sharing = useRef<string | null>(null);
  const words = chatReportCopy.attachments;
  const files = report.reported_attachments;
  const share = (
    key: string,
    file: {
      download_url: string;
      filename: string;
      content_type: string | null;
    },
  ) => {
    sharing.current = key;
    void shareNamedFile(
      {
        key,
        url: file.download_url,
        fileName: file.filename,
        contentType: file.content_type ?? "application/octet-stream",
      },
      () => sharing.current === key,
    )
      .then((shared) => {
        if (!shared && sharing.current === key)
          errorToast({
            line: words.error,
            track: "chapter-chat-screen: words error",
          });
      })
      .catch(() =>
        errorToast({
          line: words.error,
          track: "chapter-chat-screen: words error",
        }),
      )
      .finally(() => {
        if (sharing.current === key) sharing.current = null;
      });
  };

  let body;
  if (!open || !shown) {
    body = files.map((file, index) => (
      // The snapshot has no ids, and two files can share a name.
      <Row
        key={index}
        size="compact"
        lead={<Symbol name="document" size="small" tint={color.textFaint} />}
        title={file.filename || words.unnamed}
        meta={file.byte_size != null ? formatBytes(file.byte_size) : undefined}
      />
    ));
  } else if (query.isPending) {
    body = <Row size="compact" title={words.loading} />;
  } else if (query.isError || !query.data) {
    body = (
      <Row
        size="compact"
        title={words.error}
        trailing={
          <Button
            track="chapter-chat-screen: retry"
            size="base"
            label={words.retry}
            onPress={() => void query.refetch()}
          />
        }
      />
    );
  } else {
    body = query.data.map((file, index) => (
      <Row
        key={index}
        size="compact"
        lead={<Symbol name="document" size="small" tint={color.textFaint} />}
        title={file.filename || words.unnamed}
        meta={file.byte_size != null ? formatBytes(file.byte_size) : undefined}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() => share(`${report.id}:${index}`, file)}
      />
    ));
  }
  const missing =
    open && shown && query.data ? files.length - query.data.length : 0;
  return (
    <View style={styles.list}>
      <Text style={styles.meta}>
        <Text style={styles.strong}>{words.label(files.length)}</Text>{" "}
        {open ? words.kept : words.released}
      </Text>
      <Group>{body}</Group>
      {missing > 0 ? (
        <Text style={styles.warn}>{words.partial(missing)}</Text>
      ) : null}
      {open && !shown ? (
        <View style={styles.actions}>
          <Button
            track="chapter-chat-screen: show"
            size="base"
            label={words.show}
            accessibilityLabel={chatReportActionLabel.showAttachments(
              subject,
              reason,
            )}
            onPress={() => setShown(true)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strong: { ...text("meta", "semibold"), color: color.text },
  groups: { gap: space[4] },
  list: { gap: space[2] },
  line: { ...text("label"), color: color.textMuted },
  meta: { ...text("meta"), color: color.textMuted },
  warn: { ...text("meta"), color: color.warn },
  faint: { color: color.textMuted },
  card: {
    gap: space[2],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  head: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  author: { ...text("body", "semibold"), color: color.text },
  age: { marginLeft: "auto" },
  quote: {
    ...text("body"),
    color: color.text,
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingLeft: space[3],
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
