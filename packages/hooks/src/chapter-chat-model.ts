import { useState } from "react";
import {
  CHAT_REPORT_QUEUE_PERMISSIONS,
  can,
  isAnnouncementChannel,
} from "@repo/validation";
import {
  BIRTHDAY_POSTS_COPY,
  birthdayPostChoices,
  type BirthdayChannelRow,
} from "./chapter-tab";
import {
  CHAT_REPORT_REASON_LABEL,
  CHAT_REPORT_TABS,
  chatReportActionLabel,
  reportedMessageSubject,
} from "./chat-report-copy";
import {
  memberFallbackLabel,
  resolveAuthorLabel,
  type NameResolver,
} from "./display-names";
import {
  useReportQueueActions,
  type ReportQueueAction,
} from "./report-queue-actions";
import { CHAPTER_CHAT_WORDS } from "./settings-feature-page";
import type {
  ChatReportResolution,
  ChatReportStatus,
} from "./use-chat-reports";
import type { ChatReport } from "./use-chat-safety";

/**
 * Settings › Chapter › Chat's logic (3F7, #7449), one model for web's page
 * (`apps/web/frapp/settings/chapter-chat-page.tsx`) and the phone's screen
 * (`apps/mobile/frapp/settings/chapter-chat-screen.tsx`). Each app reads its
 * own hooks and draws its own rows; what they show, and in what order, is
 * decided here, so the two can't drift apart.
 */

/** Who sees the Chat tab's tools: Channels, and the report queue. */
export function chatToolAccess(permissions: readonly string[]): {
  manages: boolean;
  reviews: boolean;
} {
  return {
    manages: can("channels:manage", permissions),
    reviews: CHAT_REPORT_QUEUE_PERMISSIONS.every((key) =>
      can(key, permissions),
    ),
  };
}

/**
 * The report queue's status tabs and its actions. The actions are held
 * here, above the tabs, so a write in flight keeps its row held across a
 * tab switch (`useReportQueueActions`).
 */
export function useReportQueue(
  options: Parameters<typeof useReportQueueActions>[0],
) {
  const [status, setStatus] = useState<ChatReportStatus>("open");
  const actions = useReportQueueActions(options);
  return {
    status,
    setStatus,
    tab: CHAT_REPORT_TABS.find((each) => each.status === status)!,
    statusOptions: CHAT_REPORT_TABS.map((each) => ({
      value: each.status,
      label: each.label,
    })),
    actions,
  };
}

/** One status tab's list: the tab, and the queue's actions held above it. */
export type ReportListProps = Pick<
  ReturnType<typeof useReportQueue>,
  "tab" | "actions"
>;

/** One report's card, as either app's list hands it over. */
export type ReportItemProps = {
  report: ChatReport;
  author: string;
  /** "Reviewed", "Dismissed" or "Actioned", for a resolved report's line. */
  resolvedVerb: string;
  resolvedBy: string | null;
  now: number;
  /** What the row is doing, while a write is out. */
  busy: ReportQueueAction | null;
  offline: boolean;
  /** The report is on an audit log entry, which nobody removes. */
  auditLogEntry: boolean;
  onResolve: (next: ChatReportResolution) => void;
  onRemove: () => void;
};

/**
 * The queue's rows: each report with its author's name (the name the report
 * kept when the member is gone) and who resolved it, if anyone has.
 */
export function reportQueueRows(
  reports: readonly ChatReport[],
  nameFor: NameResolver,
): { report: ChatReport; author: string; resolvedBy: string | null }[] {
  return reports.map((report) => ({
    report,
    author: resolveAuthorLabel(
      {
        sender_id: report.reported_sender_id,
        author_name: report.reported_author_name,
      },
      nameFor,
      null,
    ),
    resolvedBy: report.resolved_by
      ? (nameFor(report.resolved_by) ?? memberFallbackLabel(report.resolved_by))
      : null,
  }));
}

/** What one report's card says, before either app draws it. */
export function reportItemFacts(
  report: ChatReport,
  author: string,
): {
  open: boolean;
  /** The message was deleted after it was reported. */
  gone: boolean;
  content: string | undefined;
  note: string | undefined;
  subject: string;
  reason: string;
} {
  return {
    open: report.status === "open",
    gone: report.message_id === null,
    content: report.reported_content?.trim(),
    note: report.details?.trim(),
    subject: reportedMessageSubject(author, report.reported_content),
    reason: CHAT_REPORT_REASON_LABEL[report.reason],
  };
}

/**
 * An open report's buttons, in order: Mark reviewed and Dismiss always,
 * then Mark actioned once the message is gone, or Remove while it is still
 * there, unless it is an audit log entry, which nobody removes.
 */
export function reportItemActions({
  gone,
  auditLogEntry,
  subject,
  reason,
}: {
  gone: boolean;
  auditLogEntry: boolean;
  subject: string;
  reason: string;
}): { action: ReportQueueAction; label: string; accessibilityLabel: string }[] {
  const actions: ReturnType<typeof reportItemActions> = [
    {
      action: "reviewed",
      label: CHAPTER_CHAT_WORDS.markReviewed,
      accessibilityLabel: chatReportActionLabel.reviewed(subject, reason),
    },
    {
      action: "dismissed",
      label: CHAPTER_CHAT_WORDS.dismiss,
      accessibilityLabel: chatReportActionLabel.dismissed(subject, reason),
    },
  ];
  if (gone) {
    actions.push({
      action: "actioned",
      label: CHAPTER_CHAT_WORDS.markActioned,
      accessibilityLabel: chatReportActionLabel.actioned(subject, reason),
    });
  } else if (!auditLogEntry) {
    actions.push({
      action: "remove",
      label: CHAPTER_CHAT_WORDS.remove,
      accessibilityLabel: chatReportActionLabel.remove(subject, reason),
    });
  }
  return actions;
}

/** Birthday posts' Off choice, which saves as no channel. */
export const BIRTHDAY_POSTS_OFF = "off";

/**
 * Birthday posts (#5960): the picked channel from the chapter's config, the
 * channels it can be moved to, and the line under the row (a failed channel
 * list, a paused channel, or when the posts go out).
 */
export function birthdayPostsView(
  config: unknown,
  channels: { data: unknown; isError: boolean },
  /** The viewer can pick (`chapter-config:manage`); a reader gets facts. */
  manages = true,
): ReturnType<typeof birthdayPostChoices> & {
  channelId: string | null;
  line: string;
} {
  const stored = (config as { birthday_channel_id?: unknown } | undefined)
    ?.birthday_channel_id;
  const channelId = typeof stored === "string" ? stored : null;
  const choices = birthdayPostChoices(
    channels.data as BirthdayChannelRow[] | undefined,
    channelId,
  );
  const line =
    channels.isError && !choices.loaded
      ? CHAPTER_CHAT_WORDS.birthdayFailed
      : choices.paused
        ? manages
          ? BIRTHDAY_POSTS_COPY.paused
          : BIRTHDAY_POSTS_COPY.pausedFact
        : BIRTHDAY_POSTS_COPY.when;
  return { ...choices, channelId, line };
}

/** The config patch that picks `next`, a channel's id or Off. */
export function birthdayPostsPatch(next: string): {
  birthday_channel_id: string | null;
} {
  return { birthday_channel_id: next === BIRTHDAY_POSTS_OFF ? null : next };
}

/**
 * The chapter's announcements channel (#6030), found the way `/announce`
 * and the push worker find it, or `undefined` when it has none.
 */
export function announcementsChannelOf<
  T extends { name: string; type: string; is_read_only?: boolean | null },
>(channels: readonly T[]): T | undefined {
  return channels.find((candidate) =>
    isAnnouncementChannel({
      name: candidate.name,
      type: candidate.type,
      is_read_only: candidate.is_read_only ?? null,
    }),
  );
}
