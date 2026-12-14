import {
  OLD_PHONE_SETTINGS_ROUTES,
  oldPhoneSettingsLink,
  type OldPhoneSettingsRoute,
} from "@repo/hooks/settings-old-links";
import { WELCOME_FLOW_PATH } from "./onboarding/join/join-paths";
import {
  CALENDAR_TASKS_PATH,
  PLACE_PATHS,
  RESOURCES_MINUTES_PATH,
  SHELL_PATHS,
  TABS,
  directoryPath,
  oldSettingsLinkPath,
  profilePath,
  settingsPageRoute,
} from "./shell/places";

/**
 * Where each of today's phone screens goes at the flip (cutover 3H step 6,
 * #7698; `spec/ui/cutover.md` § The flip PR), as web's
 * `apps/web/frapp/flip-map.ts`. One entry per screen under `app/(app)`
 * outside the new tree, by its route (`(tabs)/index` is `/`):
 *
 * - `opens`: the new tree's screen that takes over the old one's job,
 *   always a `/x` route. The phone has no redirect table: the flip PR
 *   (#6460) wires each old name to its target, or retires the name where
 *   nothing names it any more.
 * - `building`: that screen isn't in the new tree yet. `issue` builds it,
 *   and `then` is where it goes once built, when that is known.
 *
 * `carries` names a parameter of today's screen the target reads under
 * another name, and `owes` what today's screen still answers that the
 * target can't open, with the issue that gives it a home.
 *
 * The flip can't land while `STILL_BUILDING` or `STILL_OWED` lists anything.
 * `flip-map.spec.ts` walks the route files and holds every target to a
 * screen of the new tree. Data only: nothing navigates from this file
 * before the flip.
 */
export type FlipEntry =
  | {
      kind: "opens";
      to: string;
      why?: string;
      /** Today's parameter that becomes the target's (`roleId` to `item`). */
      carries?: Readonly<Record<string, string>>;
      /** What today's screen still answers that the target can't, by issue. */
      owes?: Readonly<Record<string, number>>;
    }
  | { kind: "building"; issue: number; waits: string; then?: string };

function opens(
  to: string,
  extra:
    Omit<Extract<FlipEntry, { kind: "opens" }>, "kind" | "to"> | string = {},
): FlipEntry {
  const more = typeof extra === "string" ? { why: extra } : extra;
  return { kind: "opens", to, ...more };
}


/**
 * Where an old settings screen opens in the new Settings, as an old link to
 * it does (`@repo/hooks/settings-old-links`, the link hand-off). One the new
 * Settings still leaves on today's screen has no target, which the spec
 * fails on: such an entry is `building`.
 */
function settingsScreen(route: OldPhoneSettingsRoute): FlipEntry {
  return opens(oldSettingsLinkPath(oldPhoneSettingsLink(route, {})) ?? "");
}


const SETTINGS_SCREENS = Object.fromEntries(
  OLD_PHONE_SETTINGS_ROUTES.filter(
    (route) => route !== "/channel-settings",
  ).map((route) => [route, settingsScreen(route)]),
);

/** Each screen under `app/(app)` outside `(frapp)`, by its route. */
export const PHONE_FLIP_MAP: Readonly<Record<string, FlipEntry>> = {
  // Tabs: Chat, Activity, Messages, You become Chat, Calendar, Messages,
  // Profile (R10Phones).
  "/": opens(TABS.chat.path),
  // As `activityHandoff` in `lib/links/link-arrival.ts` (#7713): a posting
  // opens Calendar's Tasks with its Up for grabs row picked out
  // (`calendarPostingPath`), a feed item the Tasks view, and New task
  // Calendar's New task (`SHELL_PATHS.taskNew`).
  "/activity": opens(CALENDAR_TASKS_PATH, {
    why: "Activity's job is Calendar's Tasks",
  }),
  "/messages": opens(TABS.messages.path),
  "/you": opens(TABS.profile.path),
  "/arrange-channels": opens(SHELL_PATHS.arrangeChannels),
  "/ask": opens(SHELL_PATHS.ask),
  // No day view (Schedule, Month, Tasks): Calendar on that day.
  "/calendar-day": opens(TABS.calendar.path),
  "/channel-settings": {
    kind: "building",
    issue: 6450,
    waits:
      "a channel's own settings opened from the channel; the new tree " +
      "still pushes today's screen",
  },
  ...SETTINGS_SCREENS,
  "/chat-thread": opens(SHELL_PATHS.thread),
  "/chat": opens(SHELL_PATHS.channel),
  // Member check-in and its codes are cut: the organizer takes attendance
  // on the event's page (Paul, 2026-11-30).
  "/check-in": opens(SHELL_PATHS.event, "self check-in is cut"),
  "/host-check-in": opens(SHELL_PATHS.attendance, "Take attendance"),
  "/directory": opens(PLACE_PATHS.directory),
  "/documents": opens(PLACE_PATHS.resources),
  // Dues is Later (Paul, 2026-11-30): the screen is deleted at the flip and
  // rebuilt in the new look when dues returns; an old link lands on Profile.
  "/dues": opens(TABS.profile.path, "dues is Later: deleted at the flip"),
  "/event-details": opens(SHELL_PATHS.event),
  "/events": opens(TABS.calendar.path),
  // The welcome's Your room (Cutover 4.2, #6560): the name, the photo and
  // the class, where joining now asks them.
  "/finish-profile": opens(WELCOME_FLOW_PATH, "the welcome's Your room"),
  "/invite": opens(directoryPath("invited"), "the Invited list"),
  "/member": opens(SHELL_PATHS.member),
  "/member-field": opens(
    settingsPageRoute({ id: "members" }, { view: "fields" }),
  ),
  "/member-fields": opens(
    settingsPageRoute({ id: "members" }, { view: "fields" }),
  ),
  // Minutes are tabs on the meeting's event page (R7Phones).
  "/minutes-details": opens(SHELL_PATHS.event),
  "/minutes-transcript": opens(SHELL_PATHS.event),
  "/minutes": opens(RESOURCES_MINUTES_PATH),
  "/minutes-series": opens(RESOURCES_MINUTES_PATH, "folded into Minutes"),
  "/notifications": opens(SHELL_PATHS.notifications),
  "/photo-album": {
    kind: "building",
    issue: 7694,
    waits: "an album on the chapter's page",
  },
  "/photos": {
    kind: "building",
    issue: 7694,
    waits: "Photos and albums on the chapter's page",
  },
  // Points, Service hours and Study are your Profile's tabs (3D7, #7439).
  "/points": opens(profilePath("points")),
  "/role-tier": opens(settingsPageRoute({ id: "roles" }, { view: "tier" }), {
    carries: { tierId: "item" },
  }),
  "/role": opens(settingsPageRoute({ id: "roles" }, { view: "role" }), {
    carries: { roleId: "item" },
  }),
  "/rush-prospect": opens(SHELL_PATHS.prospect),
  "/rush": opens(PLACE_PATHS.recruitment),
  "/search": opens(SHELL_PATHS.search),
  "/service-hours": opens(profilePath("service")),
  "/study": opens(profilePath("study")),
  // Today's target for the suggestions push drops the minutes it names, so
  // the list opens Calendar's Tasks, whose Suggested section lists each
  // minutes with tasks waiting and opens its event's card (#7460). Last
  // year's suggestions, also listed here today, have no new home yet (#7811).
  "/suggested-tasks": opens(CALENDAR_TASKS_PATH, {
    why: "Calendar's Tasks lists the minutes whose suggestions wait",
    owes: { lastYear: 7811 },
  }),
  "/task-details": opens(SHELL_PATHS.task),
  "/tasks": opens(CALENDAR_TASKS_PATH),
  "/whats-new": opens(SHELL_PATHS.whatsNew),
};

/**
 * Today's screens whose new home isn't built yet, each with its issue. The
 * flip PR's check is that this is empty.
 */
export const STILL_BUILDING: readonly string[] = Object.entries(PHONE_FLIP_MAP)
  .filter(([, entry]) => entry.kind === "building")
  .map(([route]) => route);

/**
 * What today's screens still answer that the new tree can't open, as
 * `route?key`, each with its issue. The flip PR's check is that this is
 * empty too.
 */
export const STILL_OWED: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(PHONE_FLIP_MAP).flatMap(([route, entry]) =>
    entry.kind === "opens"
      ? Object.entries(entry.owes ?? {}).map(([key, issue]) => [
          `${route}?${key}`,
          issue,
        ])
      : [],
  ),
);
