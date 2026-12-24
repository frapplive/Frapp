"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import {
  notificationBadgeLook,
  notificationDestination,
  notificationNoticeGlyph,
  notificationPromise,
  titleAroundName,
  type NotificationBadgeGlyph,
  type NotificationDestination,
  type NotificationKind,
  type NotificationNoticeGlyph,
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
  SUGGESTION_WORDS,
  eventWebHref,
  minutesWebHref,
  notificationsLabel,
  suggestionPath,
} from "@repo/validation";
import { getRecorder } from "@repo/observability/identified-posthog";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { FrappFace } from "../suggestions/parts";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { Popover } from "../ui/popover";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import { countLabel, UnreadDot } from "./count";
import { moveScreenFor } from "./move-screen";
import {
  CHAT_PATH,
  INVITED_PATH,
  PAGE_PATHS,
  PLACE_PATHS,
  bidVoteAddress,
  memberAddress,
  profilePath,
  prospectAddress,
} from "./pages";
import { useShellAccess } from "./use-shell-access";
import {
  CALENDAR_TASKS_PATH,
  calendarPostingPath,
  taskPagePath,
} from "../tasks/task-paths";
import {
  CHAT_REPORTS_HOME,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import {
  serviceReviewWebPath,
  settingsPageById,
  settingsPagePath,
} from "@repo/hooks/settings-pages";
import { S, type SymbolIcon } from "../ui/symbol";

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
    case "reports":
      return REPORT_QUEUE_PATH;
    case "school-and-council":
      return SCHOOL_AND_COUNCIL_PATH;
    case "council-chapters":
      return PAGE_PATHS.chapters;
    case "suggestion":
      return suggestionPath(opens.suggestionId);
    case "event":
      return eventWebHref(opens.eventId);
    case "task":
      return taskPagePath(opens.taskId);
    case "posting":
      return calendarPostingPath(opens.postingId);
    case "minutes":
      // The minutes' own address, which hands them to their event's page or
      // their own (#7809).
      return minutesWebHref(opens.meetingId);
    case "tasks":
      return CALENDAR_TASKS_PATH;
    case "member":
      return memberAddress(opens.userId);
    case "invited":
      return INVITED_PATH;
    case "profile":
      return profilePath(opens.door);
    case "service-review":
      return serviceReviewWebPath();
    case "billing":
      return BILLING_PATH;
    case "card-channel":
      return CARD_CHANNEL_PATH;
    case "bid-vote":
      return bidVoteAddress(opens.voteId);
    case "prospect":
      return prospectAddress(opens.candidateId);
    case "place":
      return PLACE_PAGE[opens.place];
  }
}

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
    case "reports":
      return ["settings/chapter/chat"];
    case "school-and-council":
      return ["settings/chapter/profile"];
    case "council-chapters":
      return ["chapters"];
    case "suggestion":
      return ["suggestions/suggestion"];
    case "event":
      return ["events/event"];
    case "task":
      return ["events/task"];
    case "posting":
      return ["events/view/posting", "events/view/whose/posting"];
    case "minutes":
      // Their event's page, their own, or a draft's editor.
      return ["events/event", "events/meeting", "events/minutes"];
    case "tasks":
      return ["events/view"];
    case "member":
      return ["members/member"];
    case "invited":
      return ["members/tab"];
    case "profile":
      return ["profile/open"];
    case "service-review":
      return ["settings/chapter/points"];
    case "billing":
      return ["settings/chapter/billing"];
    case "card-channel":
      return ["settings/chapter/recruitment"];
    case "bid-vote":
      return ["rush/vote"];
    case "prospect":
      return ["rush/prospect"];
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
  // One that is in front already draws no other screen.
  if (to && placeOf(to) !== placeOf(window.location)) press?.went();
  else press?.stayed();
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

/**
 * Web's symbol for each glyph a notice can wear
 * (`notificationNoticeGlyph` in `@repo/hooks`): the shared rule says which
 * glyph a kind wears, and this says how the new tree draws it, the same
 * meanings as the phone's `NOTICE_SYMBOLS`, so a new glyph fails the type
 * check until it has a symbol. Frapp's own notice wears its mark instead.
 */
const NOTICE_SYMBOLS: Record<
  Exclude<NotificationNoticeGlyph, "frapp">,
  SymbolIcon
> = {
  tasks: S.done,
  events: S.calendar,
  billing: S.billing,
  points: S.points,
  service: S.hours,
  reports: S.poll,
  folder: S.folder,
  activity: S.activity,
  announcement: S.announcement,
  vote: S.vote,
  recruitment: S.recruitment,
  council: S.council,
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
 * A notification with nowhere to go (a report, an import) is a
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
      <section aria-label={label} className="fr:grid fr:gap-0.5">
        <h3 className="fr:m-0 fr:px-2 fr:pt-2 fr:pb-1 fr:text-meta fr:font-semibold fr:text-text-muted">
          {label}
        </h3>
        {items.map((item) => {
          const { unread, person, title, body, time } = item;
          const glyph = notificationNoticeGlyph(item.kind);
          const fromFrapp = glyph === "frapp";
          const around = titleAroundName(
            title,
            fromFrapp ? SUGGESTION_WORDS.frapp : (person?.name ?? null),
          );
          const Symbol = fromFrapp ? null : NOTICE_SYMBOLS[glyph];
          // A row read from here stays a button until the panel closes, so
          // the focus a keyboard press left on it isn't dropped to the page.
          const pressable =
            unread || readHere.has(item.key) || item.destination !== null;
          const content = (
            <>
              <span className="fr:sr-only">{`${item.kindLabel}, `}</span>
              <span className="fr:flex fr:w-2 fr:shrink-0 fr:justify-center fr:pt-3.5">
                {unread ? <UnreadDot /> : null}
              </span>
              {/* The title names the person; the face only draws them. */}
              <span aria-hidden="true" className="fr:contents">
                {person ? (
                  <Face
                    name={person.name}
                    src={person.src}
                    tint={person.tint}
                    size="medium"
                    badge={kindBadge(item.kind)}
                  />
                ) : Symbol ? (
                  <Face name={null} shape="notice" size="medium">
                    <Symbol aria-hidden="true" className="fr:size-icon-small" />
                  </Face>
                ) : (
                  <FrappFace size="medium" />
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
                {body ? (
                  <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                    <EmojiText text={body} />
                  </span>
                ) : null}
                {unread ? <span className="fr:sr-only">Unread</span> : null}
              </span>
              {time ? (
                <span className="fr:shrink-0 fr:pt-0.5 fr:text-small fr:text-text-faint">
                  {time}
                </span>
              ) : null}
            </>
          );
          return pressable ? (
            <button
              key={item.key}
              type="button"
              onClick={() => openItem(item)}
              aria-label={item.label}
              className={cn(
                NOTIFICATION_ROW_CLASS,
                NOTIFICATION_CONTROL_CLASS,
                FOCUS_CLASS,
              )}
            >
              {content}
            </button>
          ) : (
            <div key={item.key} className={NOTIFICATION_ROW_CLASS}>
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
          track="bell: bell name"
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
            disabled={list.readAllOff}
            onClick={list.readAll}
            className="fr:whitespace-nowrap fr:disabled:cursor-default fr:disabled:text-text-off fr:disabled:no-underline"
          >
            {NOTIFICATIONS_WORDS.markAllRead}
          </LinkButton>
        </header>
        <div
          data-scroll-gutter
          className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto"
        >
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
          ) : list.nothingYet ? (
            <div className="fr:grid fr:justify-items-center fr:gap-1 fr:px-4 fr:py-8 fr:text-center">
              <p className="fr:m-0 fr:text-body fr:font-semibold">
                {NOTIFICATIONS_WORDS.nothingYet}
              </p>
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {NOTIFICATIONS_WORDS.nothingYetLine}
              </p>
            </div>
          ) : list.nothingShown ? (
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
              {group(NOTIFICATIONS_WORDS.today, list.today)}
              {group(NOTIFICATIONS_WORDS.earlier, list.earlier)}
            </>
          )}
        </div>
      </div>
    </Popover>
  );
}
