import { OLD_PHONE_SETTINGS_ROUTES } from "@repo/hooks/settings-old-links";
import type { NotificationTarget } from "@/lib/notifications/targets";
import { MINUTES_TYPE_PARAM_VALUE } from "@repo/validation";
import {
  CALENDAR_TASKS_PATH,
  PLACE_PATHS,
  RESOURCES_MINUTES_PATH,
  SHELL_PATHS,
  calendarDayPath,
  calendarPostingPath,
  eventPath,
  taskPath,
} from "@/frapp/shell/places";

/**
 * Old event and check-in links land on the new event page once the account's
 * preview switch has answered on (#7412; `spec/behavior/events.md`
 * § Event page). The marks here are plain functions, so `+native-intent`
 * reads them without React; the hand-off itself is `link-handoff.ts`.
 *
 * Only an arrival from outside the app hands off: a link the system opened
 * the app with (`app/+native-intent.tsx`), a tapped push
 * (`lib/notifications/use-push-runtime.ts`) and a check-in link kept across
 * sign-in (`app/(auth)/_layout.tsx`). Each adds {@link LINK_ARRIVAL_PARAM},
 * and today's own pushes (Calendar, Activity, a chat card, the in-app
 * notification list) never carry it, so an officer in today's app keeps
 * today's editor and Host check-in.
 */
export const LINK_ARRIVAL_PARAM = "from";
export const LINK_ARRIVAL_VALUE = "link";

/**
 * Today's routes an arrival from outside can hand off. `lib/routes.spec.ts`
 * doesn't read an array, so `link-arrival.spec.ts` checks each against the
 * route files. The Calendar family's (3A10, #7009): an event, a check-in
 * code, a host's code screen, a task, a day, Activity (a task, its review
 * or its request for more time, and the bare tab) and Events. `/tasks`
 * only passes its link on to Activity, the mark with it.
 */
export const HANDED_OFF_PATHNAMES: readonly string[] = [
  "/check-in",
  "/event-details",
  "/host-check-in",
  "/task-details",
  "/calendar-day",
  "/activity",
  "/tasks",
  "/events",
  // Settings' (3F10, #7452): today's settings routes, each to its page in
  // the new Settings, and the notification list, for a new report's push
  // (`settings-handoff.tsx`). One channel's settings stays today's.
  ...OLD_PHONE_SETTINGS_ROUTES.filter((route) => route !== "/channel-settings"),
  "/notifications",
  // Resources' (3C13, #7305): today's Documents (bare, or on its Minutes
  // view, `type=minutes`) and the Minutes list's old route, which forwards
  // to Documents on Minutes with the mark (`app/(app)/minutes.tsx`).
  "/documents",
  "/minutes",
  // Minutes (3B12, #7290): "Minutes posted" and the minutes' reminders
  // push today's minutes screen, which hands them to their meeting's
  // screen, its transcript or the editor (`useMinutesLinkHandoff`).
  "/minutes-details",
  "/minutes-transcript",
];

/** The routes' last segments, as a link's path or host names them. */
const HANDED_OFF_NAMES = HANDED_OFF_PATHNAMES.map((path) => path.slice(1));

/**
 * The route a system path names, whatever form it came in: a phone path
 * (`/event-details?id=…`), an https dashboard link
 * (`https://app.frapp.live/check-in?…`), the app's scheme
 * (`frapp://check-in?…`, where the route sits in the host's place) or
 * Expo Go's (`exp://host/--/check-in?…`).
 */
function routeNameOf(base: string): string | null {
  const withoutScheme = base.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const last = withoutScheme.replace(/\/+$/, "").split("/").pop() ?? "";
  if (!HANDED_OFF_NAMES.includes(last)) return null;
  // A dashboard link has been turned into its phone path already
  // (`systemPathForWebLink`), so an https link still here is one the phone
  // claims as it is (`/check-in`) or another site's, whose `/events` or
  // `/activity` is nothing of ours.
  if (/^https?:\/\//i.test(base) && !WEB_CLAIMED_NAMES.includes(last)) {
    return null;
  }
  return last;
}

/** The routes an https link names as it came, before the Calendar family's. */
const WEB_CLAIMED_NAMES = ["check-in", "event-details"];

/**
 * `path` with the link mark added when it names a route that can hand off,
 * otherwise unchanged. Never throws: `+native-intent` runs it on every
 * incoming URL.
 */
export function markLinkArrival(path: string): string {
  const hashAt = path.indexOf("#");
  const beforeHash = hashAt === -1 ? path : path.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : path.slice(hashAt);
  const queryAt = beforeHash.indexOf("?");
  const base = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
  if (!routeNameOf(base)) return path;
  const params = new URLSearchParams(query);
  if (params.getAll(LINK_ARRIVAL_PARAM).join() === LINK_ARRIVAL_VALUE) {
    return path;
  }
  const mark = `${LINK_ARRIVAL_PARAM}=${LINK_ARRIVAL_VALUE}`;
  if (!params.has(LINK_ARRIVAL_PARAM)) {
    // Appended to the query as it came, so a code in it is sent untouched.
    return `${base}?${query ? `${query}&` : ""}${mark}${hash}`;
  }
  // One mark in place of a `from` already there: a second one beside it
  // would reach the route as a list, which it reads by its first.
  params.set(LINK_ARRIVAL_PARAM, LINK_ARRIVAL_VALUE);
  return `${base}?${params.toString()}${hash}`;
}

/** A tapped push's target with the link mark, when its route can hand off. */
export function markTargetArrival(
  target: NotificationTarget,
): NotificationTarget {
  if (!HANDED_OFF_PATHNAMES.includes(target.pathname)) return target;
  // The bare fallback (a push this build can't place) stays unmarked: the
  // push runtime leaves the member where they are for it, rather than
  // stacking the list. Only a fallback carrying its screen (a new report's,
  // `?screen=chat_reports`) is a hand-off.
  if (target.pathname === "/notifications" && !target.params) return target;
  return {
    ...target,
    params: { ...target.params, [LINK_ARRIVAL_PARAM]: LINK_ARRIVAL_VALUE },
  };
}

/** Whether a screen's params say it was opened from outside the app. */
export function arrivedByLink(raw: string | string[] | undefined): boolean {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === LINK_ARRIVAL_VALUE;
}

/**
 * What a legacy route hands an arrival to: the new tree's path, and the
 * thing the new page will read, which must read in the active chapter
 * before the hand-off (`useLinkHandoff`). `null` keeps today's screen.
 */
export type HandoffSubject = { event: string } | { task: string } | null;
export interface Handoff {
  path: string;
  subject: HandoffSubject;
}

type RouteParam = string | string[] | null | undefined;
const one = (raw: RouteParam): string | null => {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return value ? value : null;
};

/**
 * Activity's arrivals (`(tabs)/activity.tsx`), as web's `/activity` goes to
 * Calendar (`frapp/preview.js`), first match wins: a posting up for grabs
 * opens Calendar's Tasks on Whole chapter with it held (#7713); a task, its
 * review or its request for more time the task's screen, where the new
 * Frapp reviews and decides them; New task Calendar's New task; anything
 * else, a feed item among them, the bare Tasks view.
 */
export function activityHandoff(params: {
  task?: RouteParam;
  review?: RouteParam;
  extension?: RouteParam;
  posting?: RouteParam;
  item?: RouteParam;
  new?: RouteParam;
}): Handoff {
  // A posting first, as web's `/activity` rules take it (`preview.js`).
  const posting = postingHandoff(params.posting);
  if (posting) return posting;
  const task = taskHandoff(params.task ?? params.review ?? params.extension);
  if (task) return task;
  if (one(params.new)) return { path: SHELL_PATHS.taskNew, subject: null };
  return { path: CALENDAR_TASKS_PATH, subject: null };
}

/**
 * A posting up for grabs by its id (Activity's `posting=`, `task-details`'
 * `posting=`, #7713): Calendar's Tasks on Whole chapter, where Up for grabs
 * lists it, held. The posting isn't read first: one already claimed or
 * closed is simply not in the list, and nothing is held.
 */
export function postingHandoff(postingId: RouteParam): Handoff | null {
  const id = one(postingId);
  return id ? { path: calendarPostingPath(id), subject: null } : null;
}

/**
 * A day's arrival (`calendar-day.tsx`, web's `/events?day=`): Calendar on
 * that day. A day that doesn't read as one opens Calendar as it is.
 */
export function calendarDayHandoff(day: RouteParam): Handoff {
  const value = one(day);
  return {
    path:
      value && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? calendarDayPath(value)
        : PLACE_PATHS.calendar,
    subject: null,
  };
}

/** A task's own route by its id (`task-details`): the task's screen. */
export function taskHandoff(taskId: RouteParam): Handoff | null {
  const id = one(taskId);
  return id ? { path: taskPath(id), subject: { task: id } } : null;
}

/** An event's own route by its id (`event-details`, `host-check-in`). */
export function eventHandoff(
  eventId: RouteParam,
  options?: { excuse?: boolean },
): Handoff | null {
  const id = one(eventId);
  return id ? { path: eventPath(id, options), subject: { event: id } } : null;
}

/**
 * Documents' arrivals (`documents.tsx`, web's `/documents` and
 * `/documents?type=minutes`; 3C13, #7305): the new Resources, standing in
 * the Minutes folder when the link named today's Minutes view, where every
 * series is one dated list. Any other type opens the top, as on web.
 */
export function documentsHandoff(type: RouteParam): Handoff {
  return {
    path:
      one(type) === MINUTES_TYPE_PARAM_VALUE
        ? RESOURCES_MINUTES_PATH
        : PLACE_PATHS.resources,
    subject: null,
  };
}

/**
 * Events' arrivals (`events.tsx`: an events push naming no event, web's
 * `/events` and its Tasks view): Calendar, on Tasks when the link asked.
 */
export function eventsHandoff(view: RouteParam): Handoff {
  return {
    path: one(view) === "tasks" ? CALENDAR_TASKS_PATH : PLACE_PATHS.calendar,
    subject: null,
  };
}
