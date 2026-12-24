import type {
  NotificationDestination,
  NotificationPlace,
} from "@repo/hooks/notification-rows";
import { CHAT_REPORTS_HOME } from "@repo/hooks/settings-old-links";
import { minutesArrivalRoute } from "../resources/open-file";
import {
  CALENDAR_TASKS_PATH,
  CARD_CHANNEL_PATH,
  PLACE_PATHS,
  SCHOOL_AND_COUNCIL_PATH,
  SHELL_PATHS,
  TABS,
  bidVotePath,
  calendarPostingPath,
  channelPath,
  eventPath,
  memberPath,
  profilePath,
  prospectPath,
  serviceReviewPath,
  settingsPageRoute,
  suggestionScreenPath,
  taskPath,
} from "./places";

/** Chapter › Chat's report queue, a screen of its own (3F7, #7449). */
const REPORT_QUEUE_PATH = settingsPageRoute(
  { id: CHAT_REPORTS_HOME.page },
  { tab: CHAT_REPORTS_HOME.tab, view: CHAT_REPORTS_HOME.view },
);

/** The path of each of a notification's places on the phone. */
const PLACE_PATH: Record<NotificationPlace, string> = {
  chat: TABS.chat.path,
  messages: TABS.messages.path,
  directory: PLACE_PATHS.directory,
  calendar: TABS.calendar.path,
  profile: TABS.profile.path,
  recruitment: PLACE_PATHS.recruitment,
};

/**
 * The path a row of the phone's Notifications opens
 * (`notificationDestination` in `@repo/hooks`), as web's
 * `destinationAddress`, or `null` for nowhere. Two notices open less than
 * on web, and a thread reply opens elsewhere; #8153 tracks all three. A
 * push's own table is `lib/notifications/targets.ts`.
 */
export function notificationPath(
  opens: NotificationDestination,
): string | null {
  switch (opens.to) {
    case "chat":
      // Web opens a thread reply in its thread, and a message Frapp itself
      // sent in its conversation.
      return opens.inShell
        ? channelPath(
            opens.channelId,
            opens.threadRootId ?? opens.messageId ?? undefined,
          )
        : null;
    case "reports":
      return REPORT_QUEUE_PATH;
    case "school-and-council":
      return SCHOOL_AND_COUNCIL_PATH;
    case "council-chapters":
      return SHELL_PATHS.councilChapters;
    case "suggestion":
      return suggestionScreenPath(opens.suggestionId);
    case "event":
      return eventPath(opens.eventId);
    case "task":
      return taskPath(opens.taskId);
    case "posting":
      return calendarPostingPath(opens.postingId);
    case "minutes":
      // Read first, so they land where `minutesOpening` places them (#7811).
      // Web opens minutes that name no event too.
      return opens.suggested
        ? minutesArrivalRoute(opens.meetingId)
        : PLACE_PATH.calendar;
    case "tasks":
      return CALENDAR_TASKS_PATH;
    case "member":
      return memberPath(opens.userId);
    case "profile":
      return profilePath(opens.door);
    case "service-review":
      return serviceReviewPath();
    case "billing":
      return settingsPageRoute({ id: "billing" });
    case "card-channel":
      return CARD_CHANNEL_PATH;
    case "bid-vote":
      return bidVotePath(opens.voteId);
    case "prospect":
      return prospectPath(opens.candidateId);
    case "place":
      return PLACE_PATH[opens.place];
  }
}
