import {
  AI_SUGGESTIONS_NOTIFICATION_SCREEN,
  CHAT_REPORTS_NOTIFICATION_SCREEN,
} from "@repo/hooks";
import { notificationMessagePlace } from "@repo/hooks/notification-rows";
import { chatDeepLink } from "@/lib/chat/chat-links";
import {
  CHAT_REPORTS_SETTINGS_PATH,
  CHAT_SETTINGS_PATH,
} from "@/lib/settings/settings-paths";
import { standingHref } from "@/lib/standing/standing-doors";
import { everyonesTasksLink, tasksTaskLink } from "@/lib/tasks/task-links";

/**
 * Where a row in the member's notification list opens in today's look: its
 * bell (`components/layout/notifications-popover.tsx`) and, under today's
 * shell, the desktop app's system notifications
 * (`lib/desktop/use-desktop-runtime.ts`). The new look opens its own bell's
 * addresses instead (`entryAddress` in `frapp/shell/bell.tsx`), for its bell
 * and its system notifications alike (#6723).
 */

/** A row of the member's notification list, as the API returns it. */
export type NotificationRow = {
  id: string;
  chapter_id: string;
  user_id: string;
  title: string;
  body: string;
  data?: {
    target?: {
      screen?: string;
      channelId?: string;
      messageId?: string;
      /** A thread's first message, when the row is about a reply in it. */
      threadRootId?: string;
      eventId?: string;
      /** "Minutes posted" (`meeting.service.ts`) names the minutes too. */
      meetingId?: string;
      taskId?: string;
      /**
       * "review": a task submitted to the reader for sign-off; "extension":
       * a request for more time on it, for the reader to decide (#6096).
       */
      view?: string;
      /** "Suggested tasks to review" names what they were drawn from. */
      sourceType?: string;
      sourceId?: string;
      /** A recruitment follow-up or stale alert names its prospect (#5934). */
      candidateId?: string;
    };
    priority?: "URGENT" | "NORMAL" | "SILENT";
    senderId?: string;
    memberUserId?: string;
    chatKind?: string;
    mentioned?: boolean;
    /** A message reminder that came due (#4957). */
    reminder?: boolean;
    /** The message a reminder is about (#4957). */
    messageId?: string;
  } | null;
  /** The chat message a chat row is about, kept in its own column. */
  chat_message_id?: string | null;
  read_at: string | null;
  created_at: string;
};

/**
 * Map a notification target payload to an in-app dashboard path.
 *
 * The mobile app uses the same payload shape (see spec/behavior §7) but
 * sends users to native screens. The web versions of those screens are
 * only subset; we fall back to `/chat` when a screen isn't yet built so
 * links never dead-end.
 *
 * A chat notification's `target` never carries a `messageId` (a chat push
 * carries one beside `target`, and the in-app row keeps it in a column,
 * `spec/behavior/notifications.md` § Deep Linking). A row tied to one
 * message opens on it (#4977; a reminder since #4957, from its
 * `data.messageId` or the column); a reply opens its thread scrolled to it
 * (#4975), as the phone's `/chat-thread` does. A bundle quotes none and
 * opens the channel.
 */
export function deepLinkFor(notification: NotificationRow): string {
  const target = notification.data?.target;
  if (!target) return "/chat";
  switch (target.screen) {
    case "chat":
      return chatDeepLink({
        channelId: target.channelId,
        ...notificationMessagePlace(notification),
      });
    case "events":
      return target.meetingId ? `/meetings/${target.meetingId}` : "/events";
    // "Points awarded" and "Points deducted" are about the member's own
    // points, which open from their Profile (#5950).
    case "points":
      return standingHref("points");
    case "billing":
      return "/billing";
    // "Shawn Klein submitted: Clean his room" opens that review in
    // Activity's panel; any other task row opens its task in the task panel
    // on Activity, where the Tasks page folded in (#5948).
    case "tasks":
      return target.view === "review" && target.taskId
        ? `/activity?review=${encodeURIComponent(target.taskId)}`
        : // "Sam asks for more time" opens that request's panel (#6096).
          target.view === "extension" && target.taskId
          ? `/activity?extension=${encodeURIComponent(target.taskId)}`
          : target.taskId
            ? tasksTaskLink(target.taskId)
            : "/activity";
    // Suggested tasks to review (#4313): on the minutes they came from, where
    // the action items are; from any other source, the suggestions strip on
    // Activity's Everyone's (#5948).
    // One drawn from last year's event (#3930) is reviewed on Events.
    case AI_SUGGESTIONS_NOTIFICATION_SCREEN:
      if (target.sourceType === "event") return "/events";
      return target.sourceType === "meeting" && target.sourceId
        ? `/meetings/${target.sourceId}`
        : everyonesTasksLink();
    // "Service hours approved" and "rejected" go to whoever logged the
    // entry: their own log, on their Profile (#5950). What study hours you
    // owe opens its Study view (#8758).
    case "service":
      return standingHref(target.view === "study" ? "study" : "service");
    // The weekly recap push (#4985): Activity, where the "Last week" card is.
    case "activity":
      return "/activity";
    case "profile":
      return "/profile";
    // "Alex Smith joined" (`invite.service.ts`). It used to fall through to
    // Chat, which says nothing about a new member. "Sam asked to join" (a
    // council, #8757) opens the Invited list, where it is answered.
    case "members":
      return target.view === "invited" ? "/members?tab=invited" : "/members";
    // A recruitment follow-up or stale alert (#5934): the prospect's panel.
    case "rush":
      return target.candidateId
        ? `/rush?prospect=${encodeURIComponent(target.candidateId)}`
        : "/rush";
    // The officer report queue (#2257): the API's new-report notification
    // targets it with a bare screen, and the queue is a page of Chapter
    // settings' Chat page (#3837, #6031).
    case CHAT_REPORTS_NOTIFICATION_SCREEN:
      return CHAT_REPORTS_SETTINGS_PATH;
    // A notice from the Discord import, gone since #8715: the row stays in
    // the list of the admin who ran it.
    case "discord_import":
      return CHAT_SETTINGS_PATH;
    default:
      return "/chat";
  }
}
