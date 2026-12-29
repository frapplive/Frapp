"use client";

import { useMemo, useState } from "react";
import {
  NOTIFICATIONS_WORDS,
  SUGGESTION_WORDS,
  type ShellPlace,
} from "@repo/validation";
import { canTryAgain, failureLine } from "./error-copy";
import type { MemberAvatarTint } from "./member-avatar-color";
import {
  groupNotificationsBySource,
  notificationDestination,
  notificationBadge,
  notificationKindLabel,
  notificationLook,
  notificationSymbol,
  notificationTitle,
  notificationWhen,
  splitNotificationsByDay,
  titleAroundName,
  type NotificationDestination,
  type NotificationEntry,
  type NotificationFilter,
  type NotificationKind,
} from "./notification-rows";
import type { FailureToasts } from "./use-failure-line";
import { useMemberDisplayNames } from "./use-members";
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useNotifications,
} from "./use-notifications";
import { usePointWords } from "./use-point-words";

/** A notification, as far as the list reads it. */
export type NotificationRow = {
  id: string;
  title: string;
  body?: string | null;
  data?: unknown;
  /** The chat message a chat row is about, kept in its own column. */
  chat_message_id?: string | null;
  read_at?: string | null;
  created_at: string;
};

/** One row of the list, worked out for an app to draw. */
export type NotificationItem = {
  key: string;
  unread: boolean;
  kind: NotificationKind;
  /** The kind, as a screen reader says it. */
  kindLabel: string;
  /** Whose face it wears; `null` for a notice no person is behind. */
  person: {
    name: string | null;
    src: string | null;
    tint: MemberAvatarTint;
  } | null;
  /** What that face wears on its corner, for its kind. */
  badge: ReturnType<typeof notificationBadge>;
  /** A notice's own symbol; `null` for one from Frapp, which wears its mark. */
  symbol: ReturnType<typeof notificationSymbol>;
  title: string;
  /** The title in runs, where it begins or ends with who it is from. */
  around: ReturnType<typeof titleAroundName>;
  body: string | null;
  /** When it came; `null` for a time that doesn't parse. */
  time: string | null;
  /** The whole row in words, for a screen reader. */
  label: string;
  /** What a press opens; `null` for nowhere. */
  destination: NotificationDestination | null;
  /** It is about a place this member's shell doesn't have, so it opens nothing. */
  placeOff: boolean;
  /** What the API sent with it, for what it promises (`notificationPromise`). */
  data: unknown;
  /** Marks what is unread in it read. */
  read: () => void;
};

/**
 * The one inbox, for web's bell (`apps/web/frapp/shell/bell.tsx`) and the
 * phone's Notifications (`apps/mobile/frapp/shell/notifications-screen.tsx`),
 * which only draw it: All or Unread, Today then Earlier, what each row says
 * and opens, and reading one or all of them.
 */
export function useNotificationList({
  hasPlace,
  toasts: { errorToast },
}: {
  /** Whether this member's shell has a place (`useShellAccess`). */
  hasPlace: (place: ShellPlace) => boolean;
  toasts: Pick<FailureToasts, "errorToast">;
}) {
  const words = usePointWords();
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
  const days = splitNotificationsByDay(entries, now);

  const read = ({ unreadIds }: NotificationEntry<NotificationRow>) => {
    if (unreadIds.length === 1 && unreadIds[0]) {
      markRead.mutate(unreadIds[0]);
    } else if (unreadIds.length > 1) {
      markAllRead.mutate({ ids: unreadIds });
    }
  };

  const itemOf = (
    entry: NotificationEntry<NotificationRow>,
  ): NotificationItem => {
    const row = entry.lead;
    const { kind, personId, personName } = notificationLook(row);
    const name = personName ?? (personId ? names.nameFor(personId) : null);
    const unread = entry.unreadIds.length > 0;
    const kindLabel = notificationKindLabel(kind, words);
    const title = notificationTitle(row.title);
    const body = row.body ?? null;
    const time = notificationWhen(row.created_at, now)?.time ?? null;
    const symbol = notificationSymbol(kind);
    const from = symbol ? name : SUGGESTION_WORDS.frapp;
    // A new member's notice opens their page only once the roster holds them.
    const isMember = (userId: string) => Object.hasOwn(names.byId, userId);
    const destination = notificationDestination(row, { isMember, hasPlace });
    return {
      key: entry.key,
      unread,
      kind,
      kindLabel,
      person: personId
        ? {
            name,
            src: names.avatarFor(personId),
            tint: names.avatarTintFor(personId),
          }
        : null,
      badge: notificationBadge(kind),
      symbol,
      title,
      around: titleAroundName(title, from),
      body,
      time,
      label: [
        unread ? NOTIFICATIONS_WORDS.unread : null,
        kindLabel,
        title,
        body,
        time,
      ]
        .filter(Boolean)
        .join(", "),
      destination,
      placeOff:
        destination === null &&
        notificationDestination(row, { isMember }) !== null,
      data: row.data,
      read: () => read(entry),
    };
  };

  const readAll = () =>
    markAllRead.mutate(undefined, {
      onError: (error) =>
        errorToast({
          line: failureLine(error, NOTIFICATIONS_WORDS.markAllReadFailed),
          track: "notifications: mark all read failed",
          retry: canTryAgain(error) ? readAll : undefined,
        }),
    });

  return {
    /** The read itself, for loading, its error and trying again. */
    notifications,
    filter,
    setFilter,
    unreadCount,
    /** Nothing has ever come, as against nothing unread (`nothingShown`). */
    nothingYet: rows.length === 0,
    nothingShown: entries.length === 0,
    today: days.today.map(itemOf),
    earlier: days.earlier.map(itemOf),
    readAll,
    /** Mark all read is greyed: nothing is unread, or it is on its way. */
    readAllOff: unreadCount === 0 || markAllRead.isPending,
  };
}
