import { oldSettingsAddressTarget } from "@repo/hooks/settings-old-links";
import type { ProfileDoor } from "@repo/hooks/profile-records";
import { studyZonesAddress } from "@repo/hooks/points-tools";
import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
import { HOME_PATH, NO_ACCESS_PATH } from "./routes";
import { profilePath } from "./shell/pages";
import {
  BACKWORK_PANELS,
  BACKWORK_VIEW_ADDRESS,
  CHAT_MOVES,
  MOVED_TASK_PARAMS,
  NEW_TASK_INTENT,
  POSTING_ADDRESS,
  POSTING_PARAM,
  PREFERENCES_REDIRECT,
  PREFERENCES_RETURNS,
} from "./preview.js";

/**
 * Where each of today's web pages goes at the flip (cutover 3H step 6,
 * #7698; `spec/ui/cutover.md` § The flip PR). One entry per member route:
 * every page under `app/(dashboard)`, the redirect-only ones included
 * (an old link, a bookmark or a notification still reaches them), and
 * `/check-in`, the check-in QR's page (`EXTRA_ROUTES`). The other pages
 * under `app/(auth)` (sign-in, joining and the rest of onboarding) are
 * `AUTH_FLIP_MAP`'s, below; public pages are `PUBLIC_ROUTES`'.
 *
 * - `home`: the new tree serves the address itself (`NEW_FRAPP_ROUTES`,
 *   `MEETING_ADDRESSES`). Its `by`, as a redirect's, sends a query whose job
 *   another page does there first (`MOVED_ADDRESS_PARAMS`).
 * - `redirect`: the flip sends the address `to` a page the new tree serves,
 *   carrying only parameters that page opens (`LEARNED_ADDRESS_PARAMS`).
 *   `by` holds the finer rules a query needs first: `key` (any value, given
 *   to the target as `:key`) or `key=value`, to its own target. Today these
 *   are `preview.js`'s rules behind the switch, which the flip deletes
 *   (step 3), so the flip PR writes them from here.
 * - `building`: the page that takes it isn't in the new tree yet. `issue`
 *   builds it, and `then` is where it goes once built, when that is known.
 *
 * `home` and `redirect` may also say what they `owe`: a parameter (or
 * `key=value`) today's page still answers and the new page can't open,
 * with the issue that gives it a home. For a `home` that is exactly what
 * `preview.js` keeps on today's page, and the spec holds the two together.
 * And what they `lack`: a job today's page does at that address that the
 * new page doesn't do yet (a file type it doesn't take), with its issue.
 *
 * The flip PR (#6460) can't land while `STILL_BUILDING` or `STILL_OWED`
 * lists anything. `flip-map.spec.ts` walks the routes and holds every entry
 * to the new tree. Data only: nothing routes from this file before the
 * flip. It reads `preview.js`, which the flip deletes, so the flip PR moves
 * what it reads here first.
 */
export type Owes = Readonly<Record<string, number>>;
export type FlipEntry =
  | {
      kind: "home";
      by?: Readonly<Record<string, string>>;
      owes?: Owes;
      lacks?: Owes;
    }
  | {
      kind: "redirect";
      to: string;
      by?: Readonly<Record<string, string>>;
      owes?: Owes;
      lacks?: Owes;
      why?: string;
    }
  | { kind: "building"; issue: number; waits: string; then?: string };

/** The pages outside `app/(dashboard)` a member reaches from inside the app. */
export const EXTRA_ROUTES = ["/check-in"] as const;

/** A posting up for grabs opened to manage it (#7840). */
const MANAGE_POSTING = 7840;

/**
 * One channel's settings (`?channel=<id>`) opens that channel with its
 * details beside it (#6450), where whoever may manage channels changes it
 * (#7833, #7899), as the switch sends it (`CHAT_MOVES` in `preview.js`).
 * Today's one-shot Description focus (`focus=description`) and the
 * channel's own pages (`page=see|post|pins|reports`) land there too: each
 * is a row of the details or of its menu.
 */
const CHANNEL_SETTINGS_BY: Readonly<Record<string, string>> = {
  [CHAT_MOVES.channelSettings.match]: CHAT_MOVES.channelSettings.to,
};
/**
 * Discord import, Chat's view in the new Settings (3H step 5, #7697), as
 * today's `/settings?tab=chat&tool=discord-import` opens there. The API's
 * default Discord return is `/discord-import` (`DEFAULT_RETURN_PATH`), with
 * the outcome's code (`discord`) and, for a server awaiting confirmation,
 * the one-time token (`handshake`, always with `pending`), which only the
 * connect step spends: its redirect reopens it (`wizard=bot`), as the
 * connect step's own return does.
 */
const DISCORD_IMPORT_VIEW = settingsTarget(
  "/settings?tab=chat&tool=discord-import",
);

/**
 * A study zone's map editor (#7713): today's `zone=` on Study zones opens
 * it in the window as its `item` (`studyZoneLink` in
 * `@repo/hooks/settings-old-links`; the spec holds the two together).
 */
const STUDY_ZONE_EDITOR = `${studyZonesAddress()}&item=:zone`;

const HOME: FlipEntry = { kind: "home" };

function home(
  extra: Omit<Extract<FlipEntry, { kind: "home" }>, "kind">,
): FlipEntry {
  return { kind: "home", ...extra };
}

function redirect(
  to: string,
  extra: Omit<Extract<FlipEntry, { kind: "redirect" }>, "kind" | "to"> = {},
): FlipEntry {
  return { kind: "redirect", to, ...extra };
}

/**
 * Where today's Chapter settings address opens in the new Settings, as an
 * old link there does (`@repo/hooks/settings-old-links`), so the map and the
 * window never disagree. One the window still leaves on today's page has no
 * target, which the spec fails on: such an entry is `building`.
 */
function settingsTarget(address: string): string {
  return oldSettingsAddressTarget(address) ?? "";
}

/**
 * Today's `/points`, `/service` and `/study` redirect to today's Profile
 * panels (`standingHref`); the new Profile opens the same `?open=` as a tab
 * (3D7, #7439), and `/service` keeps New's Log hours (`new`).
 */
function profileDoor(door: ProfileDoor, extra: Record<string, string> = {}) {
  return redirect(profilePath(door), { by: extra });
}

/** New's mark, carried as the flip's `:key` from `/service` to Log hours. */
const NEW = ONE_SHOT_ADDRESS_PARAMS.new;

/**
 * Activity's links in Calendar (3A5, 3A8, 3A9): a posting opens its Up for
 * grabs row on the chapter's Tasks (#7713), a task, its review or its
 * request for more time opens the task's page, Everyone's or a group's
 * the chapter's Tasks, and New task Calendar's. A feed item (`item`), an
 * in-page bookmark nothing outside mints, lands on the Tasks view (#7713).
 * As `movedActivityRedirects` in `preview.js`, first match wins.
 */
const ACTIVITY_BY: Readonly<Record<string, string>> = {
  [POSTING_PARAM]: POSTING_ADDRESS,
  new: `/events?new=${NEW_TASK_INTENT}`,
  ...Object.fromEntries(
    MOVED_TASK_PARAMS.map((key) => [key, `/events?task=:${key}`]),
  ),
  view: "/events?view=tasks&whose=chapter",
  group: "/events?view=tasks&whose=chapter",
};

/**
 * The redirect-only pages that send to today's Chapter settings, with the
 * address each sends to (`flip-map.spec.ts` holds each to the page's own
 * constant, so the two can't drift).
 */
export const SETTINGS_REDIRECTS = {
  "/billing": "/settings?tab=billing",
  "/chat-admin": "/settings?tab=chat&page=chat-admin",
  "/geofences": "/settings?tab=geofences&page=study-zones",
  "/reports": "/settings?tab=reports&page=reports",
  "/roles": "/settings?tab=roles",
} as const;

/** Each member route, as the route walk names it. */
export const WEB_FLIP_MAP: Readonly<Record<string, FlipEntry>> = {
  // Root goes to Messages (#6458's inventory); today's goes to `/chat`.
  "/": redirect(HOME_PATH),
  // Today's opened a posting in a manager's panel; its row in Calendar's
  // Tasks has no way to open it yet.
  "/activity": redirect("/events?view=tasks", {
    by: ACTIVITY_BY,
    lacks: { "managing a posting": MANAGE_POSTING },
  }),
  // Today's sends `task`, `group` and `new` on to `/activity`; the flip
  // sends a posting too, which today's drops.
  "/tasks": redirect("/events?view=tasks", { by: ACTIVITY_BY }),
  // School and council is Chapter profile's page of that name (#7712).
  "/affiliations": redirect(settingsTarget("/settings?tab=org&page=type")),
  "/alumni": redirect("/members?tab=alumni"),
  "/ask": HOME,
  // Today's panels go to theirs (#7713): clean-up to the view's own, and
  // the single-file Upload to the new upload.
  "/backwork": redirect(BACKWORK_VIEW_ADDRESS, {
    by: Object.fromEntries(
      Object.entries(BACKWORK_PANELS).map(([panel, to]) => [
        `panel=${panel}`,
        to,
      ]),
    ),
  }),
  // Today's single-file Upload took any document; the new one does too,
  // saving a file that isn't a PDF as it is (#7835).
  "/backwork/upload": HOME,
  // The new tree serves it (#7918): a viewer with `billing:view` goes to
  // Plan and billing, carrying a Stripe return's `checkout` to its
  // activation wait (#7713), and anyone else to chat, as today's does
  // (`frapp/settings/billing-redirect.tsx`). My invoices is gone from both
  // front ends with dues (Paul, 2026-12-14, #7928).
  "/billing": HOME,
  // A council's home (3H step 3, #7695), web only.
  "/chapters": HOME,
  // Today's New message is Messages' (#6450), and today's chapter wizard,
  // where today's `/join`'s Start a chapter goes, is founding a chapter
  // (Cutover 4.4, #6562).
  "/chat": home({
    by: {
      [CHAT_MOVES.newMessage.match]: CHAT_MOVES.newMessage.to,
      [CHAT_MOVES.wizard.match]: CHAT_MOVES.wizard.to,
    },
  }),
  "/chat-admin": redirect(settingsTarget(SETTINGS_REDIRECTS["/chat-admin"]), {
    by: CHANNEL_SETTINGS_BY,
  }),
  // Member check-in is cut (Paul, 2026-11-30): the QR opens the event's
  // page, as the page hands off today (#7412).
  "/check-in": redirect("/events", { by: { event: "/events?event=:event" } }),
  "/discord-import": redirect(DISCORD_IMPORT_VIEW, {
    by: {
      handshake: `${DISCORD_IMPORT_VIEW}&discord=pending&handshake=:handshake&wizard=bot`,
      discord: `${DISCORD_IMPORT_VIEW}&discord=:discord`,
      "page=issues": `${DISCORD_IMPORT_VIEW}&page=issues`,
    },
  }),
  // New minutes (`new=minutes`) is Resources' New minutes pane (#7713).
  "/documents": HOME,
  // As `movedAddressRedirects` in `preview.js` (#7713): today's hour grid
  // opens its day in Schedule, and Google Calendar's sign-in return goes to
  // Linked apps, which spends it, the whole query riding along.
  "/events": home({
    by: {
      hours: "/events?day=:hours",
      gcal: PREFERENCES_RETURNS.apps,
    },
  }),
  // A zone's map editor opens on Study zones in the window (#7713).
  "/geofences": redirect(settingsTarget(SETTINGS_REDIRECTS["/geofences"]), {
    by: { zone: STUDY_ZONE_EDITOR },
  }),
  // Posted minutes are Resources' Minutes view (3C13, #7305), and today's
  // `?new=1` its New minutes pane (#7713).
  "/meetings": redirect("/documents?type=minutes", {
    by: { "new=1": "/documents?type=minutes&new=minutes" },
  }),
  "/meetings/[id]": HOME,
  "/meetings/[id]/notes": HOME,
  "/meetings/[id]/transcript": HOME,
  "/members": HOME,
  "/messages": HOME,
  // Photos and albums are in the new tree (3H, #7694).
  "/photos": HOME,
  "/points": profileDoor("points"),
  // An outside sign-in's return is served by the page that finishes it
  // (3F3, #7445), not sent on with the rest.
  "/preferences": redirect(PREFERENCES_REDIRECT.to, {
    by: Object.fromEntries(
      Object.entries(PREFERENCES_RETURNS).map(([section, page]) => [
        `section=${section}`,
        page,
      ]),
    ),
  }),
  "/profile": HOME,
  "/reports": redirect(settingsTarget(SETTINGS_REDIRECTS["/reports"])),
  "/roles": redirect(settingsTarget(SETTINGS_REDIRECTS["/roles"])),
  // Follow up (`view=follow-up`) is Recruitment's filter (#7713).
  "/rush": HOME,
  "/service": profileDoor("service", {
    [NEW]: `${profilePath("service")}&${NEW}=:${NEW}`,
  }),
  // A zone's editor opens in the window (#7713), and the ledger on one
  // member is that member in the Directory, their points and Adjust in its
  // pane (`movedAddressRedirects` in `preview.js`).
  "/settings": home({
    by: { member: "/members?member=:member", ...CHANNEL_SETTINGS_BY },
  }),
  "/study": profileDoor("study"),
  "/whats-new": HOME,
};

/**
 * Today's pages whose new home isn't built yet, each with its issue. The
 * flip PR's check is that this is empty.
 */
export const STILL_BUILDING: readonly string[] = Object.entries(WEB_FLIP_MAP)
  .filter(([, entry]) => entry.kind === "building")
  .map(([route]) => route);

/**
 * The old addresses today's page still answers and the new page can't
 * open, as `route?key`, each with its issue. The flip PR's check is that
 * this is empty too.
 */
export const STILL_OWED: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(WEB_FLIP_MAP).flatMap(([route, entry]) =>
    entry.kind === "building"
      ? []
      : [
          ...Object.entries(entry.owes ?? {}).map(([key, issue]) => [
            `${route}?${key}`,
            issue,
          ]),
          ...Object.entries(entry.lacks ?? {}).map(([job, issue]) => [
            `${route}: ${job}`,
            issue,
          ]),
        ],
  ),
);

/** Sign-in in the new tree (Cutover 4.6, #6564). */
const SIGN_IN = 6564;

/**
 * Where each of today's pages under `app/(auth)` goes at the flip (Cutover
 * 4.6, #6564: "Legacy sign-in, sign-up and terms screens have their
 * replacements in the new tree"), in `WEB_FLIP_MAP`'s shape. `/check-in`
 * is `WEB_FLIP_MAP`'s (`EXTRA_ROUTES`). A `home` is served by the new tree
 * at its own address today (`NEW_FRAPP_ROUTES`, `SIGN_IN_ROUTES` or
 * `OPEN_ROUTES` in `preview.js`). `/sign-up` stays on today's page for now:
 * folding it into sign-in would drop password sign-up, and removing a
 * feature is Paul's call (#6564's PR asks him). The Terms
 * prompt has no page here: the new gate draws it in place
 * (`gate/terms-page.tsx`), and so it does No access yet
 * (`gate/no-access-page.tsx`, #6459), whose old address redirects to a
 * member's page (`WEB_FLIP_MAP`'s). `flip-map.spec.ts` walks `app/(auth)`
 * against it.
 */
export const AUTH_FLIP_MAP: Readonly<Record<string, FlipEntry>> = {
  "/sign-in": HOME,
  // Today's page keeps password sign-up until Paul says whether the new
  // sign-in, where Apple, Google and the email code create the account,
  // replaces it.
  "/sign-up": {
    kind: "building",
    issue: SIGN_IN,
    waits: "Paul's call on dropping password sign-up",
    then: "/sign-in",
  },
  // The browser page a desktop app's Google or Apple sign-in ends on: it
  // opens the app with the code. Not redrawn yet.
  "/desktop-sign-in": {
    kind: "building",
    issue: SIGN_IN,
    waits: "the desktop hand-off page in the new look",
  },
  "/join": HOME,
  "/welcome": HOME,
  "/start-council": HOME,
  "/recruitment/confirm": HOME,
  // The gate draws No access yet in place of the page asked for, as the
  // phone's does (#6459), so the address goes to the app's first page,
  // where the gate shows it, or the app to a member given a role since.
  // Not behind the switch before the flip: today's shell still sends a
  // locked-out member here, without the mark that keeps today's app.
  [NO_ACCESS_PATH]: redirect(HOME_PATH, {
    why: "the gate draws No access yet in place",
  }),
};

/** `AUTH_FLIP_MAP`'s pages whose new home isn't built yet. */
export const AUTH_STILL_BUILDING: readonly string[] = Object.entries(
  AUTH_FLIP_MAP,
)
  .filter(([, entry]) => entry.kind === "building")
  .map(([route]) => route);
