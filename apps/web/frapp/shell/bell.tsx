"use client";

import {
  Bell as BellIcon,
  CalendarDays,
  CircleCheck,
  FileText,
  Megaphone,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useMemberDisplayNames,
  useNotifications,
} from "@repo/hooks";
import {
  groupNotificationsBySource,
  notificationChatTarget,
  notificationLook,
  notificationTitle,
  notificationWhen,
  titleAroundName,
  type NotificationEntry,
  type NotificationFilter,
  type NotificationKind,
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
import { CHAT_PATH } from "./pages";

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
 * The page a notification belongs to, by its kind. Opening the thing itself
 * (the message, the event, the task) is each page's stage: until a new page
 * can open what an address names, a link that names a thing stays on
 * today's page (`LEGACY_ADDRESS_PARAMS`), so the panel opens the page and
 * nothing more. Chat's notices are the exception since 2026-12-03 (#6450):
 * the new chat opens a conversation and a message in it, so a notice about
 * one opens there (`entryAddress`), and only a chat notice that names no
 * conversation falls back to its page here.
 */
const KIND_PAGE: Record<NotificationKind, string | null> = {
  mention: CHAT_PATH,
  channel: CHAT_PATH,
  chat: CHAT_PATH,
  announcement: CHAT_PATH,
  dm: "/messages",
  group: "/messages",
  join: "/members",
  tasks: "/events",
  events: "/events",
  service: "/profile",
  points: "/profile",
  recap: CHAT_PATH,
  billing: null,
  reports: null,
  import: null,
  other: null,
};

/**
 * Where a notification opens. A chat notice opens its conversation at the
 * message it is about, a thread reply's at its thread's first message
 * (`notificationChatTarget`, the rule today's panel follows); a direct
 * conversation's address moves itself to Messages. Anything else opens the
 * page of its kind, or nothing.
 */
export function entryAddress(row: NotificationRow): string | null {
  const chat = notificationChatTarget(row);
  if (chat) return chatDeepLink(chat);
  return KIND_PAGE[notificationLook(row).kind];
}

/** The symbol of a notice no person is behind. */
const KIND_SYMBOL: Partial<Record<NotificationKind, LucideIcon>> = {
  tasks: CircleCheck,
  events: CalendarDays,
  announcement: Megaphone,
  recap: FileText,
};

const FILTER_BASE_CLASS =
  "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-label";
const FILTER_CLASSES = {
  on: "fr:font-bold fr:text-text",
  off: "fr:font-regular fr:text-text-muted fr:hover:text-text",
} as const;

const NOTIFICATION_ROW_CLASS =
  "fr:flex fr:w-full fr:cursor-pointer fr:items-start fr:gap-3 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-2 fr:py-2 fr:text-left fr:hover:bg-fill-hover";

/** Today's notifications, then everything earlier (R10Bell). */
export function splitByDay<Row extends { created_at: string }>(
  entries: readonly NotificationEntry<Row>[],
  now: Date,
): { today: NotificationEntry<Row>[]; earlier: NotificationEntry<Row>[] } {
  const today: NotificationEntry<Row>[] = [];
  const earlier: NotificationEntry<Row>[] = [];
  for (const entry of entries) {
    const when = notificationWhen(entry.lead.created_at, now);
    (when?.isToday ? today : earlier).push(entry);
  }
  return { today, earlier };
}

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
  const { today, earlier } = splitByDay(entries, now);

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
          const Symbol = KIND_SYMBOL[look.kind] ?? BellIcon;
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => openEntry(entry)}
              className={cn(NOTIFICATION_ROW_CLASS, FOCUS_CLASS)}
            >
              <span className="fr:flex fr:w-2 fr:shrink-0 fr:justify-center fr:pt-3.5">
                {unread ? <UnreadDot /> : null}
              </span>
              {look.personId ? (
                <Face
                  name={person}
                  src={names.avatarFor(look.personId)}
                  tint={names.avatarTintFor(look.personId)}
                  size="medium"
                />
              ) : (
                <Face name={null} shape="thing" size="medium">
                  <Symbol aria-hidden="true" className="fr:size-icon-small" />
                </Face>
              )}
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
            </button>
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
