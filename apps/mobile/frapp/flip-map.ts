import { minutesOpening, type MeetingMinutes } from "@repo/hooks";
import {
  CHAT_REPORTS_HOME,
  OLD_PHONE_SETTINGS_ROUTES,
  oldPhoneSettingsLink,
  type OldPhoneSettingsRoute,
} from "@repo/hooks/settings-old-links";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
  CHECK_IN_LINK_TOKEN_PARAM,
  COUNCIL_NOTICE_SCREENS,
  COUNCIL_CHECK_IN_PARAM,
  MINUTES_TYPE_PARAM_VALUE,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
  councilCheckInTarget,
} from "@repo/validation";
import {
  CHAT_REPORTS_SCREEN,
  FALLBACK_SCREEN_PARAM,
} from "@/lib/notifications/targets";
import {
  CHOOSE_CHAPTER_PATH,
  FOUND_FLOW_PATH,
  WELCOME_FLOW_PATH,
  joinFlowPath,
} from "./start/paths";
import {
  CALENDAR_TASKS_PATH,
  CARD_CHANNEL_PATH,
  HOME_PATH,
  PLACE_PATHS,
  RESOURCES_MINUTES_PATH,
  SCHOOL_AND_COUNCIL_PATH,
  SHELL_PATHS,
  TABS,
  albumPath,
  calendarDayPath,
  calendarPostingPath,
  channelDetailsPath,
  channelPath,
  directoryPath,
  eventPath,
  meetingMinutesPartPath,
  meetingMinutesPath,
  MEMBER_PARAM,
  memberPath,
  minutesPartPath,
  minutesPath,
  oldSettingsLinkPath,
  profilePath,
  prospectPath,
  serviceReviewPath,
  settingsPageRoute,
  taskPath,
  threadPath,
  councilCheckInPath,
} from "./shell/places";

/**
 * Where an old phone address opens since the flip (#6460): every route
 * the old app answered under `app/(app)` and `app/(auth)` before the new tree took its place, by
 * its name, with the parameters it read, as the new screen that does its
 * job. It began as the flip's inventory (#7698); since the flip it is what
 * an arrival reads, so an address the app no longer has still lands:
 *
 * - a tapped push, whose target names one of these routes
 *   (`resolveNotificationTarget` in `lib/notifications/targets.ts`, the
 *   push runtime);
 * - a link the system opens the app with (`app/+native-intent.tsx`): the
 *   app's own `frapp://event-details?id=…`, which every `.ics` file a member
 *   exported carries, a check-in code's `https://…/check-in?…`, and a
 *   dashboard address the shared table reads as one of these routes.
 *
 * An address the new tree shares with today's (`/member`, `/minutes`,
 * `/chat`) opens as today's only when it carries today's parameters;
 * otherwise it is already the new screen's, and stays as it came.
 *
 * `flip-map.spec.ts` walks every route in `LEGACY_PHONE_ROUTES` and every
 * push target and old link it can name, and holds each to a screen file.
 */

type Params = Readonly<Record<string, string | undefined>>;

/** Where an arrival opens: a path, and for a thread its channel under it. */
export interface Arrival {
  path: string;
  under?: string;
}

/** An old route as a push target or a link names it. */
export interface OldRoute {
  pathname: string;
  params?: Readonly<Record<string, string>>;
}

/** The minutes an arrival names, once read: where they open follows them. */
export type ReadMinutes = Pick<MeetingMinutes, "event_id" | "status">;

type Opener = (params: Params, minutes?: ReadMinutes) => string | Arrival;

/** A parameter's value, trimmed, or `null` for none. */
function one(params: Params, name: string): string | null {
  const value = params[name]?.trim();
  return value ? value : null;
}

/** `path` with `params` as they came: the new screen's own address. */
function asItCame(path: string, params: Params): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.append(name, value);
  }
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * Activity's arrivals (`activity` and `tasks`), as web's `/activity` goes
 * to Calendar, first match wins: a posting up for grabs opens Calendar's
 * Tasks on Whole chapter with it held (#7713); a task, its review or its
 * request for more time the task's screen, where they are reviewed and
 * decided; New task Calendar's New task; hours a member logged Settings'
 * Waiting for review, where the list opens them (`notificationPath`);
 * anything else, a feed item among them, the bare Tasks view.
 */
function activityArrival(params: Params): string {
  const posting = one(params, "posting");
  if (posting) return calendarPostingPath(posting);
  const task =
    one(params, "task") ?? one(params, "review") ?? one(params, "extension");
  if (task) return taskPath(task);
  if (one(params, "new")) return SHELL_PATHS.taskNew;
  if (one(params, "view") === "hours") return serviceReviewPath();
  return CALENDAR_TASKS_PATH;
}

/**
 * Where minutes open once read (3B12, #7290; #8046), by the rule every
 * press on minutes reads (`minutesOpening`): posted minutes on their
 * meeting's screen, the transcript on its own screen over it, a draft in
 * the one-page editor, and posted minutes with no event on their own
 * screen (#7809).
 */
export function minutesArrival(
  meetingId: string,
  screen: "minutes" | "transcript",
  minutes: ReadMinutes,
): string | null {
  const opening = minutesOpening(meetingId, minutes);
  switch (opening.kind) {
    case "editor":
      return minutesPath(meetingId);
    case "event":
      return screen === "transcript"
        ? minutesPartPath(opening.eventId, "transcript")
        : eventPath(opening.eventId);
    case "meeting":
      return screen === "transcript"
        ? meetingMinutesPartPath(meetingId, "transcript")
        : meetingMinutesPath(meetingId);
    case "today":
      return null;
  }
}

/**
 * Minutes known by their id: where they open once read, or, unread, the
 * minutes' own screen, which reads them and goes on to their meeting or
 * the editor in its own place (`MeetingMinutesScreen`, `MeetingPart`).
 */
function minutesById(screen: "minutes" | "transcript"): Opener {
  return (params, minutes) => {
    const id = one(params, "id");
    if (!id) return RESOURCES_MINUTES_PATH;
    const read = minutes ? minutesArrival(id, screen, minutes) : null;
    if (read) return read;
    return screen === "transcript"
      ? meetingMinutesPartPath(id, "transcript")
      : meetingMinutesPath(id);
  };
}

/** The parameters an old settings route's page reads (`settings-old-links`). */
const SETTINGS_READS = ["setting", "page", "module"];

/**
 * An old settings route opens its page in the new Settings (3F10, #7452),
 * as an old link to it does (`@repo/hooks/settings-old-links`). A parameter
 * the new page doesn't read (a sign-in's return) is let go, and the page
 * opens without it.
 */
function settingsScreen(route: OldPhoneSettingsRoute): Opener {
  return (params) => {
    const plain = Object.fromEntries(
      Object.entries(params).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    );
    const read = Object.fromEntries(
      Object.entries(plain).filter(([name]) => SETTINGS_READS.includes(name)),
    );
    return (
      oldSettingsLinkPath(oldPhoneSettingsLink(route, plain)) ??
      oldSettingsLinkPath(oldPhoneSettingsLink(route, read)) ??
      oldSettingsLinkPath(oldPhoneSettingsLink(route, {})) ??
      SHELL_PATHS.settings
    );
  };
}

const SETTINGS_SCREENS: Readonly<Record<string, Opener>> = Object.fromEntries(
  OLD_PHONE_SETTINGS_ROUTES.filter(
    (route) => route !== "/channel-settings",
  ).map((route) => [route, settingsScreen(route)]),
);

/** The report queue in the new Settings, where a new report's push opens. */
const REPORT_QUEUE =
  oldSettingsLinkPath({ to: "page", home: CHAT_REPORTS_HOME }) ??
  SHELL_PATHS.settings;

/** Each route of today's app under `app/(app)`, by its route. */
export const PHONE_FLIP_MAP: Readonly<Record<string, Opener>> = {
  // Tabs: Chat, Activity, Messages, You became Chat, Calendar, Messages,
  // Profile (R10Phones).
  "/": () => TABS.chat.path,
  "/activity": activityArrival,
  "/tasks": activityArrival,
  "/messages": () => TABS.messages.path,
  "/you": () => TABS.profile.path,
  "/arrange-channels": (params) =>
    asItCame(SHELL_PATHS.arrangeChannels, params),
  "/ask": (params) => asItCame(SHELL_PATHS.ask, params),
  // No day view (Schedule, Month, Tasks): Calendar on that day.
  "/calendar-day": (params) => {
    const day = one(params, "day");
    return day && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? calendarDayPath(day)
      : PLACE_PATHS.calendar;
  },
  // A channel's settings are its details, where whoever may manage
  // channels changes it (#7833, #7899). Today's `focus=description` is a
  // one-shot mark only today's channel start minted: dropped.
  "/channel-settings": (params) => {
    const channelId = one(params, "channelId");
    return channelId ? channelDetailsPath(channelId) : TABS.chat.path;
  },
  ...SETTINGS_SCREENS,
  // A thread opens over its channel: the push names both (#4054).
  "/chat-thread": (params) => {
    const channelId = one(params, "channelId");
    if (!channelId) return TABS.chat.path;
    const rootId = one(params, "threadRootId");
    if (rootId) {
      return {
        path: threadPath(
          channelId,
          rootId,
          one(params, "focusMessageId") ?? undefined,
        ),
        under: channelPath(channelId),
      };
    }
    return channelPath(channelId, one(params, "focusMessageId") ?? undefined);
  },
  // Today's chat link (`frapp://chat?channel=…&message=…`); the bare
  // address is the Chat tab's own.
  "/chat": (params) => {
    const channelId = one(params, CHAT_LINK_CHANNEL_PARAM);
    if (!channelId) return TABS.chat.path;
    return channelPath(
      channelId,
      one(params, CHAT_LINK_MESSAGE_PARAM) ?? undefined,
    );
  },
  // A council event's code checks its scanner in (#8909). A chapter's own
  // member check-in and its codes are cut: the organizer takes attendance on
  // the event's page (Paul, 2026-11-30).
  "/check-in": (params) => {
    const scan = councilCheckInTarget(
      one(params, COUNCIL_CHECK_IN_PARAM),
      one(params, CHECK_IN_LINK_TOKEN_PARAM),
    );
    if (scan) return councilCheckInPath(scan.eventId, scan.token);
    const event = one(params, "event") ?? one(params, "eventId");
    return event ? eventPath(event) : TABS.calendar.path;
  },
  // Take attendance is the event's People (Paul, 2026-12-14).
  "/host-check-in": (params) => {
    const event = one(params, "eventId");
    return event ? eventPath(event, { tab: "people" }) : TABS.calendar.path;
  },
  // The Directory, on Invited, or with a member's card open over it.
  "/directory": (params) => {
    const member = one(params, MEMBER_PARAM);
    if (member) return memberPath(member);
    return directoryPath(
      one(params, "list") === "invited" ? "invited" : undefined,
    );
  },
  // Documents, bare or on its Minutes view (3C13, #7305).
  "/documents": (params) =>
    one(params, "type") === MINUTES_TYPE_PARAM_VALUE
      ? RESOURCES_MINUTES_PATH
      : PLACE_PATHS.resources,
  "/event-details": (params) => {
    const event = one(params, "id");
    if (!event) return TABS.calendar.path;
    return eventPath(event, { excuse: one(params, "excuse") === "1" });
  },
  // An events push naming no event, and web's `/events` and its Tasks view.
  "/events": (params) =>
    one(params, "view") === "tasks"
      ? CALENDAR_TASKS_PATH
      : PLACE_PATHS.calendar,
  // The welcome, which asks for a name where one was never given.
  "/finish-profile": () => WELCOME_FLOW_PATH,
  "/invite": () => directoryPath("invited"),
  // Before 2026-12-17 the phone had a member page of its own here,
  // `/member?member=`; its links now open their card on the Directory.
  "/member": (params) => {
    const userId = one(params, "userId") ?? one(params, "member");
    return userId ? memberPath(userId) : PLACE_PATHS.directory;
  },
  "/member-field": () =>
    settingsPageRoute({ id: "members" }, { view: "fields" }),
  "/member-fields": () =>
    settingsPageRoute({ id: "members" }, { view: "fields" }),
  // Minutes are tabs on the meeting's event page (R7Phones), read first.
  "/minutes-details": minutesById("minutes"),
  "/minutes-transcript": minutesById("transcript"),
  // Today's Minutes list; `?id=` is the new one-page editor's own address.
  "/minutes": (params) => {
    const id = one(params, "id");
    return id ? minutesPath(id) : RESOURCES_MINUTES_PATH;
  },
  "/minutes-series": () => RESOURCES_MINUTES_PATH,
  // A new report's push opens the report queue (3F10, #7452).
  // A council's link opens where it stands (#8916).
  "/notifications": (params) => {
    switch (one(params, FALLBACK_SCREEN_PARAM)) {
      case CHAT_REPORTS_SCREEN:
        return REPORT_QUEUE;
      case COUNCIL_NOTICE_SCREENS.chapter:
        return SCHOOL_AND_COUNCIL_PATH;
      case COUNCIL_NOTICE_SCREENS.council:
        return SHELL_PATHS.councilChapters;
      // The sign-ups card's channel to pick again (#8526).
      case RUSH_SETTINGS_NOTIFICATION_SCREEN:
        return CARD_CHANNEL_PATH;
      default:
        return SHELL_PATHS.notifications;
    }
  },
  // Photos and one album (3H, #7694); today's album takes the same `id`.
  "/photo-album": (params) => {
    const id = one(params, "id");
    return id
      ? albumPath(id, { add: one(params, "add") === "1" })
      : PLACE_PATHS.photos;
  },
  "/photos": () => PLACE_PATHS.photos,
  // Points, Service hours and Study are your Profile's tabs (3D7, #7439).
  "/points": () => profilePath("points"),
  "/role-tier": (params) =>
    settingsPageRoute(
      { id: "roles" },
      { view: "tier", item: one(params, "tierId") ?? undefined },
    ),
  "/role": (params) =>
    settingsPageRoute(
      { id: "roles" },
      { view: "role", item: one(params, "roleId") ?? undefined },
    ),
  "/rush-prospect": (params) => {
    const id = one(params, "candidateId");
    return id ? prospectPath(id) : PLACE_PATHS.recruitment;
  },
  "/rush": () => PLACE_PATHS.recruitment,
  // Search is in the bar, over every tab (#9140).
  "/search": () => HOME_PATH,
  "/service-hours": () => profilePath("service"),
  "/study": () => profilePath("study"),
  // The suggestions push names the minutes its tasks came from (#7811):
  // those minutes, where they open once read; else Calendar's Tasks, whose
  // Suggested and This time last year list them (#7460).
  "/suggested-tasks": (params, minutes) => {
    const id = one(params, "meetingId");
    const read = id && minutes ? minutesArrival(id, "minutes", minutes) : null;
    return read ?? CALENDAR_TASKS_PATH;
  },
  // A posting up for grabs (#7713), else the task's own screen.
  "/task-details": (params) => {
    const posting = one(params, "posting");
    if (posting) return calendarPostingPath(posting);
    const task = one(params, "id");
    return task ? taskPath(task) : CALENDAR_TASKS_PATH;
  },
  "/whats-new": () => SHELL_PATHS.whatsNew,
};

/**
 * Each route of today's app under `app/(auth)` (Cutover 4.6, #6564). The
 * new screens took sign-in's, the Terms prompt's, joining's and the
 * welcome's addresses; the ones below had other names, or have no screen now.
 */
export const AUTH_FLIP_MAP: Readonly<Record<string, Opener>> = {
  // An invite for a member: its own house, which offers Open or Join (#4341).
  "/join-another": (params) => joinFlowPath(one(params, "token")),
  "/chapter-picker": () => CHOOSE_CHAPTER_PATH,
  "/create-chapter": () => FOUND_FLOW_PATH,
  // What it said is a card over the composer (`chat/signed-in-card.tsx`).
  "/welcome-back": () => HOME_PATH,
};

/**
 * The routes today's app answered at the flip (#6460), as their files
 * named them, for `flip-map.spec.ts` to hold the tables to: the files are
 * gone, so this list is the inventory. The new tree took some of these
 * addresses (`/directory`, `/member`); the tables say how today's
 * parameters open there.
 */
export const LEGACY_PHONE_ROUTES: readonly string[] = [
  "/",
  "/activity",
  "/messages",
  "/you",
  "/arrange-channels",
  "/ask",
  "/calendar-day",
  "/channel-settings",
  "/chapter-ai",
  "/chapter-identity",
  "/chapter-logs",
  "/chapter-mark",
  "/chapter-privacy",
  "/chapter-roles",
  "/chapter-settings",
  "/chapter-type",
  "/chapter-vocabulary",
  "/chat-thread",
  "/chat",
  "/check-in",
  "/directory",
  "/documents",
  "/event-details",
  "/events",
  "/finish-profile",
  "/host-check-in",
  "/invite",
  "/member-field",
  "/member-fields",
  "/member",
  "/minutes-details",
  "/minutes-series",
  "/minutes-transcript",
  "/minutes",
  "/module-settings",
  "/notifications",
  "/photo-album",
  "/photos",
  "/points",
  "/preferences",
  "/role-tier",
  "/role",
  "/rush-prospect",
  "/rush",
  "/search",
  "/service-hours",
  "/study",
  "/suggested-tasks",
  "/task-details",
  "/tasks",
  "/whats-new",
];

/**
 * Today's `app/(auth)` routes at the flip, as `LEGACY_PHONE_ROUTES`, and
 * Welcome back, which went on 2026-12-23.
 */
export const LEGACY_AUTH_ROUTES: readonly string[] = [
  "/chapter-picker",
  "/create-chapter",
  "/join-another",
  "/join",
  "/sign-in",
  "/terms",
  "/welcome",
  "/welcome-back",
];

/** Whether `pathname` is an old route the tables open somewhere. */
export function isOldRoute(pathname: string): boolean {
  return (
    Object.hasOwn(PHONE_FLIP_MAP, pathname) ||
    Object.hasOwn(AUTH_FLIP_MAP, pathname)
  );
}

/**
 * Where an old route opens now, or `null` for a route these tables don't
 * name (a new screen's own address, which opens as it is). `minutes` are
 * the minutes the route names, once read (the push runtime reads them
 * first): without them, minutes open on their own screen, which reads them.
 */
export function arrivalOf(
  route: OldRoute,
  minutes?: ReadMinutes,
): Arrival | null {
  const opener =
    (Object.hasOwn(PHONE_FLIP_MAP, route.pathname)
      ? PHONE_FLIP_MAP[route.pathname]
      : undefined) ??
    (Object.hasOwn(AUTH_FLIP_MAP, route.pathname)
      ? AUTH_FLIP_MAP[route.pathname]
      : undefined);
  if (!opener) return null;
  const opened = opener(route.params ?? {}, minutes);
  return typeof opened === "string" ? { path: opened } : opened;
}

/** The minutes an old route names, for the push runtime to read first. */
export function minutesIdOf(route: OldRoute): string | null {
  const params = route.params ?? {};
  if (route.pathname === "/suggested-tasks") return one(params, "meetingId");
  if (
    route.pathname === "/minutes-details" ||
    route.pathname === "/minutes-transcript"
  ) {
    return one(params, "id");
  }
  return null;
}
