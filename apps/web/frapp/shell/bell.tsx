"use client";

import { useState } from "react";
import {
  notificationDestination,
  notificationPromise,
  type NotificationDestination,
  type NotificationPlace,
} from "@repo/hooks/notification-rows";
import {
  useNotificationList,
  type NotificationItem,
  type NotificationRow,
} from "@repo/hooks/use-notification-list";
import {
  NOTIFICATIONS_WORDS,
  ONE_SHOT_ADDRESS_PARAMS,
  RUSH_BOUNTIES_VIEW,
  WEB_ADDRESS_PARAMS,
  eventWebHref,
  minutesWebHref,
  notificationsLabel,
  suggestionPath,
} from "@repo/validation";
import { getRecorder } from "@repo/observability/identified-posthog";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { SYSTEM_AVATAR_SRC } from "../chat/row-people";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { Notification } from "@repo/ui/web/notification";
import { Popover } from "@repo/ui/web/popover";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { UnreadDot } from "@repo/ui/web/unread";
import { countLabel } from "@repo/validation";
import { moveScreenFor } from "./move-screen";
import { boxAt } from "./opens-as";
import { requestAddress } from "./open-channel";
import {
  CHAT_PATH,
  JOIN_REQUESTS_PATH,
  PAGE_PATHS,
  PLACE_PATHS,
  bidVoteAddress,
  memberAddress,
  profilePath,
  prospectAddress,
} from "./pages";
import { useShellAccess } from "./use-shell-access";
import { rolesViewAddress } from "../settings/roles-address";
import {
  CALENDAR_TASKS_PATH,
  calendarPostingPath,
  taskPagePath,
} from "../tasks/task-paths";
import {
  CHAT_REPORTS_HOME,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import { settingsPageById, settingsPagePath } from "@repo/hooks/settings-pages";

/** Chapter › Chat's report queue in the Settings window (3F7, #7449). */
const REPORT_QUEUE_PATH = oldSettingsWebPath({
  to: "page",
  home: CHAT_REPORTS_HOME,
});

/** Chapter profile › School and council, where a council's link stands (#8916). */
const SCHOOL_AND_COUNCIL_PATH = oldSettingsWebPath({
  to: "page",
  home: { page: "chapter-profile", view: "type" },
});
/** Recruitment in Settings, at the card channel (#8526). */
const BOUNTIES_PATH = `${PLACE_PATHS.recruitment}?${WEB_ADDRESS_PARAMS.rush.view}=${RUSH_BOUNTIES_VIEW}`;
const CARD_CHANNEL_PATH = `${settingsPagePath(settingsPageById("recruitment"))}?${ONE_SHOT_ADDRESS_PARAMS.setting}=card-channel`;
const BILLING_PATH = settingsPagePath(settingsPageById("billing"));

/** The page each of a notification's places opens on web. */
const PLACE_PAGE: Record<NotificationPlace, string> = {
  chat: CHAT_PATH,
  messages: PLACE_PATHS.messages,
  directory: PLACE_PATHS.directory,
  calendar: PLACE_PATHS.calendar,
  profile: PAGE_PATHS.profile,
  recruitment: PLACE_PATHS.recruitment,
};

/** The address of what a notice opens (`notificationDestination`). */
function destinationAddress(opens: NotificationDestination): string {
  switch (opens.to) {
    case "chat":
      // A direct conversation's address moves itself to Messages.
      return chatDeepLink(opens);
    case "message-request":
      return requestAddress(opens.requestId);
    case "reports":
      return REPORT_QUEUE_PATH;
    case "school-and-council":
      return SCHOOL_AND_COUNCIL_PATH;
    case "council-chapters":
      return PAGE_PATHS.chapters;
    case "suggestion":
      return suggestionPath(opens.suggestionId);
    case "event":
      // One about its minutes opens those, to read.
      return opens.meetingId
        ? minutesWebHref(opens.meetingId)
        : eventWebHref(opens.eventId);
    case "task":
      return taskPagePath(opens.taskId);
    case "posting":
      return calendarPostingPath(opens.postingId);
    case "minutes":
      return minutesWebHref(opens.meetingId);
    case "tasks":
      return CALENDAR_TASKS_PATH;
    case "member":
      return memberAddress(opens.userId);
    case "join-requests":
      return JOIN_REQUESTS_PATH;
    case "profile":
      return profilePath(opens.door);
    case "service-review":
      return PAGE_PATHS.serviceReview;
    case "billing":
      return BILLING_PATH;
    case "role":
      return rolesViewAddress("role", opens.roleId);
    case "card-channel":
      return CARD_CHANNEL_PATH;
    case "bid-vote":
      return bidVoteAddress(opens.voteId);
    case "prospect":
      return prospectAddress(opens.candidateId);
    case "bounties":
      return BOUNTIES_PATH;
    case "place":
      return PLACE_PAGE[opens.place];
  }
}

/** Minutes to read, or a draft's editor. */
const MINUTES_SCREENS = ["meetings/[id]", "events/minutes"];

/**
 * The screens that are what a notice opens, each with those under it
 * (`moveScreenFor`'s names). Named by what the thing is and not read off
 * {@link destinationAddress}: an address that leads elsewhere is what the
 * recorder is there to tell.
 */
function screensOf(opens: NotificationDestination): readonly string[] {
  switch (opens.to) {
    case "chat":
      return ["chat/channel", "messages/channel"];
    case "message-request":
      // One since accepted moves on to its conversation.
      return ["messages/request", "messages/channel"];
    case "reports":
      return ["settings/chapter/chat"];
    case "school-and-council":
      return ["settings/chapter/profile"];
    case "council-chapters":
      return ["chapters"];
    case "suggestion":
      return ["suggestions/suggestion"];
    case "event":
      return opens.meetingId ? MINUTES_SCREENS : ["events/event"];
    case "task":
      return ["events/task"];
    case "posting":
      return ["events/view/posting", "events/view/whose/posting"];
    case "minutes":
      return MINUTES_SCREENS;
    case "tasks":
      return ["events/view"];
    case "member":
      return ["members/member"];
    case "join-requests":
      return ["members"];
    case "profile":
      return ["profile/open"];
    case "service-review":
      return ["service-review"];
    case "billing":
      return ["settings/chapter/billing"];
    case "role":
      return ["settings/chapter/roles"];
    case "card-channel":
      return ["settings/chapter/recruitment"];
    case "bid-vote":
      return ["rush/vote"];
    case "prospect":
      return ["rush/prospect"];
    case "bounties":
      return ["rush"];
    case "place":
      return [PLACE_SCREEN[opens.place]];
  }
}

const PLACE_SCREEN: Record<NotificationPlace, string> = {
  chat: "chat",
  messages: "messages",
  directory: "members",
  calendar: "events",
  profile: "profile",
  recruitment: "rush",
};

/** One press from another, for the recorder. */
let presses = 0;

/** Opens a pressed notification by `go`, and tells the recorder of it. */
function openPressed(
  row: Parameters<typeof notificationPromise>[0],
  opens: NotificationDestination | null,
  was: "behind" | "open",
  go: (address: string) => void,
): void {
  presses += 1;
  const press = getRecorder()?.notificationPressed(() => ({
    id: String(presses),
    was,
    ...notificationPromise(row, opens, screensOf),
  }));
  const address = opens && destinationAddress(opens);
  const to = address && new URL(address, window.location.href);
  // One that is in front already draws no other screen, nor does a card over it.
  if (to && !boxAt(address!) && placeOf(to) !== placeOf(window.location)) {
    press?.went();
  } else press?.stayed();
  if (address) go(address);
}

const placeOf = ({ pathname, search }: { pathname: string; search: string }) =>
  moveScreenFor(pathname, search).of;

/**
 * Opens a pressed system notification, the desktop app's. It doesn't read the
 * shell, so none is dropped for a place this member's hasn't.
 */
export function openEntry(
  row: NotificationRow,
  was: "behind" | "open",
  go: (address: string) => void,
): void {
  openPressed(row, notificationDestination(row), was, go);
}

const FILTER_BASE_CLASS =
  "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-label";
const FILTER_CLASSES = {
  on: "fr:font-bold fr:text-text",
  off: "fr:font-regular fr:text-text-muted fr:hover:text-text",
} as const;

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
 * A notification with nowhere to go (a report, an import) is a
 * control only while it is unread: the press reads it, its dot goes and the
 * panel stays open. Once read it is a plain row, not drawn as a door, as on
 * the phone (#6672).
 *
 * An approver's "<Name> logged 2 service hours" opens every entry waiting
 * beside the page (#7897), where it is approved.
 *
 * Not built, and named in the PR: a row that carries its own action
 * (R10Bell's Approve and Decline, in place in the panel), which needs the
 * backend brief (B0).
 */
export function Bell({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const { places } = useShellAccess();
  const list = useNotificationList({
    hasPlace: (place) => places.has(place),
    toasts: { errorToast },
  });
  const { notifications, filter, setFilter, unreadCount } = list;

  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set());
  const openPanel = (next: boolean) => {
    setOpen(next);
    if (!next) setReadHere(new Set());
  };

  const openItem = (item: NotificationItem) => {
    if (item.unread) setReadHere((keys) => new Set(keys).add(item.key));
    item.read();
    openPressed(item, item.destination, "open", (address) => {
      openPanel(false);
      onNavigate(address);
    });
  };

  const group = (label: string, items: NotificationItem[]) =>
    items.length === 0 ? null : (
      <section aria-label={label} className="fr:grid fr:grid-cols-1 fr:gap-0.5">
        <h3 className="fr:m-0 fr:px-2 fr:pt-2 fr:pb-1 fr:text-meta fr:font-semibold fr:text-text-muted">
          {label}
        </h3>
        {items.map((item) => (
          <Notification
            key={item.key}
            item={item}
            crest={SYSTEM_AVATAR_SRC}
            // A row read from here stays a button until the panel closes, so
            // the focus a keyboard press left on it isn't dropped to the page.
            onPress={
              item.unread || readHere.has(item.key) || item.destination
                ? () => openItem(item)
                : undefined
            }
          />
        ))}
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
      className="fr:max-h-dvh fr:w-notifications fr:max-w-float-room-across fr:overflow-hidden"
      trigger={
        <IconButton
          track="bell: bell name"
          label={bellName}
          quietLabel={open}
          aria-pressed={open}
          symbol="notifications"
        >
          {unreadCount > 0 ? (
            <span className="fr:absolute fr:top-1.5 fr:right-1.5 fr:rounded-full fr:outline-2 fr:outline-float">
              <UnreadDot />
            </span>
          ) : null}
        </IconButton>
      }
    >
      <div className="fr:flex fr:max-h-notifications-tall fr:min-h-0 fr:flex-col fr:p-2">
        <header className="fr:flex fr:shrink-0 fr:flex-wrap fr:items-baseline fr:gap-x-4 fr:gap-y-1 fr:px-2 fr:pt-2 fr:pb-1">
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
          <div className="fr:flex fr:whitespace-nowrap">
            <LinkButton
              label={NOTIFICATIONS_WORDS.markAllRead}
              disabled={list.readAllOff}
              onClick={list.readAll}
            />
          </div>
        </header>
        <div
          data-scroll-gutter
          className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto"
        >
          {notifications.data === undefined ? (
            notifications.isError ? (
              <div className="fr:m-2">
                <ErrorCard
                  title={NOTIFICATIONS_WORDS.failed}
                  error={notifications.error}
                  retrying={notifications.isFetching}
                  onRetry={() => void notifications.refetch()}
                />
              </div>
            ) : (
              <Skeleton label={NOTIFICATIONS_WORDS.loading}>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </Skeleton>
            )
          ) : list.nothingYet ? (
            <EmptyPlace place="notifications" />
          ) : list.nothingShown ? (
            <EmptyPlace
              place="notifications"
              line={NOTIFICATIONS_WORDS.nothingUnread}
              also={
                <Button
                  label={NOTIFICATIONS_WORDS.showAll}
                  size="small"
                  onClick={() => setFilter("all")}
                />
              }
            />
          ) : (
            <>
              {group(NOTIFICATIONS_WORDS.today, list.today)}
              {group(NOTIFICATIONS_WORDS.earlier, list.earlier)}
            </>
          )}
        </div>
      </div>
    </Popover>
  );
}
