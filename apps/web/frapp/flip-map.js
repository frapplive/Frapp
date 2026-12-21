/**
 * Where each of the old web app's addresses goes since the flip (#6460;
 * `spec/ui/cutover.md` § The flip PR). Written as the flip map before the
 * flip (cutover 3H step 6, #7698), when it said where each page would go;
 * since the flip it is where they go: `next.config.js` turns it into the
 * app's redirects (`flipRedirects`), so the map is their one home.
 *
 * One entry per address the old app had a page at: every page under its
 * `(dashboard)` group, the redirect-only ones included (an old link, a
 * bookmark or a notification still names them), and `/check-in`, the
 * check-in QR's page, in `WEB_FLIP_MAP`; the signed-out pages of its
 * `(auth)` group in `AUTH_FLIP_MAP`. The old public pages (`/f/<slug>`,
 * `/withdraw`) and `/dashboard` kept their addresses, so neither map names
 * them.
 *
 * - `home`: the new tree serves the address itself. Its `by`, as a
 *   redirect's, sends a query whose job another page does there.
 * - `redirect`: the address goes `to` a page the new tree serves. `by`
 *   holds the finer rules a query needs first, first match wins: `key`
 *   (any value, given to the target as `:key`) or `key=value`, each to its
 *   own target.
 *
 * As every Next.js redirect does, the address's whole query rides along to
 * the target, where a page reads what it opens and leaves the rest (an
 * outside sign-in's return, `gcal_code`, `handshake` or `linking`, is read
 * that way). Every redirect is temporary (307), so a revert of the flip
 * leaves no browser holding one.
 *
 * Plain JavaScript because `next.config.js` loads it with Node, so the
 * addresses other modules spell (the first page, Settings' pages, Profile's
 * tabs) are written out here; `flip-map.spec.ts` holds each to its
 * constant, and walks every address and every rule to the page that
 * answers it.
 */

/**
 * @typedef {Readonly<Record<string, string>>} FlipRules
 * @typedef {{ kind: "home"; by?: FlipRules }
 *   | { kind: "redirect"; to: string; by?: FlipRules; why?: string }} FlipEntry
 */

/** The app's first page (`HOME_PATH` in `routes.ts`). */
const FIRST_PAGE = "/messages";

/**
 * Where an outside sign-in comes back to the old app's own settings
 * (`/preferences?section=`), and the page of the new Settings that finishes
 * it: Google Calendar's and Discord's to Linked apps (the API's
 * `GOOGLE_CALENDAR_WEB_RETURNS.linked_apps` and `AUTHOR_LINK_RETURN_PATH`),
 * and Link a sign-in method's to Account (`linkReturnPath` in
 * `lib/auth/link-identity.ts`). The handshake's query rides along.
 */
export const PREFERENCES_RETURNS = Object.freeze({
  apps: "/settings/linked-apps",
  account: "/settings/account",
});

/**
 * One channel's settings (`?channel=<id>`) opens that channel with its
 * details beside it (#6450), where whoever may manage channels changes it
 * (#7833, #7899). Today's one-shot Description focus (`focus=description`)
 * and the channel's own pages (`page=see|post|pins|reports`) land there
 * too: each is a row of the details or of its menu.
 */
const CHANNEL_SETTINGS = "/chat?channel=:channel&pane=details";

/**
 * Discord import, Chat's view in the new Settings (3H step 5, #7697). The
 * API's default Discord return is `/discord-import`
 * (`DEFAULT_RETURN_PATH`), with the outcome's code (`discord`) and, for a
 * server awaiting confirmation, the one-time token (`handshake`, always
 * with `pending`), which only the connect step spends: its rule reopens it
 * (`wizard=bot`), as the connect step's own return does.
 */
const DISCORD_IMPORT_VIEW =
  "/settings/chapter/chat?tab=chat&view=discord-import";

/** Study zones in the new Settings, as `studyZonesAddress()` spells it. */
const STUDY_ZONES = "/settings/chapter/points?tab=study&view=study-zones";

/**
 * Activity's links in Calendar (3A5, 3A8, 3A9): a posting opens its Up for
 * grabs row on the chapter's Tasks (#7713, #7840); a task, its review or
 * its request for more time opens the task's page; Everyone's or a group's,
 * the chapter's Tasks; and New task, Calendar's. A feed item (`item`), an
 * in-page bookmark nothing outside mints, lands on the Tasks view.
 */
const ACTIVITY_BY = Object.freeze({
  posting: "/events?view=tasks&whose=chapter&posting=:posting",
  new: "/events?new=task",
  task: "/events?task=:task",
  review: "/events?task=:review",
  extension: "/events?task=:extension",
  view: "/events?view=tasks&whose=chapter",
  group: "/events?view=tasks&whose=chapter",
});

/** @type {FlipEntry} */
const HOME = Object.freeze({ kind: "home" });

/**
 * @param {string} to
 * @param {{ by?: FlipRules; why?: string }} [extra]
 * @returns {FlipEntry}
 */
function redirect(to, extra = {}) {
  return { kind: "redirect", to, ...extra };
}

/**
 * The old app's member pages, and `/check-in`.
 *
 * @type {Readonly<Record<string, FlipEntry>>}
 */
export const WEB_FLIP_MAP = Object.freeze({
  // Root goes to Messages (#6458's inventory). The proxy answers `/`
  // (`rootTarget` in `lib/auth/root-redirect.ts`), signed out to sign-in
  // and with a sign-in link to its callback, so `flipRedirects` leaves it.
  "/": redirect(FIRST_PAGE),
  // The old Activity opened a posting in a manager's panel; Calendar's
  // Tasks opens it beside the list, with the same jobs (#7840).
  "/activity": redirect("/events?view=tasks", { by: ACTIVITY_BY }),
  "/tasks": redirect("/events?view=tasks", { by: ACTIVITY_BY }),
  // School and council is Chapter profile's page of that name (#7712).
  "/affiliations": redirect("/settings/chapter/profile?view=type"),
  "/alumni": redirect("/members?tab=alumni"),
  "/ask": HOME,
  // Backwork is Resources' Backwork view; the old panels go to theirs
  // (#7713): clean-up to the view's own, and the single-file Upload to the
  // bulk upload, which takes any document (#7835).
  "/backwork": redirect("/documents?view=backwork", {
    by: {
      "panel=upload": "/backwork/upload",
      "panel=cleanup": "/documents?view=backwork&panel=cleanup",
    },
  }),
  "/backwork/upload": HOME,
  // No page of its own: sends a viewer with `billing:view` to Plan and
  // billing, carrying a Stripe return's `checkout`, and anyone else to chat
  // (#7918, `frapp/settings/billing-redirect.tsx`).
  "/billing": HOME,
  // A council's home (3H step 3, #7695), web only.
  "/chapters": HOME,
  // New message is Messages' (#6450), and the old chapter wizard
  // (`/chat?setup=chapter`) is founding a chapter (Cutover 4.4, #6562).
  "/chat": {
    kind: "home",
    by: { "new=1": "/messages?new=1", "setup=chapter": "/found" },
  },
  "/chat-admin": redirect("/settings/chapter/chat?tab=chat&view=channels", {
    by: { channel: CHANNEL_SETTINGS },
  }),
  // Member check-in is cut (Paul, 2026-11-30): the QR opens the event's
  // page (#7412).
  "/check-in": redirect("/events", { by: { event: "/events?event=:event" } }),
  "/discord-import": redirect(DISCORD_IMPORT_VIEW, {
    by: {
      handshake: `${DISCORD_IMPORT_VIEW}&discord=pending&handshake=:handshake&wizard=bot`,
      discord: `${DISCORD_IMPORT_VIEW}&discord=:discord`,
      "page=issues": `${DISCORD_IMPORT_VIEW}&page=issues`,
    },
  }),
  "/documents": HOME,
  // The old hour grid opens Month with its day beside it, and Google Calendar's
  // sign-in return goes to Linked apps, which spends it (#7713).
  "/events": {
    kind: "home",
    by: { hours: "/events?day=:hours", gcal: PREFERENCES_RETURNS.apps },
  },
  // A zone's map editor opens on Study zones in the window (#7713).
  "/geofences": redirect(STUDY_ZONES, {
    by: { zone: `${STUDY_ZONES}&item=:zone` },
  }),
  // Posted minutes are Resources' Minutes view (3C13, #7305), and the old
  // `?new=1` its New minutes pane (#7713).
  "/meetings": redirect("/documents?type=minutes", {
    by: { "new=1": "/documents?type=minutes&new=minutes" },
  }),
  "/meetings/[id]": HOME,
  "/meetings/[id]/notes": HOME,
  "/meetings/[id]/transcript": HOME,
  "/members": HOME,
  "/messages": HOME,
  "/photos": HOME,
  // The old `/points`, `/service` and `/study` opened Profile's panels; the
  // new Profile opens the same `?open=` as a tab (3D7, #7439), and
  // `/service` keeps New's Log hours (`new`).
  "/points": redirect("/profile?open=points"),
  // An outside sign-in's return goes to the page that finishes it (3F3,
  // #7445); every other section to the window, which opens its page.
  "/preferences": redirect("/settings", {
    by: {
      "section=apps": PREFERENCES_RETURNS.apps,
      // Settings → Calendar folded into Linked apps (#6032); a Google
      // Calendar sign-in still names it on its way back.
      "section=calendar": PREFERENCES_RETURNS.apps,
      "section=account": PREFERENCES_RETURNS.account,
    },
  }),
  "/profile": HOME,
  "/reports": redirect("/settings/chapter/reports"),
  "/roles": redirect("/settings/chapter/roles"),
  "/rush": HOME,
  "/service": redirect("/profile?open=service", {
    by: { new: "/profile?open=service&new=:new" },
  }),
  // The old Chapter settings' links (`?tab=`) open in the window, which
  // reads them; the points ledger on one member is that member in the
  // Directory, their points and Adjust in its pane.
  "/settings": {
    kind: "home",
    by: { member: "/members?member=:member", channel: CHANNEL_SETTINGS },
  },
  "/study": redirect("/profile?open=study"),
  "/whats-new": HOME,
});

/**
 * The old app's signed-out pages (Cutover 4.6, #6564). `/sign-up` goes to
 * sign-in: Paul dropped password sign-up (2026-12-17, #6460), since the new
 * sign-in's Apple, Google and email code create an account too, and an
 * account that has a password signs in with it there. The Terms prompt
 * and No access yet have no page: the new gate draws each in place of the
 * page asked for (`gate/terms-page.tsx`, `gate/no-access-page.tsx`, #6459).
 *
 * @type {Readonly<Record<string, FlipEntry>>}
 */
export const AUTH_FLIP_MAP = Object.freeze({
  "/sign-in": HOME,
  // Its return (an invite's `/join?token=…`) rides along.
  "/sign-up": redirect("/sign-in", {
    why: "password sign-up is dropped; sign-in creates the account",
  }),
  // The browser page a desktop app's Google or Apple sign-in ends on: it
  // opens the app with the code.
  "/desktop-sign-in": HOME,
  "/join": HOME,
  "/welcome": HOME,
  "/start-council": HOME,
  "/recruitment/confirm": HOME,
  // The app's first page, where the gate draws No access yet, or the app
  // itself to a member given a role since.
  "/no-access": redirect(FIRST_PAGE, {
    why: "the gate draws No access yet in place",
  }),
});

/** Escapes a query value for the regular expression a `has` matches with. */
function literal(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The `has` for one `by` match: `key` takes any value, which Next hands the
 * target as `:key`; `key=value` takes exactly that value.
 *
 * @param {string} match
 */
function queryHas(match) {
  const [key, value] = match.split("=");
  return value === undefined
    ? { type: "query", key }
    : { type: "query", key, value: literal(value) };
}

/**
 * The query keys a rule's target names, when it goes to its own address:
 * the rule must not take its own result again (`/events?hours=` to
 * `/events?day=`, its `hours` riding along).
 *
 * @param {string} source
 * @param {string} to
 */
function loopGuard(source, to) {
  const [path, query = ""] = to.split("?");
  if (path !== source) return {};
  const keys = [...new URLSearchParams(query).keys()];
  return { missing: keys.map((key) => ({ type: "query", key })) };
}

/**
 * The preview's own addresses: before the flip the new tree was served from
 * under `/x` too, and a link a member copied then (`/x/events?event=…`)
 * opens the same page at its real address, its query riding along.
 */
const PREVIEW_PREFIX_REDIRECTS = [
  { source: "/x", destination: "/", permanent: false },
  { source: "/x/:path*", destination: "/:path*", permanent: false },
];

/**
 * The map's redirects, as `next.config.js` serves them: each entry's `by`
 * rules first, in order, then a redirect's own, then the preview's `/x`
 * addresses. `/` stays the proxy's.
 */
export function flipRedirects() {
  return [
    ...flipMapRedirects(),
    ...PREVIEW_PREFIX_REDIRECTS,
  ];
}

function flipMapRedirects() {
  return [WEB_FLIP_MAP, AUTH_FLIP_MAP].flatMap((map) =>
    Object.entries(map)
      .filter(([source]) => source !== "/")
      .flatMap(([source, entry]) => [
        ...Object.entries(entry.by ?? {}).map(([match, to]) => ({
          source,
          has: [queryHas(match)],
          ...loopGuard(source, to),
          destination: to,
          permanent: false,
        })),
        ...(entry.kind === "redirect"
          ? [{ source, destination: entry.to, permanent: false }]
          : []),
      ]),
  );
}
