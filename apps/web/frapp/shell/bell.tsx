"use client";

import {
  Activity,
  Award,
  Bell as BellIcon,
  CalendarDays,
  ChartNoAxesColumn,
  CircleCheck,
  Clock,
  CreditCard,
  Folder,
  Megaphone,
  MessageCircle,
  Send,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useMemberDisplayNames,
  useNotifications,
} from "@repo/hooks";
import {
  NOTIFICATION_BADGE,
  NOTIFICATION_KIND_LABEL,
  NOTIFICATION_PLACE,
  NOTIFICATION_TILE_GLYPH,
  groupNotificationsBySource,
  isTileKind,
  notificationChatTarget,
  notificationLook,
  notificationTitle,
  notificationWhen,
  splitNotificationsByDay,
  titleAroundName,
  type NotificationEntry,
  type NotificationFilter,
  type NotificationKind,
  type NotificationPlace,
} from "@repo/hooks/notification-rows";
import { NOTIFICATIONS_WORDS, notificationsLabel } from "@repo/validation";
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
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS } from "./pages";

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
 */
const PLACE_PAGE: Record<NotificationPlace, string> = {
  chat: CHAT_PATH,
  messages: PLACE_PATHS.messages,
  directory: PLACE_PATHS.directory,
  calendar: PLACE_PATHS.calendar,
  profile: PAGE_PATHS.profile,
};

/** The page a notification of this kind opens on, or `null` for nowhere. */
export function kindPage(kind: NotificationKind): string | null {
  const place = NOTIFICATION_PLACE[kind];
  return place ? PLACE_PAGE[place] : null;
}

/**
 * Where a notification opens. A chat notice opens its conversation at the
 * message it is about, a thread reply's at its thread's first message
 * (`notificationChatTarget`), until this look's conversation can scroll an
 * open thread to a reply (today's panel opens the thread at the reply,
 * #4975; follow-up #7194); a direct
 * conversation's address moves itself to Messages. Anything else opens the
 * page of its kind, or nothing.
 */
export function entryAddress(row: NotificationRow): string | null {
  const chat = notificationChatTarget(row);
  if (chat) return chatDeepLink(chat);
  return kindPage(notificationLook(row).kind);
}

/**
 * Web's symbol for each glyph the shared table names
 * (`NOTIFICATION_TILE_GLYPH`): the table says which glyph a kind wears, and
 * this says how the new tree draws it, the same meanings as the phone's
 * `TILE_SYMBOLS`, so a new kind fails the type check until it has one.
 */
const TILE_SYMBOLS: Record<
  (typeof NOTIFICATION_TILE_GLYPH)[keyof typeof NOTIFICATION_TILE_GLYPH],
  LucideIcon
> = {
  tasks: CircleCheck,
  events: CalendarDays,
  billing: CreditCard,
  points: Award,
  service: Clock,
  reports: ChartNoAxesColumn,
  folder: Folder,
  activity: Activity,
};

/**
 * The symbol of a notice no person is behind: its tile's, an announcement's
 * megaphone, or the bell for a message no member sent.
 */
function noticeSymbol(kind: NotificationKind): LucideIcon {
  if (isTileKind(kind)) return TILE_SYMBOLS[NOTIFICATION_TILE_GLYPH[kind]];
  return kind === "announcement" ? Megaphone : BellIcon;
}

/**
 * What a person's face wears on its corner for a kind (`NOTIFICATION_BADGE`):
 * a typed mark, Messages' symbol for a direct message, Chat's for the rest,
 * the megaphone for an announcement. A tile kind wears none.
 */
function kindBadge(kind: NotificationKind): ReactNode {
  if (isTileKind(kind)) return null;
  const badge = NOTIFICATION_BADGE[kind];
  if ("mark" in badge) return badge.mark;
  if ("announcement" in badge) return <Megaphone />;
  return badge.glyph === "direct" ? <Send /> : <MessageCircle />;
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
 * Not built, and named in the PR: a row that carries its own action
 * (R10Bell's Approve and Decline), which needs the backend brief (B0).
 */
export function Bell({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkNotificationsRead();
  const names = useMemberDisplayNames();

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

  const openEntry = (entry: NotificationEntry<NotificationRow>) => {
    if (entry.unreadIds.length === 1 && entry.unreadIds[0]) {
      markRead.mutate(entry.unreadIds[0]);
    } else if (entry.unreadIds.length > 1) {
      markAllRead.mutate({ ids: entry.unreadIds });
    }
    const page = entryAddress(entry.lead);
    if (page) {
      setOpen(false);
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
          const Symbol = noticeSymbol(look.kind);
          const pressable = unread || entryAddress(row) !== null;
          const content = (
            <>
              <span className="fr:flex fr:w-2 fr:shrink-0 fr:justify-center fr:pt-3.5">
                {unread ? <UnreadDot /> : null}
              </span>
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
              <span className="fr:min-w-0 fr:flex-1">
                <span className="fr:sr-only">
                  {NOTIFICATION_KIND_LABEL[look.kind]}:{" "}
                </span>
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
      onOpenChange={setOpen}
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
          <BellIcon aria-hidden="true" />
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
        <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto">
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
