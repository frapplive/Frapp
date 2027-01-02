import type {
  NotificationDestination,
  NotificationPlace,
} from "@repo/hooks/notification-rows";
import { CHAT_REPORTS_HOME } from "@repo/hooks/settings-old-links";
import { minutesArrivalRoute } from "../resources/open-file";
import {
  CARD_CHANNEL_PATH,
  PLACE_PATHS,
  SCHOOL_AND_COUNCIL_PATH,
  SHELL_PATHS,
  TABS,
  bidVotePath,
  tasksPostingPath,
  channelPath,
  directoryPath,
  eventPath,
  memberPath,
  profilePath,
  prospectPath,
  recruitmentBountiesPath,
  requestPath,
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
  messages: PLACE_PATHS.messages,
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
    case "message-request":
      return requestPath(opens.requestId);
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
      return tasksPostingPath(opens.postingId);
    case "minutes":
      // Read first, so they land where `minutesOpening` places them (#7811).
      // Web opens minutes that name no event too.
      return opens.suggested
        ? minutesArrivalRoute(opens.meetingId)
        : PLACE_PATH.calendar;
    case "tasks":
      return SHELL_PATHS.tasks;
    case "member":
      return memberPath(opens.userId);
    case "join-requests":
      // Its members, not the list it was left on.
      return directoryPath("actives");
    case "profile":
      return profilePath(opens.door);
    case "service-review":
      return serviceReviewPath();
    case "billing":
      return settingsPageRoute({ id: "billing" });
    case "role":
      return settingsPageRoute(
        { id: "roles" },
        { view: "role", item: opens.roleId },
      );
    case "card-channel":
      return CARD_CHANNEL_PATH;
    case "bid-vote":
      return bidVotePath(opens.voteId);
    case "prospect":
      return prospectPath(opens.candidateId);
    case "bounties":
      return recruitmentBountiesPath();
    case "place":
      return PLACE_PATH[opens.place];
  }
}

/**
 * The screens that are what a notification opens, each with those under it
 * (`moveScreenFor`'s names). Named by what the thing is and not read off
 * {@link notificationPath}: a path that leads elsewhere is what the recorder is
 * there to tell.
 */
export function screensOf(opens: NotificationDestination): readonly string[] {
  switch (opens.to) {
    case "chat":
      return ["channel", "thread"];
    case "message-request":
      // One since accepted moves on to its conversation.
      return ["message-request", "channel"];
    case "reports":
      return ["settings-page/chapter-chat"];
    case "school-and-council":
      return ["settings-page/chapter-profile"];
    case "service-review":
      return ["settings-page/points-and-hours"];
    case "billing":
      return ["settings-page/billing"];
    case "role":
      return ["settings-page/roles"];
    case "card-channel":
      return ["settings-page/recruitment"];
    case "council-chapters":
      return ["council-chapters"];
    case "suggestion":
      return ["suggestion"];
    case "event":
      return ["event"];
    case "task":
      return ["task"];
    case "posting":
      return ["tasks/posting", "posting"];
    case "minutes":
      // Their event's screen, their own, or a draft's editor.
      return ["event", "meeting", "minutes"];
    case "tasks":
      return ["tasks"];
    case "member":
      return ["member"];
    case "join-requests":
      return ["directory/list"];
    case "profile":
      return ["profile/open"];
    case "bid-vote":
      return ["bid-vote"];
    case "prospect":
      return ["prospect"];
    case "bounties":
      return ["recruitment"];
    case "place":
      return [opens.place];
  }
}
