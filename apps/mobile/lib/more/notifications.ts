/**
 * Narrowing and grouping for s14 (Notifications), over `GET /v1/notifications`.
 *
 * What a row looks like (its picture, its kind's badge, the name's colour, the
 * mention chips) is `@repo/hooks/notification-rows`, shared with the web
 * drawer (#4346), and needs the viewer and the roster, so the screen works it
 * out from `title`, `body` and `data` here. This module only narrows the
 * rows, resolves where a tap goes, and groups them by day.
 *
 * The category word that sat under each row ("Events · 4:00 PM") was derived
 * from `data.target.screen` here until #4346; the kind's badge or tile says it
 * now, and its words are read to a screen reader.
 */
import { unreadNonChatNotificationCount } from "@repo/hooks/notification-rows";
import { isRecord, records, str } from "./narrow";

function targetScreen(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const target = data.target;
  return isRecord(target) ? str(target, "screen") : null;
}

/**
 * Ids of read rows whose target is **not** chat: the in-app rows whose pushes
 * `clearReadNonChatNotifications` may take out of the tray (#4011). Chat rows
 * are left to the channel counts (`clearReadChatNotifications`) and to their
 * message's delete (`dismissDeletedMessagePushes`, #4470).
 */
export function selectReadNonChatIds(data: unknown): Set<string> {
  const ids = new Set<string>();
  for (const row of records(data)) {
    if (str(row, "read_at") === null || targetScreen(row.data) === "chat") {
      continue;
    }
    const id = str(row, "id");
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * Count of unread rows whose target is **not** chat, for the app-icon badge
 * (`use-badge-sync.ts`) and the header's bell. The rule, and why chat rows
 * are left out, is `unreadNonChatNotificationCount`, shared with the desktop
 * app's icon. "Mark all read" must still clear chat-sourced rows, so this is
 * a separate selector rather than a change to `selectUnreadIds`.
 */
export function selectUnreadNonChatCount(data: unknown): number {
  return unreadNonChatNotificationCount(data);
}
