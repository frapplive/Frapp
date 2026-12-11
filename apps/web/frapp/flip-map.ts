import {
  oldSettingsWebLink,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import { HOME_PATH } from "./routes";
import {
  BACKWORK_VIEW_ADDRESS,
  MEETING_ADDRESSES,
  PREFERENCES_REDIRECT,
} from "./preview.js";

/**
 * Where each of today's web pages goes at the flip (cutover 3H step 6,
 * #7698; `spec/ui/cutover.md` § The flip PR). One entry per route under
 * `app/(dashboard)`, the redirect-only ones included, because an old link,
 * a bookmark or a notification still reaches them after the flip:
 *
 * - `home`: the new tree serves the address itself (`NEW_FRAPP_ROUTES`,
 *   `MEETING_ADDRESSES`).
 * - `redirect`: the flip sends the address here. The path is a `home`, and
 *   every parameter in it is one that home's page opens
 *   (`LEARNED_ADDRESS_PARAMS`), so the redirect lands on what it names.
 * - `building`: the page that takes it isn't in the new tree yet. `issue`
 *   builds it, and `then` is where it goes once built, when that is known.
 *
 * The flip PR (#6460) turns each `redirect` into a permanent redirect and
 * can't land while `STILL_BUILDING` lists anything. `flip-map.spec.ts` walks
 * the route files and holds every entry to the new tree.
 *
 * Data only: nothing routes from this file before the flip.
 */
export type FlipEntry =
  | { kind: "home" }
  | { kind: "redirect"; to: string; why?: string }
  | { kind: "building"; issue: number; waits: string; then?: string };

const HOME: FlipEntry = { kind: "home" };

function redirect(to: string, why?: string): FlipEntry {
  return why ? { kind: "redirect", to, why } : { kind: "redirect", to };
}

/**
 * Where today's Chapter settings address opens in the new Settings, as an
 * old link there does (`@repo/hooks/settings-old-links`), so the map and the
 * window never disagree. One the window still leaves on today's page has no
 * target, which the spec fails on: such an entry is `building`.
 */
function settingsRedirect(query: Record<string, string>): FlipEntry {
  const link = oldSettingsWebLink(query);
  if (link === null) return redirect("/settings");
  return redirect(link.to === "today" ? "" : oldSettingsWebPath(link));
}

/** Profile's Points and Hours tabs, which no address opens yet. */
const PROFILE_TAB_WAITS =
  "Profile opens a tab from its address (today's `?open=`), so the old " +
  "link lands on the tab and not on About (3D7)";

/** Each route under `app/(dashboard)`, as the route walk names it. */
export const WEB_FLIP_MAP: Readonly<Record<string, FlipEntry>> = {
  // Root goes to Messages (#6458's inventory); today's goes to `/chat`.
  "/": redirect(HOME_PATH),
  // Calendar's Tasks view does Activity's job (3A5, #7004). The finer
  // links (a task, a review, Everyone's) are `preview.js`'s
  // `movedActivityRedirects`, which the flip keeps.
  "/activity": redirect("/events?view=tasks"),
  "/tasks": redirect("/events?view=tasks", "today's goes on to /activity"),
  "/affiliations": {
    kind: "building",
    issue: 7712,
    waits:
      "School and council in the new Settings' Chapter profile, which 3F " +
      "didn't build",
  },
  "/alumni": redirect("/members?tab=alumni"),
  "/ask": HOME,
  "/backwork": redirect(BACKWORK_VIEW_ADDRESS),
  "/backwork/upload": HOME,
  // Today's sends a member without `billing:view` to My invoices, which has
  // no page in the new Settings; Plan and billing says what they can't see.
  "/billing": settingsRedirect({ tab: "billing" }),
  "/chapters": {
    kind: "building",
    issue: 7695,
    waits: "the council's home in the new tree (web only)",
  },
  "/chat": HOME,
  "/chat-admin": settingsRedirect({ tab: "chat", page: "chat-admin" }),
  "/discord-import": {
    kind: "building",
    issue: 7697,
    waits: "Discord import in the new Settings' Chat page",
  },
  "/documents": HOME,
  "/events": HOME,
  "/geofences": settingsRedirect({ tab: "geofences", page: "study-zones" }),
  // Posted minutes are Resources' Minutes view (3C13, #7305).
  "/meetings": redirect("/documents?type=minutes"),
  "/meetings/[id]": HOME,
  "/meetings/[id]/notes": HOME,
  "/meetings/[id]/transcript": HOME,
  "/members": HOME,
  "/messages": HOME,
  "/photos": {
    kind: "building",
    issue: 7694,
    waits: "Photos and albums under More",
  },
  "/points": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: "/profile",
  },
  "/preferences": redirect(PREFERENCES_REDIRECT.to),
  "/profile": HOME,
  "/reports": settingsRedirect({ tab: "reports", page: "reports" }),
  "/roles": settingsRedirect({ tab: "roles" }),
  "/rush": HOME,
  "/service": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: "/profile",
  },
  "/settings": HOME,
  "/study": {
    kind: "building",
    issue: 7439,
    waits: PROFILE_TAB_WAITS,
    then: "/profile",
  },
  "/whats-new": HOME,
};

/** The meeting addresses as the route walk writes them (`[id]`, not `:id`). */
export const MEETING_ROUTES = MEETING_ADDRESSES.map((address) =>
  address.replace(/:(\w+)/g, "[$1]"),
);

/**
 * Today's pages whose new home isn't built yet, each with its issue. The
 * flip PR's check is that this is empty.
 */
export const STILL_BUILDING: readonly string[] = Object.entries(WEB_FLIP_MAP)
  .filter(([, entry]) => entry.kind === "building")
  .map(([route]) => route);
