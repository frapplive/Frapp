import { useRef, useState } from "react";
import { formatBytes } from "@repo/formatting";
import { shareNamedFile } from "@/lib/more/document-file";
import { Alert, StyleSheet, Text, View } from "react-native";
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
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  CHAPTER_CHAT_WORDS,
  memberFallbackLabel,
  resolveAuthorLabel,
  useChannels,
  useChatReportAttachments,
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
} from "@repo/hooks";
import {
  ANNOUNCEMENTS_CHANNEL_COPY,
  CHAT_REPORT_QUEUE_PERMISSIONS,
  CONTROL_WORDS,
  can,
  isAnnouncementChannel,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { ChannelsView } from "./chapter-channels";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, space, text } from "../theme";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Choice } from "../ui/segments";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import {
  FeaturePageScreen,
  Footnote,
  type FeatureTabParts,
} from "./feature-page-screen";

/**
 * Settings › Chapter › Chat on the phone (3F7, #7449; R12Phones): the same
 * tabs, sections, words and order as web's
 * `apps/web/frapp/settings/chapter-chat-page.tsx`. The phone gets the
 * chapter's report queue here (#6104), and the chapter's channels, each
 * opening its settings where they are today. Discord import runs on the
 * web, and its row says so.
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

/** Today's channel settings screen, which the phone keeps until it's rebuilt. */
function todayChannelSettings(channelId: string): string {
  return `/channel-settings?channelId=${encodeURIComponent(channelId)}`;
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

function ChatTools() {
  const open = useShellNav();
  const permissions = usePermissions();
  const { query: channels, rows } = useChannelRows();
  const reports = useChatReports("open", undefined, true);
  const manages = can("channels:manage", permissions);
  const reviews = CHAT_REPORT_QUEUE_PERMISSIONS.every((key) =>
    can(key, permissions),
  );
  if (!manages && !reviews) return null;
  return (
    <Group>
      {manages ? (
        <Row
          size="base"
          title={CHAPTER_CHAT_WORDS.channels}
          meta={
            channels.data !== undefined
              ? CHAPTER_CHAT_WORDS.channelCount(rows.length)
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
          title={CHAPTER_CHAT_WORDS.discordImport}
          meta={CHAPTER_CHAT_WORDS.onWeb}
        />
      ) : null}
    </Group>
  );
}

/** The chapter's channels and categories (`chapter-channels.tsx`). */
export function ChannelsScreen() {
  const open = useShellNav();
  return (
    <ChannelsView
      backTo={CHAT_TITLE}
      onOpenChannel={(channelId) => open(todayChannelSettings(channelId))}
    />
  );
}

/**
 * The chapter's report queue on the phone (#6104), as web's: the evidence
 * each report kept, never the conversation and never who reported it.
 * Remove asks first with the platform's alert.
 */
export function ReportQueueScreen() {
  const [status, setStatus] = useState<ChatReportStatus>("open");
  const tab = CHAT_REPORT_TABS.find((each) => each.status === status)!;
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={CHAT_TITLE}
          title={CHAPTER_CHAT_WORDS.reports}
        />
      }
    >
      <View style={styles.groups}>
        <Text style={styles.line}>{chatReportCopy.description}</Text>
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
      </View>
    </Screen>
  );
}

type Busy = ChatReportResolution | "remove";

function ReportList({ tab }: { tab: (typeof CHAT_REPORT_TABS)[number] }) {
  const query = useChatReports(tab.status);
  const { isOffline } = useConnection();
  const { nameFor } = useMemberDisplayNames();
  const now = useNow();
  const resolve = useResolveChatReport();
  const remove = useRemoveReportedMessage(reportedMessageTimeline);
  const { rows: channels } = useChannelRows();
  const auditLogId =
    channels.find((channel) => channel.is_audit_log === true)?.id ?? null;
  const [busy, setBusy] = useState<Readonly<Record<string, Busy>>>({});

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

  const askToRemove = (report: ChatReport, author: string) =>
    Alert.alert(
      chatReportCopy.removeConfirm.title(author),
      chatReportCopy.removeConfirm.description(report.reported_content),
      [
        { text: CONTROL_WORDS.cancel, style: "cancel" },
        {
          text: chatReportCopy.removeConfirm.confirmLabel,
          style: "destructive",
          onPress: () => {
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
              .catch((error: unknown) =>
                toast({ line: removalFailureMessage(error) }),
              )
              .finally(() => mark(report.id, null));
          },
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
        reports.map((report) => {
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
              resolvedBy={
                report.resolved_by
                  ? (nameFor(report.resolved_by) ??
                    memberFallbackLabel(report.resolved_by))
                  : null
              }
              now={now}
              busy={busy[report.id] ?? null}
              offline={isOffline}
              auditLogEntry={namesAuditLogEntry(report, auditLogId)}
              onResolve={(next) => settle(report, next)}
              onRemove={() => askToRemove(report, author)}
            />
          );
        })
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
  const held = offline ? chatReportCopy.offlineWrite : null;
  const content = report.reported_content?.trim();
  const note = report.details?.trim();
  const subject = reportedMessageSubject(author, report.reported_content);
  const reason = CHAT_REPORT_REASON_LABEL[report.reason];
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
            <Button
              size="base"
              label={CHAPTER_CHAT_WORDS.markReviewed}
              accessibilityLabel={chatReportActionLabel.reviewed(
                subject,
                reason,
              )}
              pending={busy === "reviewed"}
              unmet={held}
              onPress={() => busy === null && onResolve("reviewed")}
            />
            <Button
              size="base"
              label={CHAPTER_CHAT_WORDS.dismiss}
              accessibilityLabel={chatReportActionLabel.dismissed(
                subject,
                reason,
              )}
              pending={busy === "dismissed"}
              unmet={held}
              onPress={() => busy === null && onResolve("dismissed")}
            />
            {gone ? (
              <Button
                size="base"
                label={CHAPTER_CHAT_WORDS.markActioned}
                accessibilityLabel={chatReportActionLabel.actioned(
                  subject,
                  reason,
                )}
                pending={busy === "actioned"}
                unmet={held}
                onPress={() => busy === null && onResolve("actioned")}
              />
            ) : auditLogEntry ? null : (
              <Button
                size="base"
                variant="quietDanger"
                label={CHAPTER_CHAT_WORDS.remove}
                accessibilityLabel={chatReportActionLabel.remove(
                  subject,
                  reason,
                )}
                pending={busy === "remove"}
                unmet={held}
                onPress={() => busy === null && onRemove()}
              />
            )}
          </View>
        </>
      ) : null}
    </View>
  );
}

const OFF = "off";

/** Birthday posts: which channel, or Off, picked from a sheet. */
function BirthdayPosts() {
  const permissions = usePermissions();
  const manages = can("chapter-config:manage", permissions);
  const config = useOrgConfig({ enabled: manages });
  const channelsQuery = useChannels();
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("birthday_channel_id");
  const [picking, setPicking] = useState(false);
  if (!manages) return null;
  const stored = (config.data as { birthday_channel_id?: unknown } | undefined)
    ?.birthday_channel_id;
  const channelId = typeof stored === "string" ? stored : null;
  const { loaded, channels, paused, value } = birthdayPostChoices(
    channelsQuery.data as BirthdayChannelRow[] | undefined,
    channelId,
  );
  const save = (next: string) =>
    void patch
      .mutateAsync({ birthday_channel_id: next === OFF ? null : next })
      .catch(() => toast({ line: BIRTHDAY_POSTS_COPY.saveFailed }));
  const line =
    channelsQuery.isError && !loaded
      ? CHAPTER_CHAT_WORDS.birthdayFailed
      : paused
        ? BIRTHDAY_POSTS_COPY.paused
        : BIRTHDAY_POSTS_COPY.when;
  return (
    <View>
      <SectionHeader title={BIRTHDAY_POSTS_COPY.title} />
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
            title={BIRTHDAY_POSTS_COPY.label}
            meta={value ?? undefined}
            trailing={opens}
            onOpen={() => {
              if (loaded && !pending) setPicking(true);
            }}
          />
        </Group>
      )}
      <Footnote>{line}</Footnote>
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
            onSelect: () => save(OFF),
          },
          ...channels.map((channel) => ({
            label: `#${channel.name}`,
            icon: "channel" as const,
            checked: channel.id === channelId,
            onSelect: () => save(channel.id),
          })),
        ]}
      />
    </View>
  );
}

/** The chapter's announcements channel, opening its own settings. */
function AnnouncementsChannel() {
  const open = useShellNav();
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
    <View>
      <Group>
        <Row
          size="base"
          title={ANNOUNCEMENTS_CHANNEL_COPY.label}
          meta={`#${channel.name}`}
          trailing={opens}
          onOpen={() => open(todayChannelSettings(channel.id))}
        />
      </Group>
      <Footnote>{ANNOUNCEMENTS_CHANNEL_COPY.footnote}</Footnote>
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
        if (!shared && sharing.current === key) toast({ line: words.error });
      })
      .catch(() => toast({ line: words.error }))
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
