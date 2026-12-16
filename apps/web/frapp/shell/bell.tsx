"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useMemberDisplayNames,
  useNotifications,
} from "@repo/hooks";
import {
  NOTIFICATION_PLACE,
  groupNotificationsBySource,
  notificationChatTarget,
  notificationBadgeLook,
  notificationKindLabel,
  notificationLook,
  notificationNoticeGlyph,
  notificationTarget,
  notificationTitle,
  notificationWhen,
  splitNotificationsByDay,
  titleAroundName,
  type NotificationEntry,
  type NotificationFilter,
  type NotificationBadgeGlyph,
  type NotificationKind,
  type NotificationNoticeGlyph,
  type NotificationPlace,
  type NotificationTarget,
} from "@repo/hooks/notification-rows";
import {
  NOTIFICATIONS_WORDS,
  eventWebHref,
  minutesWebHref,
  notificationsLabel,
  type ShellPlace,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { Popover } from "../ui/popover";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { countLabel, UnreadDot } from "./count";
import {
  CHAT_PATH,
  PAGE_PATHS,
  PLACE_PATHS,
  memberAddress,
  profilePath,
} from "./pages";
import { useShellAccess } from "./use-shell-access";
import { CALENDAR_TASKS_PATH } from "../tasks/task-paths";
import {
  CHAT_REPORTS_HOME,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import { usePointWords } from "@repo/hooks/use-point-words";
import { serviceReviewWebPath } from "@repo/hooks/settings-pages";
import { AI_SUGGESTIONS_NOTIFICATION_SCREEN } from "@repo/hooks/use-ai-suggestions";
import { S, type SymbolIcon } from "../ui/symbol";

/** A notification, as far as the panel reads it. */
type NotificationRow = {
  id: string;
  title: string;
  body?: string | null;
  data?: unknown;
  /** The chat message a chat row is about, kept in its own column. */
  chat_message_id?: string | null;
  read_at?: string | null;
  created_at: string;
};

/**
 * The page each of a notification's places opens on web
 * (`NOTIFICATION_PLACE` in `@repo/hooks`, the rule the phone reads too).
 * Opening the thing itself (the message, the event, the task) is each
 * page's stage: until a new page can open what an address names, a link
 * that names a thing stays on today's page (`LEGACY_ADDRESS_PARAMS`), so
 * the panel opens the page and nothing more. Chat's notices are the
 * exception since 2026-12-03 (#6450): the new chat opens a conversation and
 * a message in it, so a notice about one opens there (`entryAddress`), and
 * only a chat notice that names no conversation falls back to its page here.
 * Minutes notices are the second (3B12, #7290): one that names its event
 * opens that event's page, where the posted minutes are (`minutesEventOf`).
 */
/** Chapter › Chat's report queue in the Settings window (3F7, #7449). */
const REPORT_QUEUE_PATH = oldSettingsWebPath({
  to: "page",
  home: CHAT_REPORTS_HOME,
});

const PLACE_PAGE: Record<NotificationPlace, string> = {
  chat: CHAT_PATH,
  messages: PLACE_PATHS.messages,
  directory: PLACE_PATHS.directory,
  calendar: PLACE_PATHS.calendar,
  profile: PAGE_PATHS.profile,
};

/**
 * The page a notification of this kind opens on, or `null` for nowhere:
 * none for its kind, or a place this member's shell doesn't have (the
 * chapter turned Calendar off, say), as the phone's `notificationPath`.
 * Chat and your profile are everyone's. Without `places` (the desktop app's
 * system notifications, which don't read the shell) no place is dropped.
 */
export function kindPage(
  kind: NotificationKind,
  places?: ReadonlySet<ShellPlace>,
): string | null {
  // A new report opens the report queue in Settings (3F10, #7452).
  if (kind === "reports") return REPORT_QUEUE_PATH;
  const place = NOTIFICATION_PLACE[kind];
  if (!place || !hasPlace(place, places)) return null;
  return PLACE_PAGE[place];
}

function hasPlace(
  place: NotificationPlace,
  places?: ReadonlySet<ShellPlace>,
): boolean {
  return (
    !places || place === "chat" || place === "profile" || places.has(place)
  );
}

/**
 * The address a notice's target opens (3D7, #7439): a new member's page
 * beside the Directory, your Profile on its Points or Hours tab, or else
 * the place's page; `null` where this member's shell lacks the place.
 */
export function targetAddress(
  target: NotificationTarget | null,
  places?: ReadonlySet<ShellPlace>,
): string | null {
  if (!target || !hasPlace(target.place, places)) return null;
  if (target.memberUserId) {
    return memberAddress(target.memberUserId);
  }
  if (target.profileDoor) return profilePath(target.profileDoor);
  if (target.reviewQueue) return serviceReviewWebPath();
  return PLACE_PAGE[target.place];
}

/**
 * Where a notification opens. A chat notice opens its conversation at the
 * message it is about, and a thread reply's opens its thread at the reply
 * (`notificationChatTarget`, #7194), as today's panel does (#4975); a direct
 * conversation's address moves itself to Messages. Anything else opens
 * what it is about (`targetAddress`): a new member's page, your Points or
 * Hours, or else the page of its kind, or nothing.
 */
export function entryAddress(
  row: NotificationRow,
  places?: ReadonlySet<ShellPlace>,
  isMember?: (userId: string) => boolean,
): string | null {
  const chat = notificationChatTarget(row);
  if (chat) return chatDeepLink(chat);
  const look = notificationLook(row);
  const page =
    look.kind === "reports"
      ? kindPage(look.kind, places)
      : targetAddress(notificationTarget(row, isMember), places);
  // Minutes (posted, asked for, a date to fix) open on their meeting's page
  // in Calendar, where the new look keeps them (3B12, #7290), never today's
  // `/meetings/<id>`. One that names no event opens Calendar.
  const event = minutesEventOf(row.data);
  if (event && page === PLACE_PATHS.calendar) return eventWebHref(event);
  // Suggested tasks (#7811): from minutes, on those minutes, where the
  // card decides them (their address hands them to their event's page or
  // their own); last year's and any other, Calendar's Tasks, where
  // Suggested and This time last year are listed.
  const suggestions = suggestionsSourceOf(row.data);
  if (suggestions && page === PLACE_PATHS.calendar) {
    return suggestions.meetingId
      ? minutesWebHref(suggestions.meetingId)
      : CALENDAR_TASKS_PATH;
  }
  return page;
}

/** The minutes a suggestions notice names, when it is one (#7811). */
function suggestionsSourceOf(
  data: unknown,
): { meetingId: string | null } | null {
  if (typeof data !== "object" || data === null) return null;
  const target = (data as { target?: unknown }).target;
  if (typeof target !== "object" || target === null) return null;
  const { screen, sourceType, sourceId } = target as Record<string, unknown>;
  if (screen !== AI_SUGGESTIONS_NOTIFICATION_SCREEN) return null;
  return {
    meetingId:
      sourceType === "meeting" && typeof sourceId === "string" && sourceId
        ? sourceId
        : null,
  };
}

/**
 * The event a minutes notice is about: an `events` target that names the
 * minutes (`meetingId`) and their meeting (`eventId`), as the API sends
 * "Minutes posted" and the minutes' reminders.
 */
function minutesEventOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const target = (data as { target?: unknown }).target;
  if (!target || typeof target !== "object") return null;
  const { screen, meetingId, eventId } = target as Record<string, unknown>;
  return screen === "events" &&
    typeof meetingId === "string" &&
    meetingId &&
    typeof eventId === "string" &&
    eventId
    ? eventId
    : null;
}

/**
 * Web's symbol for each glyph a notice can wear
 * (`notificationNoticeGlyph` in `@repo/hooks`): the shared rule says which
 * glyph a kind wears, and this says how the new tree draws it, the same
 * meanings as the phone's `NOTICE_SYMBOLS`, so a new glyph fails the type
 * check until it has a symbol.
 */
const NOTICE_SYMBOLS: Record<NotificationNoticeGlyph, SymbolIcon> = {
  tasks: S.done,
  events: S.calendar,
  billing: S.billing,
  points: S.points,
  service: S.hours,
  reports: S.poll,
  folder: S.folder,
  activity: S.activity,
  announcement: S.announcement,
  notifications: S.notifications,
};

/** Web's symbol for each badge glyph (`notificationBadgeLook`). */
const BADGE_SYMBOLS: Record<NotificationBadgeGlyph, SymbolIcon> = {
  direct: S.messages,
  chat: S.chat,
  announcement: S.announcement,
};

/** What a person's face wears on its corner for a kind, or nothing. */
function kindBadge(kind: NotificationKind): ReactNode {
  const badge = notificationBadgeLook(kind);
  if (!badge) return null;
  if ("mark" in badge) return badge.mark;
  const Glyph = BADGE_SYMBOLS[badge.glyph];
  // Sized to the badge's caption type, as the typed marks are.
  return <Glyph size="1em" />;
}

const FILTER_BASE_CLASS =
  "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-label";
const FILTER_CLASSES = {
  on: "fr:font-bold fr:text-text",
  off: "fr:font-regular fr:text-text-muted fr:hover:text-text",
} as const;

const NOTIFICATION_ROW_CLASS =
  "fr:flex fr:w-full fr:items-start fr:gap-3 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-2 fr:py-2 fr:text-left";
/** A row that is a control: it opens its page, or reads an unread notice. */
const NOTIFICATION_CONTROL_CLASS = "fr:cursor-pointer fr:hover:bg-fill-hover";

/**
 * The bell and its panel (R10Bell; R15Shell for nothing unread, someone new
 * and everything read): one inbox under the bell, as a panel beside the
 * sidebar, never a card over the page.
 *
 * The bell wears a dot while anything is unread and says how many to a
 * screen reader. The panel lists Today, then Earlier, newest first, with a
 * dot on what is unread; All and Unread are its two views, and Mark all
 * read is greyed when nothing is unread. A press opens the page the
 * notification belongs to and marks it read.
 *
 * A notification with nowhere to go (billing, a report, an import) is a
 * control only while it is unread: the press reads it, its dot goes and the
 * panel stays open. Once read it is a plain row, not drawn as a door, as on
 * the phone (#6672).
 *
 * An approver's "<Name> logged 2 service hours" opens Waiting for review
 * in Settings › Points and hours (#7897), where it is approved.
 *
 * Not built, and named in the PR: a row that carries its own action
 * (R10Bell's Approve and Decline, in place in the panel), which needs the
 * backend brief (B0).
 */
export function Bell({ onNavigate }: { onNavigate: (path: string) => void }) {
  const words = usePointWords();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkNotificationsRead();
  const names = useMemberDisplayNames();
  // A new member's notice opens their page only once the roster holds them.
  const isMember = (userId: string) => Object.hasOwn(names.byId, userId);
  const { places } = useShellAccess();

  const rows = useMemo(
    () => (notifications.data ?? []) as NotificationRow[],
    [notifications.data],
  );
  const unreadCount = rows.filter((row) => !row.read_at).length;
  const entries = useMemo(
    () =>
      groupNotificationsBySource(rows, {
        isUnread: (row) => !row.read_at,
        filter,
      }),
    [rows, filter],
  );
  const now = new Date();
  const { today, earlier } = splitNotificationsByDay(entries, now);

  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  const openPanel = (next: boolean) => {
    setOpen(next);
    if (!next) setReadHere(new Set());
  };

  const openEntry = (entry: NotificationEntry<NotificationRow>) => {
    if (entry.unreadIds.length > 0) {
      setReadHere((keys) => new Set(keys).add(entry.key));
    }
    if (entry.unreadIds.length === 1 && entry.unreadIds[0]) {
      markRead.mutate(entry.unreadIds[0]);
    } else if (entry.unreadIds.length > 1) {
      markAllRead.mutate({ ids: entry.unreadIds });
    }
    const page = entryAddress(entry.lead, places, isMember);
    if (page) {
      openPanel(false);
      onNavigate(page);
    }
  };

  const group = (label: string, list: NotificationEntry<NotificationRow>[]) =>
    list.length === 0 ? null : (
      <section aria-label={label} className="fr:grid fr:gap-0.5">
        <h3 className="fr:m-0 fr:px-2 fr:pt-2 fr:pb-1 fr:text-meta fr:font-semibold fr:text-text-muted">
          {label}
        </h3>
        {list.map((entry) => {
          const row = entry.lead;
          const look = notificationLook(row);
          const person = look.personId ? names.nameFor(look.personId) : null;
          const title = notificationTitle(row.title);
          const around = titleAroundName(title, person);
          const when = notificationWhen(row.created_at, now);
          const unread = entry.unreadIds.length > 0;
          const Symbol = NOTICE_SYMBOLS[notificationNoticeGlyph(look.kind)];
          // A row read from here stays a button until the panel closes, so
          // the focus a keyboard press left on it isn't dropped to the page.
          const pressable =
            unread ||
            readHere.has(entry.key) ||
            entryAddress(row, places, isMember) !== null;
          const content = (
            <>
              <span className="fr:sr-only">
                {`${notificationKindLabel(look.kind, words)}, `}
              </span>
              <span className="fr:flex fr:w-2 fr:shrink-0 fr:justify-center fr:pt-3.5">
                {unread ? <UnreadDot /> : null}
              </span>
              {/* The title names the person; the face only draws them. */}
              <span aria-hidden="true" className="fr:contents">
                {look.personId ? (
                  <Face
                    name={person}
                    src={names.avatarFor(look.personId)}
                    tint={names.avatarTintFor(look.personId)}
                    size="medium"
                    badge={kindBadge(look.kind)}
                  />
                ) : (
                  <Face name={null} shape="notice" size="medium">
                    <Symbol aria-hidden="true" className="fr:size-icon-small" />
                  </Face>
                )}
              </span>
              <span className="fr:min-w-0 fr:flex-1">
                <span className="fr:line-clamp-2 fr:text-label fr:text-text">
                  {around ? (
                    <>
                      <EmojiText text={around.before} />
                      <b className="fr:font-bold">
                        <EmojiText text={around.name} />
                      </b>
                      <EmojiText text={around.after} />
                    </>
                  ) : (
                    <EmojiText text={title} />
                  )}
                </span>
                {row.body ? (
                  <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                    <EmojiText text={row.body} />
                  </span>
                ) : null}
                {unread ? <span className="fr:sr-only">Unread</span> : null}
              </span>
              {when ? (
                <span className="fr:shrink-0 fr:pt-0.5 fr:text-small fr:text-text-faint">
                  {when.time}
                </span>
              ) : null}
            </>
          );
          return pressable ? (
            <button
              key={entry.key}
              type="button"
              onClick={() => openEntry(entry)}
              aria-label={[
                unread ? NOTIFICATIONS_WORDS.unread : null,
                notificationKindLabel(look.kind, words),
                title,
                row.body,
                when?.time,
              ]
                .filter(Boolean)
                .join(", ")}
              className={cn(
                NOTIFICATION_ROW_CLASS,
                NOTIFICATION_CONTROL_CLASS,
                FOCUS_CLASS,
              )}
            >
              {content}
            </button>
          ) : (
            <div key={entry.key} className={NOTIFICATION_ROW_CLASS}>
              {content}
            </div>
          );
        })}
      </section>
    );

  const bellName = notificationsLabel(unreadCount);
  const allState = filter === "all" ? "on" : "off";
  const unreadState = filter === "unread" ? "on" : "off";

  return (
    <Popover
      open={open}
      onOpenChange={openPanel}
      side="right"
      align="start"
      padded={false}
      width="content"
      label={NOTIFICATIONS_WORDS.title}
      className="fr:flex fr:max-h-dvh fr:w-notifications fr:max-w-full fr:flex-col fr:overflow-hidden"
      trigger={
        <IconButton
          label={bellName}
          quietLabel={open}
          aria-pressed={open}
          className="fr:relative"
        >
          <S.notifications aria-hidden="true" />
          {unreadCount > 0 ? (
            <UnreadDot className="fr:absolute fr:top-1.5 fr:right-1.5 fr:outline-2 fr:outline-float" />
          ) : null}
        </IconButton>
      }
    >
      <div className="fr:flex fr:max-h-notifications-tall fr:min-h-0 fr:flex-col fr:p-2">
        <header className="fr:flex fr:shrink-0 fr:items-baseline fr:gap-4 fr:px-2 fr:pt-2 fr:pb-1">
          <h2 className="fr:m-0 fr:text-title fr:font-semibold">
            {NOTIFICATIONS_WORDS.title}
          </h2>
          <button
            type="button"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
            className={cn(
              FILTER_BASE_CLASS,
              FILTER_CLASSES[allState],
              FOCUS_CLASS,
            )}
          >
            {NOTIFICATIONS_WORDS.all}
          </button>
          <button
            type="button"
            aria-pressed={filter === "unread"}
            onClick={() => setFilter("unread")}
            className={cn(
              FILTER_BASE_CLASS,
              FILTER_CLASSES[unreadState],
              FOCUS_CLASS,
            )}
          >
            {unreadCount > 0
              ? `${NOTIFICATIONS_WORDS.unread} ${countLabel(unreadCount)}`
              : NOTIFICATIONS_WORDS.unread}
          </button>
          <span className="fr:flex-1" />
          <LinkButton
            disabled={unreadCount === 0 || markAllRead.isPending}
            onClick={() => markAllRead.mutate(undefined)}
            className="fr:whitespace-nowrap fr:disabled:cursor-default fr:disabled:text-text-off fr:disabled:no-underline"
          >
            {NOTIFICATIONS_WORDS.markAllRead}
          </LinkButton>
        </header>
        <div data-scroll-gutter className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto">
          {notifications.data === undefined ? (
            notifications.isError ? (
              <ErrorCard
                title={NOTIFICATIONS_WORDS.failed}
                error={notifications.error}
                retrying={notifications.isFetching}
                onRetry={() => void notifications.refetch()}
                className="fr:m-2"
              />
            ) : (
              <Skeleton label={NOTIFICATIONS_WORDS.loading}>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </Skeleton>
            )
          ) : rows.length === 0 ? (
            <div className="fr:grid fr:justify-items-center fr:gap-1 fr:px-4 fr:py-8 fr:text-center">
              <p className="fr:m-0 fr:text-body fr:font-semibold">
                {NOTIFICATIONS_WORDS.nothingYet}
              </p>
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {NOTIFICATIONS_WORDS.nothingYetLine}
              </p>
            </div>
          ) : entries.length === 0 ? (
            <div className="fr:grid fr:justify-items-center fr:gap-1 fr:px-4 fr:py-8">
              <EmptyLine
                action={
                  <LinkButton size="meta" onClick={() => setFilter("all")}>
                    {NOTIFICATIONS_WORDS.showAll}
                  </LinkButton>
                }
              >
                {NOTIFICATIONS_WORDS.nothingUnread}
              </EmptyLine>
            </div>
          ) : (
            <>
              {group(NOTIFICATIONS_WORDS.today, today)}
              {group(NOTIFICATIONS_WORDS.earlier, earlier)}
            </>
          )}
        </div>
      </div>
    </Popover>
  );
}
