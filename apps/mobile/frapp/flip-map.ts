import {
  OLD_PHONE_SETTINGS_ROUTES,
  oldPhoneSettingsLink,
  type OldPhoneSettingsRoute,
} from "@repo/hooks/settings-old-links";
import {
  CALENDAR_TASKS_PATH,
  PLACE_PATHS,
  RESOURCES_MINUTES_PATH,
  SHELL_PATHS,
  TABS,
  directoryPath,
  oldSettingsLinkPath,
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
 * The flip can't land while `STILL_BUILDING` lists anything.
 * `flip-map.spec.ts` walks the route files and holds every target to a
 * screen of the new tree. Data only: nothing navigates from this file
 * before the flip.
 */
export type FlipEntry =
  | { kind: "opens"; to: string; why?: string }
  | { kind: "building"; issue: number; waits: string; then?: string };

function opens(to: string, why?: string): FlipEntry {
  return why ? { kind: "opens", to, why } : { kind: "opens", to };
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

/** Profile's Points and Hours tabs, which no route opens yet. */
const PROFILE_TAB_WAITS =
  "Profile opens its Points or Hours tab from a route, so an old link " +
  "lands on the tab and not on About (3D7)";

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
  "/activity": opens(CALENDAR_TASKS_PATH, "Activity's job is Calendar's Tasks"),
  "/messages": opens(TABS.messages.path),
  "/you": opens(TABS.profile.path),
  "/arrange-channels": {
    kind: "building",
    issue: 7696,
    waits: "Arrange channels on the phone, with drag handles",
  },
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
  "/finish-profile": {
    kind: "building",
    issue: 6459,
    waits: "onboarding's Your seat (Stage 4)",
  },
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
  "/points": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: TABS.profile.path,
  },
  "/role-tier": opens(settingsPageRoute({ id: "roles" }, { view: "tier" })),
  "/role": opens(settingsPageRoute({ id: "roles" }, { view: "role" })),
  "/rush-prospect": opens(SHELL_PATHS.prospect),
  "/rush": opens(PLACE_PATHS.recruitment),
  "/search": opens(SHELL_PATHS.search),
  "/service-hours": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: TABS.profile.path,
  },
  "/study": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: TABS.profile.path,
  },
  // Draft tasks are the meeting's Tasks tab (R7Phones).
  "/suggested-tasks": opens(SHELL_PATHS.event),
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
