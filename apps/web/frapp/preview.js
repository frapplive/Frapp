/**
 * The new Frapp preview (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 *
 * The new app's pages live under `/x/...` (`app/(frapp)/x/`). For an account
 * whose preview switch is on, the web app sets the `frapp_new` cookie, and
 * `next.config.js` serves each real URL the new app already has (`/messages`)
 * from its `/x` page, so the address bar never shows `/x`. Without the cookie
 * nothing changes, and `/x/...` itself sends the visitor to the real URL, so a
 * member never lands on the new app.
 *
 * The cookie only steers routing. The account's switch is the truth
 * (`GET /v1/users/me/new-frapp`): the new app's layout checks it on load and
 * clears a cookie the account doesn't back (`preview-gate.tsx`).
 *
 * Plain JavaScript because `next.config.js` loads it with Node. At the flip
 * (Stage 5) these routes stop being conditional and this file goes.
 */

/** The cookie that mirrors an account's switch: "1" when on. */
export const NEW_FRAPP_COOKIE = "frapp_new";

/** Where the new app's pages live until the flip. */
export const NEW_FRAPP_PREFIX = "/x";

/**
 * The real URLs the new app serves so far, each with everything under it.
 * A route joins this list in the PR that builds its page under `app/(frapp)/x/`.
 *
 * Since the shell (Stage 1.4, #6447) every sidebar row and every menu of the
 * new shell opens a page of the new tree, so with the switch on nothing of
 * today's app shows from inside it: Calendar is served at `/events`,
 * Resources at `/documents`, the Directory at `/members`, Recruitment at
 * `/rush`, New at `/ask`. Each is a placeholder until its stage builds it,
 * and each keeps today's address until the flip decides otherwise.
 *
 * `/backwork/upload` is Backwork's bulk upload (3C13, #7305). `/backwork`
 * itself is not served: it is Resources' Backwork view, so the switch sends
 * it to `/documents?view=backwork` (`backworkRedirects`).
 *
 * `/chapters` is a council's Chapters, its home (3H step 3, #7695), and
 * `/start-council` Start a council, which sits outside the shell and its
 * account gate (`app/(frapp)/(standalone)/x/`): a founder may have no
 * chapter yet.
 *
 * `/join` and `/welcome` are joining (Cutover 4.2, #6560), outside the
 * shell like Start a council: an invite's house, which shows before sign-in
 * (the proxy lets an invite visit through signed out, `isInviteVisit`), the
 * page for an account with no chapter, and Your room and the front door
 * after a join. The gate's "no chapter" and "welcome" hand an account to
 * them by these addresses (`JOIN_PATH`, `WELCOME_PATH` in `routes.ts`).
 *
 * `/bid-night` is bid night (Cutover 4.3, #6561): the projector page a
 * recruitment chair puts up, outside the shell like joining. Today's app
 * has no page there, so leaving the preview lands on Recruitment
 * (`NEW_ADDRESS_ROUTES`).
 *
 * `/found` is founding a chapter (Cutover 4.4, #6562), outside the shell
 * like joining: an account with no chapter finds its chapter, picks its
 * colour and opens its house there, and `/join`'s Start a chapter leads to
 * it. Today's app has no page at the address (its chapter wizard opens over
 * chat), so without the switch it goes there (`FOUND_TODAY`).
 *
 * `/gallery` is the new tree's component gallery (Stage 1, #6445). Today's
 * app has no page there, so the address answers only with the switch on:
 * preview only, with no sidebar row leading to it.
 */
export const NEW_FRAPP_ROUTES = Object.freeze([
  "/messages",
  "/chat",
  "/events",
  "/documents",
  "/backwork/upload",
  "/members",
  "/rush",
  "/photos",
  "/ask",
  "/profile",
  "/settings",
  "/whats-new",
  "/chapters",
  "/start-council",
  "/join",
  "/welcome",
  "/bid-night",
  "/found",
  // No page of its own: sends a viewer to Plan and billing or chat by role
  // (#7918, `frapp/settings/billing-redirect.tsx`).
  "/billing",
  "/gallery",
]);

/**
 * Sign-in (Cutover 4.6, #6564): today's `/sign-in`, served from the new
 * tree's sign-in page (`app/(frapp)/(standalone)/x/sign-in/`), where Apple,
 * Google and the email code sign in and create an account alike. `/sign-up`
 * stays on today's page, which the new sign-in links to, until Paul decides
 * whether password sign-up goes (`AUTH_FLIP_MAP` in `flip-map.ts`). Kept
 * apart from `NEW_FRAPP_ROUTES`: a signed-out address the proxy never gates
 * (`AUTH_ROUTES` in `proxy.ts`), and only the address itself is taken,
 * nothing under it. With the cookie on, as every other page; a browser that
 * has never had a member signed in keeps today's sign-in until the flip
 * (#6460). Leaving the preview needs no rule: today's app has a page there.
 */
export const SIGN_IN_ROUTES = Object.freeze({
  "/sign-in": "/sign-in",
});

/**
 * `/found` where today's app answers it (no cookie, or marked for today's
 * app, as the preview gate leaves): today's chapter wizard, which opens over
 * chat (`CREATE_CHAPTER_PATH` in `lib/auth/join-visit.ts`, written out
 * because Node loads this file; `preview.spec.ts` keeps them equal). Not a
 * `NEW_ADDRESS_ROUTES` entry: that list holds pages under a route both apps
 * serve, and today's app serves nothing at `/found`.
 */
export const FOUND_TODAY = Object.freeze({
  from: "/found",
  to: "/chat?setup=chapter",
});

/**
 * Today's no-access page (#3236): the new app's gate draws its own in place
 * of whatever page was asked for (`frapp/gate/no-access-page.tsx`, #6459),
 * so with the switch on the address goes to the app's first page
 * (`HOME_PATH`), where a member with no access gets it and one given a role
 * since gets the app. `preview.spec.ts` holds both ends to `routes.ts`.
 */
export const NO_ACCESS_HOME = Object.freeze({
  from: "/no-access",
  to: "/messages",
});

/**
 * The new app's public pages (3G9, #7422): a chapter's interest form at
 * `/f/<slug>` and the withdraw link's page at `/withdraw`. (The bid
 * confirmation at `/recruitment/confirm` was one until #6561 served it to
 * every browser: `OPEN_ROUTES`.) Anyone opens them with no account,
 * so unlike `NEW_FRAPP_ROUTES` they are not gated by `proxy.ts` and sit
 * behind none of the new app's gates (`app/(frapp)/(public)/x/layout.tsx`).
 *
 * They are rewritten the same way, with the cookie on, so before the flip
 * (#6460) only a browser previewing the new app sees them in the new look;
 * every prospect keeps today's pages. A member's browser keeps the cookie
 * across a sign-out since the new look became the default (#8023,
 * `lib/auth/session.ts`), so it shows them in the new look signed in or not.
 * `tests/proxy.spec.ts` holds each one ungated, and
 * `every-page-has-an-address.spec.ts` holds each to a page of the new tree.
 * The flip moves them with the rest (`spec/ui/cutover.md` § The flip PR).
 */
export const PUBLIC_ROUTES = Object.freeze(["/f", "/withdraw"]);

/**
 * The new app's pages served to every browser, cookie or not: a page the
 * API already sends real people to that today's app has no page for, so
 * holding it behind the switch would answer them with a 404. Only the bid
 * page at `/bid` (Cutover 4.3, #6561): the API emails a prospect
 * `<origin>/bid#<token>` when a bid is extended, and the phone opens it on
 * the web when the new Frapp is off there. Its link carries its token in
 * the fragment, so the server can't tell a bid visit from any other, and
 * the page itself asks for a sign-in when it needs one.
 *
 * And the paper bid's confirm at `/recruitment/confirm` (#6561), the one
 * exception to the rule below: today's app has a page there, but a yes
 * confirmed on paper now saves a seat and sends no invite email, so
 * today's page ("we emailed you an invite") would leave every real
 * prospect waiting for an email that never comes. Only that address, not
 * the rest of `/recruitment`; it keeps the public pages' frame
 * (`app/(frapp)/(public)/x/layout.tsx`), since it needs no account.
 *
 * Not gated by `proxy.ts`, like `PUBLIC_ROUTES`, and outside the preview
 * switch too (`app/(frapp)/(open)/x/layout.tsx`): it draws no shell and
 * links into none, and after a yes it hands the member to the chapter's
 * real addresses, which the switch serves as it would anyway. Nothing to
 * leave to, so it is never in `NEW_ADDRESS_ROUTES`. Otherwise an address
 * belongs here only when today's app has nothing at it; a page today's app
 * has stays behind the switch until the flip (#6460).
 */
export const OPEN_ROUTES = Object.freeze(["/bid", "/recruitment/confirm"]);

/**
 * The new app's pages that today's app has no page for: a workbench served
 * only to an account previewing the new app (the component gallery, #6445).
 * Leaving the preview from one of these can't land on "the same address in
 * today's app", so it lands on today's front door (`currentAppPathFor`). A
 * member's page never belongs here.
 */
export const PREVIEW_ONLY_ROUTES = Object.freeze(["/gallery"]);

/**
 * A member's pages the new app has at an address today's app has no page
 * at, each with today's page that does the nearest job. Leaving the preview
 * from one lands there, not on a 404 (`currentAppPathFor`), and so does
 * the address itself whenever today's app would answer it: without the
 * cookie (Back after leaving, a link opened in another browser) or marked
 * for today's app (`newFrappRedirects`). Appearance
 * (#6720) is the first: today's app keeps a member's own settings at
 * `/preferences`. The flip gives each its row in the address table
 * (`every-page-has-an-address.spec.ts` holds the two lists together).
 */
export const NEW_ADDRESS_ROUTES = Object.freeze({
  "/settings/appearance": "/preferences",
  // Settings' window (3F, #6456): User's pages under `/settings/<page>`,
  // today's at `/preferences`, and Chapter's under `/settings/chapter`,
  // today's Chapter settings at `/settings`. A `:page` is one segment, as
  // in a Next.js redirect, and the order matters: the first that fits wins,
  // so `/settings/chapter` comes before `/settings/:page`.
  "/settings/chapter": "/settings",
  "/settings/chapter/:page": "/settings",
  "/settings/:page": "/preferences",
  // Bid night (#6561): today's nearest page is Recruitment.
  "/bid-night": "/rush",
});

/** Whether an address fits a `NEW_ADDRESS_ROUTES` key, `:name` being one segment. */
export function fitsAddress(pattern, address) {
  const want = pattern.split("/");
  const have = address.split("/");
  return (
    want.length === have.length &&
    want.every(
      (part, index) =>
        part === have[index] || (part.startsWith(":") && have[index] !== ""),
    )
  );
}

/**
 * Today's own settings (`/preferences?section=`) where an outside sign-in
 * comes back to a page the new Settings has built (3F3, #7445): Google
 * Calendar's and Discord's to Linked apps (the API's
 * `GOOGLE_CALENDAR_WEB_RETURNS.linked_apps` and `AUTHOR_LINK_RETURN_PATH`),
 * and Link a sign-in method's to Account (`linkReturnPath` in
 * `lib/auth/link-identity.ts`). With the switch on, each is served from the
 * new page, which finishes the handshake on arrival, so a previewer who
 * pressed Connect there is not dropped on today's page halfway through.
 * The query rides along (`gcal_code`, `handshake`, `linking`, `linkError`).
 * Every other `/preferences` address goes on to the window
 * (`PREFERENCES_REDIRECT`, 3F10 #7452), which leaves these two alone.
 */
export const PREFERENCES_RETURNS = Object.freeze({
  apps: "/settings/linked-apps",
  account: "/settings/account",
});

/**
 * Today's minutes addresses (3B12, #7290): `/meetings/<id>`, a note-taker's
 * `/notes` and the `/transcript`, which links, notifications and Copy link
 * still name. With the switch on, each is served from the new tree's
 * `/x/meetings/[id]` page, which reads the minutes and replaces itself with
 * where the new look opens them (`frapp/events/meeting-address.tsx`):
 * their meeting's page in Calendar, the transcript on it, or a draft in the
 * editor. Minutes it can't place go back to today's page marked for it
 * (`CURRENT_APP_PARAM`), which no rewrite takes. Not a `NEW_FRAPP_ROUTES`
 * entry: `/meetings` itself is no page in either app, and nothing below a
 * meeting's three addresses is served.
 */
export const MEETING_ADDRESSES = Object.freeze([
  "/meetings/:id",
  "/meetings/:id/notes",
  "/meetings/:id/transcript",
]);

/**
 * The parameters a new page has learned to open, so they no longer keep its
 * address on today's page. The Messages pilot (#6450) opens a conversation
 * named by `channel` on `/chat` and `/messages`, since its second step the
 * thread a link names (`thread`), and since its third the message one names
 * (`message`: a copied link, a notification, a search hit), which the
 * conversation goes to as it opens. Messages also opens a new message
 * (`new`, step 2c), where `/chat?new=1` goes (`MOVED_ADDRESS_PARAMS`), and
 * a channel opens with its details beside it once (`pane=details`), where
 * an old link to one channel's settings goes. `preview.spec.ts` holds each
 * list to the route's own parameters less these.
 */
export const LEARNED_ADDRESS_PARAMS = Object.freeze({
  "/messages": Object.freeze(["channel", "thread", "message", "new"]),
  "/chat": Object.freeze(["channel", "thread", "message", "pane"]),
  // Calendar's event page (3A6, #7005): an event, and the one-shot mark
  // that opens its Ask to be excused; and Calendar landing on a day in
  // Schedule (3A3, #7002); a posted meeting's tab and a part of its minutes
  // on its own page (3B2 and 3B4, #7280 and #7287); minutes in the one-page
  // editor (3B6, #7288); Take / Edit attendance over the event (3A7,
  // #7006); a task's page and the Tasks view with whose tasks it shows
  // (3A8 #7007, 3A5 #7004); and New event, New task (`new=task`) and an
  // event's or a task's Edit (3A9, #7008).
  "/events": Object.freeze([
    "event",
    "excuse",
    "day",
    "tab",
    "part",
    "minutes",
    "attend",
    "task",
    "view",
    "whose",
    "new",
    "edit",
    // An open task up for grabs (#7713): `posting` highlights its row in
    // the Tasks view on Whole chapter, where today's Activity opened the
    // manager's panel for it.
    "posting",
    // An event's Duplicate (#7897): New event filled in from that event.
    "duplicate",
    // A task's Reassign (#8003): its Edit with the people picker open.
    "who",
    // A task's page on its own, not beside Calendar's list (#8003).
    "full",
    // Posted minutes with no event on their own page (#7809).
    "meeting",
    // This time last year's Add to calendar or Create task (#7811).
    "suggestion",
  ]),
  // Resources stands in a folder (3C2, #7294): `folder` names it by its
  // place's key, or, on a link from before, by its full name; and opens a
  // file in its viewer (3C7, #7299) by `document`; Upload over a place
  // (`panel=upload`, 3C6, #7298) and a folder's or a file's Who can see
  // (`access`, 3C9, #7301) are the new page's too, and so is its Backwork
  // view (`view=backwork`, 3C12, #7304). Today's last two (3C13, #7305):
  // its Minutes view (`type=minutes`, where `/meetings` and a meeting's way
  // back land) stands in the Minutes folder, and New's Upload (`new=1`)
  // opens Upload over the place, and New minutes (`new=minutes`, #7713)
  // its New minutes pane. `panel=cleanup` with `view=backwork` is the
  // Backwork view's clean-up list (#7713).
  "/documents": Object.freeze([
    "folder",
    "document",
    "panel",
    "access",
    "view",
    "type",
    "new",
  ]),
  // Recruitment opens a prospect beside its board or list (3G3, #7474), and
  // `view=follow-up` (today's Follow up) turns its Follow-up filter on
  // (#7713). Today's New mark (`new`) opens nothing on today's Rush either,
  // and nothing mints it, so it no longer keeps the address there.
  "/rush": Object.freeze(["prospect", "view", "new"]),
  // The Directory (3D2 to 3D4, #7434 to #7436): Actives, Alumni or Invited
  // (`tab`), the sort that also groups (`sort`, today's values where one
  // exists), and a member open beside the list (`member`). New's mark
  // (`new`) opens nothing on today's Directory either, and nothing mints it
  // there (3D7, #7439), so it no longer keeps the address on today's page.
  "/members": Object.freeze(["tab", "member", "sort", "new"]),
  // Your Profile opens a tab (3D7, #7439): `open=points` Points, and
  // `open=service|study` Hours on that view, where today's `/points`,
  // `/service` and `/study` send; `new` with `open=service` (New's Log
  // hours) opens Log hours.
  "/profile": Object.freeze(["open", "new"]),
  // Photos (3H, #7694): an album open in place of the grid (`album`) and
  // its Add photos (`panel=add`), today's two parameters.
  "/photos": Object.freeze(["album", "panel"]),
  // Settings' old links (3F10, #7452): today's Chapter settings rail
  // (`tab`, a row's `page`, a tier, role, group, class or field), a search's
  // `setting`, an old `module` jump, and your own settings' `section` (sent
  // here from `/preferences`, `PREFERENCES_REDIRECT`) open their page in
  // the window (`@repo/hooks/settings-old-links`). A page not built yet
  // goes back to today's, marked for it.
  "/settings": Object.freeze([
    "tab",
    "page",
    "tier",
    "role",
    "group",
    "groups",
    "from",
    "class",
    "field",
    "section",
    "setting",
    "module",
    // Discord import (3H step 5, #7697): `tool=discord-import`, with its
    // `page=issues` and Discord's return (`discord`, `handshake`), opens
    // Chat's Discord import view.
    "tool",
    // A study zone's map editor (#7713), `zone=<id>` or `zone=new`, opens
    // on Study zones in the window. Today's `new` opens nothing on today's
    // Chapter settings and nothing mints it, so it lands on Settings.
    "zone",
    "new",
  ]),
});

/**
 * Today's Activity, whose job Calendar now does (3A5 #7004, 3A8 #7007):
 * with the switch on, a link to a task there (`?task=`, a review's
 * `?review=`, a request for more time's `?extension=`) opens the task's page
 * in Calendar, Everyone's tasks (`?view=everyone`) or a group's copies
 * (`?group=`) open Calendar's Tasks view on Whole chapter, and Activity
 * itself the Tasks view on Mine, and New task (`?new=1`) Calendar's New
 * task (`?new=task`, 3A9 #7008). `/tasks` already sends everything on to
 * `/activity`. A posting (`?posting=`, #7713) opens the Tasks view on
 * Whole chapter with its Up for grabs row picked out (`POSTING_ADDRESS`),
 * and a feed item (`?item=`), an in-page bookmark nothing outside mints,
 * lands on the Tasks view like Activity itself.
 * Plain keys, as `WEB_ADDRESS_PARAMS.activity` names them; `preview.spec.ts`
 * keeps them equal.
 */
export const MOVED_TASK_PARAMS = Object.freeze(["task", "review", "extension"]);
/** Activity's open task up for grabs (`?posting=`, #7713). */
export const POSTING_PARAM = "posting";
/** Where a posting opens: its row on the chapter's Tasks view. */
export const POSTING_ADDRESS = `/events?view=tasks&whose=chapter&${POSTING_PARAM}=:${POSTING_PARAM}`;
/** New task on today's Activity (`?new=1`), and Calendar's (`?new=task`, 3A9). */
export const NEW_TASK_INTENT = "task";
/** Activity's parameters that name the chapter's tasks, not the viewer's. */
export const CHAPTER_TASK_PARAMS = Object.freeze(["view", "group"]);

/** With the switch on, `/activity` addresses Calendar can open go there. */
function movedActivityRedirects() {
  const kept = [{ type: "query", key: CURRENT_APP_PARAM }];
  return [
    {
      source: "/activity",
      has: [
        ...ON,
        {
          type: "query",
          key: POSTING_PARAM,
          value: `(?<${POSTING_PARAM}>[^&]+)`,
        },
      ],
      missing: kept,
      destination: POSTING_ADDRESS,
      permanent: false,
    },
    {
      source: "/activity",
      has: [...ON, { type: "query", key: "new" }],
      missing: kept,
      destination: `/events?new=${NEW_TASK_INTENT}`,
      permanent: false,
    },
    ...MOVED_TASK_PARAMS.map((key) => ({
      source: "/activity",
      has: [...ON, { type: "query", key, value: "(?<task>[^&]+)" }],
      missing: kept,
      destination: "/events?task=:task",
      permanent: false,
    })),
    ...CHAPTER_TASK_PARAMS.map((key) => ({
      source: "/activity",
      has: [...ON, { type: "query", key }],
      missing: kept,
      destination: "/events?view=tasks&whose=chapter",
      permanent: false,
    })),
    {
      source: "/activity",
      has: ON,
      missing: kept,
      destination: "/events?view=tasks",
      permanent: false,
    },
    // And back: a task's page or the Tasks view opened where today's app
    // answers (another browser, after leaving the preview, or the gate's
    // way out marked for today's app) opens on Activity.
    ...[
      { missing: ON },
      { has: [{ type: "query", key: CURRENT_APP_PARAM }] },
    ].flatMap((today) => [
      {
        source: "/events",
        has: [
          ...(today.has ?? []),
          { type: "query", key: "new", value: NEW_TASK_INTENT },
        ],
        ...(today.missing ? { missing: today.missing } : {}),
        destination: "/activity?new=1",
        permanent: false,
      },
      {
        source: "/events",
        has: [
          ...(today.has ?? []),
          { type: "query", key: "task", value: "(?<task>[^&]+)" },
        ],
        ...(today.missing ? { missing: today.missing } : {}),
        destination: "/activity?task=:task",
        permanent: false,
      },
      {
        source: "/events",
        has: [
          ...(today.has ?? []),
          { type: "query", key: "view", value: "tasks" },
        ],
        ...(today.missing ? { missing: today.missing } : {}),
        destination: "/activity",
        permanent: false,
      },
    ]),
  ];
}

/**
 * Backwork (3C12 and 3C13, #7304 and #7305): with the switch on, today's
 * `/backwork` opens Resources' Backwork view, `/documents?view=backwork`.
 * Its panels (`?panel=`, #7713) go to theirs: the clean-up list to the
 * view's own (`BACKWORK_PANELS.cleanup`), and today's single-file Upload to
 * the new look's upload, `/backwork/upload` (which takes PDFs only until
 * #7835). And back: the view's address where today's app answers (another
 * browser, after leaving the preview, or marked for today's app) opens
 * today's `/backwork`, its panel riding along, since today's Documents has
 * no Backwork view. `/backwork/upload` keeps its address in both apps.
 */
export const BACKWORK_VIEW_ADDRESS = "/documents?view=backwork";

/** Today's Backwork panels (`?panel=`), each with where it opens now. */
export const BACKWORK_PANELS = Object.freeze({
  upload: "/backwork/upload",
  cleanup: `${BACKWORK_VIEW_ADDRESS}&panel=cleanup`,
});

function backworkRedirects() {
  const notToday = [{ type: "query", key: CURRENT_APP_PARAM }];
  return [
    ...Object.entries(BACKWORK_PANELS).map(([panel, destination]) => ({
      source: "/backwork",
      has: [...ON, { type: "query", key: "panel", value: panel }],
      missing: notToday,
      destination,
      permanent: false,
    })),
    {
      source: "/backwork",
      has: ON,
      missing: notToday,
      destination: BACKWORK_VIEW_ADDRESS,
      permanent: false,
    },
    ...[
      { missing: ON },
      { has: [{ type: "query", key: CURRENT_APP_PARAM }] },
    ].map((today) => ({
      source: "/documents",
      has: [
        ...(today.has ?? []),
        { type: "query", key: "view", value: "backwork" },
      ],
      ...(today.missing ? { missing: today.missing } : {}),
      destination: "/backwork",
      permanent: false,
    })),
  ];
}

/**
 * Addresses that name something only today's page can open (a conversation,
 * an event, a folder, a "new message" intent), by the query parameters that
 * name it. While the new page can't open them, they stay on today's page
 * even with the switch on, so a link or a notification never lands on an
 * empty new page. Each route's list empties as its new page learns them
 * (`LEARNED_ADDRESS_PARAMS`).
 * The keys are each route's `WEB_ADDRESS_PARAMS` and the `new` mark from
 * `@repo/validation` (`web-addresses.ts`), written out because Node loads
 * this file; `preview.spec.ts` keeps them equal.
 */
export const LEGACY_ADDRESS_PARAMS = Object.freeze({
  "/messages": Object.freeze([]),
  "/chat": Object.freeze([]),
  "/events": Object.freeze([]),
  "/documents": Object.freeze([]),
  "/members": Object.freeze([]),
  "/rush": Object.freeze([]),
  "/profile": Object.freeze([]),
  "/settings": Object.freeze([]),
});

/**
 * Parameters whose job another page of the new tree does (#7713), by route:
 * with the switch on, the address goes there (`movedAddressRedirects`), so
 * they keep it on today's page no longer. Today's hour grid
 * (`/events?hours=<day>`) opens that day in Schedule (`day`); Google
 * Calendar's sign-in return (`GOOGLE_CALENDAR_RETURN_PARAMS`) goes to
 * Linked apps, which spends the one-time code, its query riding along; and
 * the points ledger on one member (`/settings?member=`) opens that member
 * in the Directory, whose pane shows their points and Adjust.
 *
 * Chat's (#6450): New message on today's chat (`/chat?new=1`) is Messages'
 * New message (`/messages?new=1`); today's chapter wizard
 * (`/chat?setup=chapter`, `CREATE_CHAPTER_PATH`, where today's `/join`'s
 * Start a chapter goes) is founding a chapter, `/found` (Cutover 4.4,
 * #6562); and one channel's settings (`/settings?channel=<id>`, where
 * `/chat-admin?channel=` redirects) opens that channel with its details
 * beside it, where whoever may manage channels changes it (#7833, #7899).
 */
export const MOVED_ADDRESS_PARAMS = Object.freeze({
  "/events": Object.freeze(["hours", "gcal", "gcal_code", "gcal_state"]),
  "/settings": Object.freeze(["member", "channel"]),
  "/chat": Object.freeze(["new", "setup"]),
});

/**
 * Where Chat's moved parameters go (`MOVED_ADDRESS_PARAMS`), written out
 * because Node loads this file; `preview.spec.ts` holds each to its
 * constant (`CREATE_CHAPTER_PATH`, `CHAT_DETAILS_PANE`, New's mark) and
 * `flip-map.ts` reads them.
 */
export const CHAT_MOVES = Object.freeze({
  newMessage: Object.freeze({ match: "new=1", to: "/messages?new=1" }),
  wizard: Object.freeze({ match: "setup=chapter", to: "/found" }),
  channelSettings: Object.freeze({
    match: "channel",
    to: "/chat?channel=:channel&pane=details",
  }),
});

function movedAddressRedirects() {
  const notToday = { type: "query", key: CURRENT_APP_PARAM };
  return [
    {
      // `day` missing too: the query rides along, so the redirect's own
      // address still has `hours`, and must not be taken again.
      source: "/events",
      has: [...ON, { type: "query", key: "hours", value: "(?<hours>[^&]+)" }],
      missing: [notToday, { type: "query", key: "day" }],
      destination: "/events?day=:hours",
      permanent: false,
    },
    {
      source: "/events",
      has: [...ON, { type: "query", key: "gcal" }],
      missing: [notToday],
      destination: PREFERENCES_RETURNS.apps,
      permanent: false,
    },
    {
      source: "/settings",
      has: [...ON, { type: "query", key: "member", value: "(?<member>[^&]+)" }],
      missing: [notToday],
      destination: "/members?member=:member",
      permanent: false,
    },
    {
      source: "/settings",
      has: [
        ...ON,
        { type: "query", key: "channel", value: "(?<channel>[^&]+)" },
      ],
      missing: [notToday],
      destination: CHAT_MOVES.channelSettings.to,
      permanent: false,
    },
    {
      source: "/chat",
      has: [...ON, { type: "query", key: "new", value: "1" }],
      missing: [notToday],
      destination: CHAT_MOVES.newMessage.to,
      permanent: false,
    },
    {
      source: "/chat",
      has: [...ON, { type: "query", key: "setup", value: "chapter" }],
      missing: [notToday],
      destination: CHAT_MOVES.wizard.to,
      permanent: false,
    },
  ];
}

/**
 * Your own settings in today's app, `/preferences?section=`: with the switch
 * on, sent to Settings with its query (3F10, #7452), where the window opens
 * the section's page, or sends a page not built yet back here marked for
 * today's app (`CURRENT_APP_PARAM`), which this rule leaves alone.
 */
export const PREFERENCES_REDIRECT = Object.freeze({
  from: "/preferences",
  to: "/settings",
});

/**
 * In the query, keeps any address on today's app whatever the cookie says: no
 * rewrite takes an address that carries it. The gate leaves by it when the
 * cookie can't be cleared (`preview-gate.tsx`), where a plain reload would be
 * rewritten straight back.
 */
export const CURRENT_APP_PARAM = "frapp_new";

const ON = [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }];

/**
 * `beforeFiles` rewrites: with the cookie on, each real URL is served from its
 * `/x` page, a public one (`PUBLIC_ROUTES`) included. `beforeFiles`, because the legacy page at the same path would
 * otherwise win.
 *
 * The second rule is `:path+`, one segment or more: `:path*` also matches the
 * route itself, and would take every address the first rule leaves to today's
 * page.
 *
 * An `OPEN_ROUTES` page is served from its `/x` page with no condition:
 * today's app has nothing there to keep.
 */
export function newFrappRewrites() {
  return [
    ...[...NEW_FRAPP_ROUTES, ...PUBLIC_ROUTES].flatMap((route) => [
      {
        source: route,
        has: ON,
        ...missingParams(route),
        destination: `${NEW_FRAPP_PREFIX}${route}`,
      },
      {
        source: `${route}/:path+`,
        has: ON,
        ...missingParams(),
        destination: `${NEW_FRAPP_PREFIX}${route}/:path+`,
      },
    ]),
    ...Object.entries(PREFERENCES_RETURNS).map(([section, page]) => ({
      source: "/preferences",
      has: [...ON, { type: "query", key: "section", value: section }],
      ...missingParams(),
      destination: `${NEW_FRAPP_PREFIX}${page}`,
    })),
    ...MEETING_ADDRESSES.map((source) => ({
      source,
      has: ON,
      ...missingParams(),
      destination: `${NEW_FRAPP_PREFIX}${source}`,
    })),
    ...Object.entries(SIGN_IN_ROUTES).map(([source, page]) => ({
      source,
      has: ON,
      ...missingParams(),
      destination: `${NEW_FRAPP_PREFIX}${page}`,
    })),
    ...OPEN_ROUTES.flatMap((route) => [
      { source: route, destination: `${NEW_FRAPP_PREFIX}${route}` },
      {
        source: `${route}/:path+`,
        destination: `${NEW_FRAPP_PREFIX}${route}/:path+`,
      },
    ]),
  ];
}

/**
 * A rewrite applies only when none of these is in the query: the mark for
 * today's app, and for the route itself the keys only today's page can open.
 */
function missingParams(route) {
  const keys = [CURRENT_APP_PARAM, ...(LEGACY_ADDRESS_PARAMS[route] ?? [])];
  return { missing: keys.map((key) => ({ type: "query", key })) };
}

/**
 * Without the cookie, `/x/...` goes to the real URL (the legacy page), so
 * nobody but a previewing account ever sees the new app.
 */
export function newFrappRedirects() {
  return [
    ...movedActivityRedirects(),
    ...backworkRedirects(),
    ...movedAddressRedirects(),
    {
      source: NO_ACCESS_HOME.from,
      has: ON,
      missing: [{ type: "query", key: CURRENT_APP_PARAM }],
      destination: NO_ACCESS_HOME.to,
      permanent: false,
    },
    {
      source: PREFERENCES_REDIRECT.from,
      has: ON,
      // An outside sign-in's return (`PREFERENCES_RETURNS`) stays at its
      // address, where a rewrite serves the page that finishes it (3F3).
      missing: [
        { type: "query", key: CURRENT_APP_PARAM },
        ...Object.keys(PREFERENCES_RETURNS).map((section) => ({
          type: "query",
          key: "section",
          value: section,
        })),
      ],
      destination: PREFERENCES_REDIRECT.to,
      permanent: false,
    },
    // First, so `/x/settings/appearance` without the cookie isn't sent to an
    // address today's app has no page at.
    ...Object.entries(NEW_ADDRESS_ROUTES).flatMap(([address, lands]) => [
      {
        source: `${NEW_FRAPP_PREFIX}${address}`,
        missing: ON,
        destination: lands,
        permanent: false,
      },
      { source: address, missing: ON, destination: lands, permanent: false },
      {
        source: address,
        has: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: lands,
        permanent: false,
      },
    ]),
    {
      source: FOUND_TODAY.from,
      missing: ON,
      destination: FOUND_TODAY.to,
      permanent: false,
    },
    {
      source: FOUND_TODAY.from,
      has: [{ type: "query", key: CURRENT_APP_PARAM }],
      destination: FOUND_TODAY.to,
      permanent: false,
    },
    {
      source: NEW_FRAPP_PREFIX,
      missing: ON,
      destination: "/",
      permanent: false,
    },
    {
      source: `${NEW_FRAPP_PREFIX}/:path*`,
      missing: ON,
      destination: "/:path*",
      permanent: false,
    },
  ];
}

/** The real URL for a new-app path: `/x/messages` reads as `/messages`. */
export function realPathFor(pathname) {
  if (pathname === NEW_FRAPP_PREFIX) return "/";
  return pathname.startsWith(`${NEW_FRAPP_PREFIX}/`)
    ? pathname.slice(NEW_FRAPP_PREFIX.length)
    : pathname;
}

/**
 * Where leaving the preview lands, for a new-app path: the same real URL in
 * today's app, today's nearest page from one only the new app has an
 * address for, or "/" from a preview-only page.
 */
export function currentAppPathFor(pathname) {
  const real = realPathFor(pathname);
  const address = Object.keys(NEW_ADDRESS_ROUTES).find((pattern) =>
    fitsAddress(pattern, real),
  );
  if (address) return NEW_ADDRESS_ROUTES[address];
  const previewOnly = PREVIEW_ONLY_ROUTES.some(
    (route) => real === route || real.startsWith(`${route}/`),
  );
  return previewOnly ? "/" : real;
}

/** The same address, marked to stay on today's app (`CURRENT_APP_PARAM`). */
export function currentAppAddress(pathname, search) {
  const query = new URLSearchParams(search);
  query.set(CURRENT_APP_PARAM, "0");
  return `${pathname}?${query}`;
}

/** Sets or clears the cookie in this browser. A year, like a preference. */
export function writeNewFrappCookie(on) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = on
    ? `${NEW_FRAPP_COOKIE}=1; path=/; max-age=31536000; samesite=lax${secure}`
    : `${NEW_FRAPP_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
}

/** Whether this browser has the cookie on. */
export function readNewFrappCookie() {
  return document.cookie
    .split("; ")
    .some((pair) => pair === `${NEW_FRAPP_COOKIE}=1`);
}
