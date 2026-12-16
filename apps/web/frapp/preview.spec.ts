import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import {
  matchHas,
  prepareDestination,
} from "next/dist/shared/lib/router/utils/prepare-destination";
import { GOOGLE_CALENDAR_RETURN_PARAMS } from "@repo/hooks";
import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import {
  oldSettingsWebLink,
  oldSettingsWebPath,
} from "@repo/hooks/settings-old-links";
import nextConfig from "../next.config.js";
import { CREATE_CHAPTER_PATH } from "../lib/auth/join-visit";
import { MINUTES_DOCUMENTS_HREF } from "../components/documents/document-links";
import { newIntentHref } from "../components/layout/new-intent-href";
import { newIntentPath, PLACE_PATHS } from "./shell/pages";
import { uploadPath } from "./resources/resource-paths";
import { calendarPostingPath } from "./tasks/task-paths";
import {
  CHAT_DETAILS_PANE,
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
  webAddressRow,
} from "@repo/validation/web-addresses";
import {
  DOCUMENTS_TYPE_PARAM,
  MINUTES_TYPE_PARAM_VALUE,
} from "@repo/validation/document-links";
import {
  BACKWORK_PANELS,
  BACKWORK_VIEW_ADDRESS,
  CHAPTER_TASK_PARAMS,
  CURRENT_APP_PARAM,
  LEARNED_ADDRESS_PARAMS,
  MOVED_TASK_PARAMS,
  LEGACY_ADDRESS_PARAMS,
  MEETING_ADDRESSES,
  MOVED_ADDRESS_PARAMS,
  NEW_FRAPP_COOKIE,
  NEW_FRAPP_ROUTES,
  FOUND_TODAY,
  NEW_ADDRESS_ROUTES,
  POSTING_ADDRESS,
  POSTING_PARAM,
  OPEN_ROUTES,
  PREFERENCES_REDIRECT,
  PREFERENCES_RETURNS,
  PREVIEW_ONLY_ROUTES,
  PUBLIC_ROUTES,
  CHAT_MOVES,
  currentAppAddress,
  currentAppPathFor,
  newFrappRedirects,
  newFrappRewrites,
  realPathFor,
} from "./preview.js";

/**
 * The new Frapp preview's routing (#6443): only a browser with the cookie on
 * is served the new app, at the real URL, and `/x` itself never shows to
 * anyone else.
 */
describe("new Frapp preview routing", () => {
  it("serves /messages and everything under it from /x, only with the cookie on", () => {
    const on = [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }];
    expect(newFrappRewrites().slice(0, 2)).toEqual([
      {
        source: "/messages",
        has: on,
        // `channel`, `thread`, `message` and `new` are the new Messages'
        // own address (#6450), so nothing is left to today's page.
        missing: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: "/x/messages",
      },
      {
        source: "/messages/:path+",
        has: on,
        missing: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: "/x/messages/:path+",
      },
    ]);
    // The component gallery (#6445): no page of today's app sits at this
    // address, so it has no parameters to leave to one.
    const members = newFrappRewrites().slice(0, NEW_FRAPP_ROUTES.length * 2);
    expect(members.slice(-2)).toEqual([
      {
        source: "/gallery",
        has: on,
        missing: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: "/x/gallery",
      },
      {
        source: "/gallery/:path+",
        has: on,
        missing: [{ type: "query", key: CURRENT_APP_PARAM }],
        destination: "/x/gallery/:path+",
      },
    ]);
  });

  // The shell (#6447): every row of the new sidebar and every menu of it
  // opens a page of the new tree, so each of those addresses is served from
  // /x with the switch on, by the same two rules.
  it.each([...NEW_FRAPP_ROUTES, ...PUBLIC_ROUTES])(
    "serves %s from /x by both rules",
    (route) => {
      const sources = newFrappRewrites().map((rule) => rule.source);
      expect(sources).toContain(route);
      expect(sources).toContain(`${route}/:path+`);
    },
  );

  // What Next's own router does with the rules, not what the rules look like:
  // `/messages/:path*` read as "everything under it" and still took every
  // address the first rule had left to today's page.
  describe("as Next matches it", () => {
    const ON = `${NEW_FRAPP_COOKIE}=1`;

    it.each([
      ["/messages", "/x/messages"],
      ["/messages/a", "/x/messages/a"],
      ["/messages/a/b", "/x/messages/a/b"],
      ["/gallery", "/x/gallery"],
      // A conversation the new chat opens itself (#6450).
      ["/messages?channel=x", "/x/messages"],
      ["/chat?channel=x", "/x/chat"],
      // A link to a message, which the new chat goes to (#6450).
      ["/messages?message=x", "/x/messages"],
      ["/messages?channel=x&message=y", "/x/messages"],
      ["/chat?channel=x&message=y", "/x/chat"],
      // An event, and its Ask to be excused, on the new event page (#7005).
      ["/events?event=x", "/x/events"],
      ["/events?event=x&excuse=1", "/x/events"],
      // Its Take / Edit attendance (#7006).
      ["/events?event=x&attend=1", "/x/events"],
      // A day in Calendar's Schedule (#7002).
      ["/events?day=2026-12-06", "/x/events"],
      ["/documents?folder=f1", "/x/documents"],
      // A new message, which the new Messages writes itself (#6450).
      ["/messages?new=1", "/x/messages"],
      ["/messages?channel=x&new=1", "/x/messages"],
      // The shell's placeholders (#6447), at today's addresses.
      ["/chat", "/x/chat"],
      ["/events", "/x/events"],
      ["/documents", "/x/documents"],
      ["/members", "/x/members"],
      ["/rush", "/x/rush"],
      ["/ask", "/x/ask"],
      ["/profile", "/x/profile"],
      // Your Profile opens a tab, and New's Log hours (3D7, #7439).
      ["/profile?open=points", "/x/profile"],
      ["/profile?open=study", "/x/profile"],
      ["/profile?open=service&new=1", "/x/profile"],
      // New's mark opens nothing on either Directory (3D7, #7439).
      ["/members?new=1", "/x/members"],
      ["/settings", "/x/settings"],
      // A page of Settings with its own address (#6720).
      ["/settings/appearance", "/x/settings/appearance"],
      ["/whats-new", "/x/whats-new"],
      // Recruitment's public pages (3G9, #7422), signed out or in.
      ["/f/sigma-spring", "/x/f/sigma-spring"],
      ["/f/sigma-spring?src=quad", "/x/f/sigma-spring"],
      ["/withdraw", "/x/withdraw"],
      // Recruitment opens a prospect beside its board (3G3, #7474).
      ["/rush?prospect=x", "/x/rush"],
      // New event, New task and Edit are Calendar's own (3A9, #7008).
      ["/events?new=1", "/x/events"],
      ["/events?new=task", "/x/events"],
      ["/events?event=x&edit=1", "/x/events"],
      // Resources opens a file in its viewer (3C7, #7299).
      ["/documents?document=x", "/x/documents"],
      // Upload and Who can see are the new page's (3C6 #7298, 3C9 #7301).
      ["/documents?folder=f1&panel=upload", "/x/documents"],
      ["/documents?access=x", "/x/documents"],
      // Backwork is Resources' second view, and its bulk upload a page of
      // the new tree (3C12 and 3C13, #7304 and #7305).
      ["/documents?view=backwork", "/x/documents"],
      ["/backwork/upload", "/x/backwork/upload"],
      // Today's Minutes view and New's Upload are the new page's (3C13,
      // #7305): it stands in the Minutes folder, and opens Upload.
      ["/documents?type=minutes", "/x/documents"],
      ["/documents?type=x", "/x/documents"],
      ["/documents?new=1", "/x/documents"],
      ["/documents?folder=f1&new=1", "/x/documents"],
      // Where Google Calendar's, Discord's and Link a sign-in method's
      // returns land, on Settings' built pages (3F3, #7445).
      ["/preferences?section=apps", "/x/settings/linked-apps"],
      [
        "/preferences?section=apps&gcal=confirm&gcal_code=c&gcal_state=s",
        "/x/settings/linked-apps",
      ],
      [
        "/preferences?section=apps&discord=pending&handshake=h",
        "/x/settings/linked-apps",
      ],
      ["/preferences?section=account&linking=google", "/x/settings/account"],
      [
        "/preferences?section=account&linking=apple&linkError=x",
        "/x/settings/account",
      ],
      // Settings' old links open their page in the window (3F10, #7452):
      // the window's own page reads the query and goes on to the page.
      ["/settings?tab=roles", "/x/settings"],
      ["/settings?tab=org&page=mark", "/x/settings"],
      ["/settings?tab=roles&tier=t1", "/x/settings"],
      ["/settings?tab=chat&page=reports", "/x/settings"],
      ["/settings?section=chat", "/x/settings"],
      // The last of today's parameters, given a home by #7713: Recruitment's
      // Follow up (`view`), New minutes on Resources, a study zone's editor
      // in the window, and New's marks nothing reads.
      ["/rush?view=follow-up", "/x/rush"],
      ["/rush?new=1", "/x/rush"],
      ["/documents?type=minutes&new=minutes", "/x/documents"],
      ["/documents?new=minutes", "/x/documents"],
      ["/documents?view=backwork&panel=cleanup", "/x/documents"],
      ["/settings?tab=geofences&page=study-zones&zone=z1", "/x/settings"],
      ["/settings?tab=roles&new=1", "/x/settings"],
      ["/events?view=tasks&whose=chapter&posting=p1", "/x/events"],
    ])("with the cookie on, %s is served from %s", (address, served) => {
      expect(servedFrom(newFrappRewrites(), address, ON)).toBe(served);
    });

    it.each([
      "/messagesx",
      // Today's Backwork panels are redirected, not served (#7713).
      "/backwork?panel=upload",
      "/backwork?panel=cleanup",
      // Pages the new tree doesn't serve.
      "/activity",
      "/eventsx",
      // Today's other settings, until Settings' old-link map (3F10).
      "/preferences",
      "/preferences?section=invoices",
      "/preferences?section=notifications",
      "/preferences?section=apps&frapp_new=0",
    ])("with the cookie on, %s stays on today's page", (address) => {
      expect(servedFrom(newFrappRewrites(), address, ON)).toBeNull();
    });

    // The gate's way out when it can't clear the cookie (`preview-gate.tsx`):
    // if a rewrite took this address too, the gate would be sent back to
    // itself.
    it.each([
      ["/messages", ""],
      ["/messages", "?channel=x"],
      ["/messages/a", ""],
      ["/messages/a/b", "?page=2"],
    ])(
      "with the cookie on, %s%s marked for today's app stays there",
      (pathname, search) => {
        const address = currentAppAddress(pathname, search);
        expect(new URL(address, "http://frapp.test").pathname).toBe(pathname);
        for (const [key, value] of new URLSearchParams(search)) {
          expect(
            new URL(address, "http://frapp.test").searchParams.get(key),
          ).toBe(value);
        }
        expect(servedFrom(newFrappRewrites(), address, ON)).toBeNull();
      },
    );

    // `/gallery` has no page in today's app, so "stays" there is a 404: the
    // gallery is preview only.
    it.each([
      "/messages",
      "/messages/a",
      "/messages?channel=x",
      "/gallery",
      // Every real prospect keeps today's public pages until the flip.
      "/f/sigma-spring",
      "/withdraw",
      "/preferences?section=apps",
      "/preferences?section=account&linking=google",
    ])("without the cookie, %s stays on today's page", (address) => {
      expect(servedFrom(newFrappRewrites(), address, "")).toBeNull();
      expect(
        servedFrom(newFrappRewrites(), address, `${NEW_FRAPP_COOKIE}=0`),
      ).toBeNull();
    });

    it.each([
      ["/x", "/"],
      ["/x/messages", "/messages"],
      ["/x/messages/a", "/messages/a"],
      ["/x/gallery", "/gallery"],
      // An address only the new app has (#6720) goes to today's nearest
      // page, never on to a 404: Back after leaving, or a link opened in a
      // browser that isn't previewing.
      ["/x/settings/appearance", "/preferences"],
      ["/settings/appearance", "/preferences"],
    ])("without the cookie, %s is sent to %s", (address, sent) => {
      expect(servedFrom(newFrappRedirects(), address, "")).toBe(sent);
    });

    it("sends an address only the new app has to today's page when it is marked for today's app", () => {
      expect(
        servedFrom(
          newFrappRedirects(),
          `/settings/appearance?${CURRENT_APP_PARAM}=0`,
          ON,
        ),
      ).toBe("/preferences");
      // And leaves today's own Settings alone.
      expect(servedFrom(newFrappRedirects(), "/settings", "")).toBeNull();
    });

    // The bid page (#6561): the API emails real prospects `/bid#<token>`,
    // and today's app has no page there, so it is served to every browser,
    // cookie or not, and nothing beside it leaves the switch.
    // And the paper bid's confirm (#6561): its yes saves a seat and sends
    // no invite email, which today's page still promises.
    it.each([
      ["/bid", "/x/bid"],
      ["/bid?src=email", "/x/bid"],
      [`/bid?${CURRENT_APP_PARAM}=0`, "/x/bid"],
      ["/recruitment/confirm", "/x/recruitment/confirm"],
      [`/recruitment/confirm?${CURRENT_APP_PARAM}=0`, "/x/recruitment/confirm"],
    ])("cookie or not, %s is served from %s", (address, served) => {
      for (const cookie of [ON, "", `${NEW_FRAPP_COOKIE}=0`]) {
        expect(servedFrom(newFrappRewrites(), address, cookie)).toBe(served);
      }
    });

    it.each(["/bid-night", "/bidx", "/rush", "/recruitment", "/recruitment/x"])(
      "without the cookie, %s is not served as an open page",
      (address) => {
        expect(servedFrom(newFrappRewrites(), address, "")).toBeNull();
      },
    );

    it("sends /x/bid without the cookie to /bid, which then serves it", () => {
      expect(servedFrom(newFrappRedirects(), "/x/bid", "")).toBe("/bid");
      expect(servedFrom(newFrappRedirects(), "/bid", "")).toBeNull();
      expect(
        servedFrom(newFrappRedirects(), "/x/recruitment/confirm", ""),
      ).toBe("/recruitment/confirm");
      expect(
        servedFrom(newFrappRedirects(), "/recruitment/confirm", ""),
      ).toBeNull();
    });

    it.each([
      "/x",
      "/x/messages",
      "/x/settings/appearance",
      "/settings/appearance",
    ])("with the cookie on, %s is not sent away", (address) => {
      expect(servedFrom(newFrappRedirects(), address, ON)).toBeNull();
    });
  });

  // A DM link, a notification or "New message" names something only today's
  // page could open, so it stayed there until the new page could (#6443
  // review). Since the pilot's step 2c the new Messages opens all of them.
  it("keeps every address today's Messages owns off the new page, but what it has learned", () => {
    expect(LEGACY_ADDRESS_PARAMS["/messages"]).toEqual([]);
    expect([...LEGACY_ADDRESS_PARAMS["/messages"]].sort()).toEqual(
      [
        ...Object.values(WEB_ADDRESS_PARAMS.messages),
        ONE_SHOT_ADDRESS_PARAMS.new,
      ]
        .filter((key) => !LEARNED_ADDRESS_PARAMS["/messages"].includes(key))
        .sort(),
    );
  });

  // The Messages pilot (#6450) opens a conversation by its `channel`, since
  // its second step a thread in it, and since its third a message in it, on
  // both chat addresses. Messages also writes a new message (`new`).
  it("serves a link that names a conversation, its thread or a message from the new chat", () => {
    expect(LEARNED_ADDRESS_PARAMS).toEqual({
      "/messages": ["channel", "thread", "message", "new"],
      "/chat": ["channel", "thread", "message", "pane"],
      "/events": [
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
        "posting",
        "duplicate",
        "who",
        "full",
        "meeting",
        "suggestion",
      ],
      "/documents": [
        "folder",
        "document",
        "panel",
        "access",
        "view",
        "type",
        "new",
      ],
      "/rush": ["prospect", "view", "new"],
      "/members": ["tab", "member", "sort", "new"],
      "/profile": ["open", "new"],
      "/photos": ["album", "panel"],
      "/settings": [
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
        "tool",
        "zone",
        "new",
      ],
    });
    expect(WEB_ADDRESS_PARAMS.rush.prospect).toBe("prospect");
    expect(Object.values(WEB_ADDRESS_PARAMS.members)).toEqual([
      "tab",
      "member",
      "sort",
    ]);
    expect(WEB_ADDRESS_PARAMS.chat.message).toBe("message");
    expect(WEB_ADDRESS_PARAMS.messages.message).toBe("message");
    expect(WEB_ADDRESS_PARAMS.chat.thread).toBe("thread");
    expect(WEB_ADDRESS_PARAMS.chat.channel).toBe("channel");
    expect(WEB_ADDRESS_PARAMS.messages.channel).toBe("channel");
  });

  // The same for every placeholder the shell added (#6447): an address
  // that names an event, a folder, a member or a setting is a link or a
  // notification, and it opens today's page until the new one can.
  it.each(
    Object.entries({
      "/chat": WEB_ADDRESS_PARAMS.chat,
      "/events": WEB_ADDRESS_PARAMS.events,
      "/documents": WEB_ADDRESS_PARAMS.documents,
      "/members": WEB_ADDRESS_PARAMS.members,
      "/rush": WEB_ADDRESS_PARAMS.rush,
      "/profile": WEB_ADDRESS_PARAMS.profile,
      "/settings": WEB_ADDRESS_PARAMS.settings,
    }),
  )(
    "keeps every address today's %s owns off the new placeholder",
    (route, params) => {
      const kept: Readonly<Record<string, readonly string[]>> =
        LEGACY_ADDRESS_PARAMS;
      const learned: Readonly<Record<string, readonly string[]>> =
        LEARNED_ADDRESS_PARAMS;
      const moved: Readonly<Record<string, readonly string[]>> =
        MOVED_ADDRESS_PARAMS;
      expect([...(kept[route] ?? [])].sort()).toEqual(
        [...Object.values(params), ONE_SHOT_ADDRESS_PARAMS.new]
          .filter((key) => !(learned[route] ?? []).includes(key))
          .filter((key) => !(moved[route] ?? []).includes(key))
          .sort(),
      );
    },
  );

  // Chat's last parameters (#6450): each move names the address today's
  // page acts on, and its target opens what it is sent.
  it("moves today's chat's New message, chapter wizard and channel settings", () => {
    const wizard = new URL(CREATE_CHAPTER_PATH, "https://example.test");
    expect(CHAT_MOVES.wizard.match).toBe(
      `${[...wizard.searchParams.keys()][0]}=${wizard.searchParams.get("setup")}`,
    );
    expect(FOUND_TODAY.from).toBe(CHAT_MOVES.wizard.to);
    expect(CHAT_MOVES.newMessage).toEqual({
      match: `${ONE_SHOT_ADDRESS_PARAMS.new}=1`,
      to: `/messages?${ONE_SHOT_ADDRESS_PARAMS.new}=1`,
    });
    expect(CHAT_MOVES.channelSettings).toEqual({
      match: WEB_ADDRESS_PARAMS.settings.channel,
      to: `/chat?${WEB_ADDRESS_PARAMS.chat.channel}=:channel&${ONE_SHOT_ADDRESS_PARAMS.pane}=${CHAT_DETAILS_PANE}`,
    });
    expect(MOVED_ADDRESS_PARAMS["/chat"]).toEqual(["new", "setup"]);
    expect(MOVED_ADDRESS_PARAMS["/settings"]).toContain("channel");
  });

  it("sends /found to today's chapter wizard where today's app answers (4.4, #6562)", () => {
    expect(FOUND_TODAY.to).toBe(CREATE_CHAPTER_PATH);
    expect(NEW_FRAPP_ROUTES).toContain(FOUND_TODAY.from);
    const rules = newFrappRedirects().filter(
      (rule) => rule.source === FOUND_TODAY.from,
    );
    expect(rules).toEqual([
      expect.objectContaining({
        destination: CREATE_CHAPTER_PATH,
        missing: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
      }),
      expect.objectContaining({
        destination: CREATE_CHAPTER_PATH,
        has: [{ type: "query", key: CURRENT_APP_PARAM }],
      }),
    ]);
  });

  it("keeps the public pages apart from the member's pages", () => {
    for (const route of PUBLIC_ROUTES) {
      expect(NEW_FRAPP_ROUTES).not.toContain(route);
    }
  });

  it("keeps the pages served to every browser off every other list", () => {
    for (const route of OPEN_ROUTES) {
      expect(NEW_FRAPP_ROUTES).not.toContain(route);
      expect(PUBLIC_ROUTES).not.toContain(route);
      expect(PREVIEW_ONLY_ROUTES).not.toContain(route);
      expect(Object.keys(NEW_ADDRESS_ROUTES)).not.toContain(route);
      // Leaving the preview from it stays on it: it is the same page.
      expect(currentAppPathFor(`/x${route}`)).toBe(route);
    }
  });

  it("keeps only addresses the new app serves", () => {
    for (const route of Object.keys(LEGACY_ADDRESS_PARAMS)) {
      expect(NEW_FRAPP_ROUTES).toContain(route);
    }
  });

  it("sends /x back to the real URL without the cookie", () => {
    // After Activity's moved addresses and the redirects for addresses only
    // the new app has.
    const own =
      MOVED_TASK_PARAMS.length +
      CHAPTER_TASK_PARAMS.length +
      // A posting (#7713), New task, the Tasks view, and six ways back.
      9 +
      // Backwork: each panel (#7713), the view, and two ways back.
      Object.keys(BACKWORK_PANELS).length +
      3 +
      // Hours, Google Calendar's return and the ledger's member (#7713).
      3 +
      // A channel's settings, chat's New message and its chapter wizard
      // (#6450).
      3 +
      // `/preferences` on to Settings (3F10, #7452).
      1 +
      Object.keys(NEW_ADDRESS_ROUTES).length * 3 +
      // `/found` to today's chapter wizard (4.4, #6562).
      2;
    expect(newFrappRedirects().slice(own)).toEqual([
      expect.objectContaining({
        source: "/x",
        destination: "/",
        permanent: false,
        missing: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
      }),
      expect.objectContaining({
        source: "/x/:path*",
        destination: "/:path*",
        permanent: false,
        missing: [{ type: "cookie", key: NEW_FRAPP_COOKIE, value: "1" }],
      }),
    ]);
  });

  it("is wired into next.config.js before the app's own pages", async () => {
    const config = nextConfig as {
      rewrites?: () => Promise<{ beforeFiles: unknown[] }>;
      redirects?: () => Promise<unknown[]>;
    };
    await expect(config.rewrites?.()).resolves.toEqual(
      expect.objectContaining({ beforeFiles: newFrappRewrites() }),
    );
    await expect(config.redirects?.()).resolves.toEqual(newFrappRedirects());
  });

  it("reads a new-app path as its real URL", () => {
    expect(realPathFor("/x/messages")).toBe("/messages");
    expect(realPathFor("/x/messages/abc")).toBe("/messages/abc");
    expect(realPathFor("/x")).toBe("/");
    expect(realPathFor("/messages")).toBe("/messages");
  });
});

/** A rule as `preview.js` writes it; plain JavaScript, so `type` is a string. */
type Condition = { type: string; key: string; value?: string };
type Rule = {
  source: string;
  destination: string;
  has?: readonly Condition[];
  missing?: readonly Condition[];
};
type RouteHas = NonNullable<Parameters<typeof matchHas>[2]>;

/**
 * Where the first rule that takes `address` sends it, or null when none does:
 * the path matcher of Next's router (`router-utils/filesystem.js`), its
 * `has` / `missing` check and its destination builder (`resolve-routes.js`).
 */
function servedFrom(
  rules: readonly Rule[],
  address: string,
  cookie: string,
): string | null {
  const url = new URL(address, "http://frapp.test");
  const query = Object.fromEntries(url.searchParams);
  const request = { headers: { cookie } } as Parameters<typeof matchHas>[0];
  for (const rule of rules) {
    const params = getPathMatch(rule.source, {
      strict: true,
      removeUnnamedParams: true,
    })(url.pathname);
    if (!params) continue;
    const matched = matchHas(
      request,
      query,
      rule.has as RouteHas | undefined,
      rule.missing as RouteHas | undefined,
    );
    if (!matched) continue;
    return (
      prepareDestination({
        appendParamsToQuery: false,
        destination: rule.destination,
        params: { ...params, ...matched },
        query,
      }).parsedDestination.pathname ?? null
    );
  }
  return null;
}

/**
 * The whole address a redirect sends `address` to, its query included, as
 * Next's router builds it: the source's query rides along.
 */
function redirectedTo(address: string, cookie: string): string | null {
  const url = new URL(address, "http://frapp.test");
  const query = Object.fromEntries(url.searchParams);
  const request = { headers: { cookie } } as Parameters<typeof matchHas>[0];
  for (const rule of newFrappRedirects() as readonly Rule[]) {
    const params = getPathMatch(rule.source, {
      strict: true,
      removeUnnamedParams: true,
    })(url.pathname);
    if (!params) continue;
    const matched = matchHas(
      request,
      query,
      rule.has as RouteHas | undefined,
      rule.missing as RouteHas | undefined,
    );
    if (!matched) continue;
    const { parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: rule.destination,
      params: { ...params, ...matched },
      query,
    });
    const search = new URLSearchParams(
      parsedDestination.query as Record<string, string>,
    );
    return `${parsedDestination.pathname}?${search}`;
  }
  return null;
}

// Today's Activity, whose tasks Calendar now holds (#7004, #7007).
describe("Activity's addresses in the new Calendar", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;

  it("names only Activity's own parameters", () => {
    for (const key of [
      ...MOVED_TASK_PARAMS,
      ...CHAPTER_TASK_PARAMS,
      POSTING_PARAM,
    ]) {
      expect(Object.values(WEB_ADDRESS_PARAMS.activity)).toContain(key);
    }
    expect(WEB_ADDRESS_PARAMS.events.task).toBe("task");
    expect(WEB_ADDRESS_PARAMS.events.view).toBe("view");
  });

  it("with the cookie on, New task opens Calendar's, and off it opens today's", () => {
    expect(redirectedTo("/activity?new=1", ON)).toBe("/events?new=task");
    expect(redirectedTo("/events?new=task", "")).toBe("/activity?new=1");
  });

  it.each([
    ["/activity?task=t1", "/events"],
    ["/activity?review=t1", "/events"],
    ["/activity?extension=t1", "/events"],
  ])("with the cookie on, %s opens the task's page", (address, path) => {
    const sent = redirectedTo(address, ON);
    expect(sent).not.toBeNull();
    const url = new URL(sent!, "http://frapp.test");
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("task")).toBe("t1");
    // And the new Calendar serves it, not today's Events.
    expect(servedFrom(newFrappRewrites(), sent!, ON)).toBe("/x/events");
  });

  it.each([
    ["/activity", null],
    ["/activity?view=everyone", "chapter"],
    ["/activity?group=g1", "chapter"],
  ])(
    "with the cookie on, %s opens Calendar's Tasks view (whose: %s)",
    (address, whose) => {
      const sent = new URL(redirectedTo(address, ON)!, "http://frapp.test");
      expect(sent.pathname).toBe("/events");
      expect(sent.searchParams.get("view")).toBe("tasks");
      expect(sent.searchParams.get("whose")).toBe(whose);
      expect(
        servedFrom(newFrappRewrites(), `${sent.pathname}${sent.search}`, ON),
      ).toBe("/x/events");
    },
  );

  // #7713: a posting opens its Up for grabs row on Whole chapter, and a
  // feed item, an in-page bookmark, lands on the Tasks view.
  it("with the cookie on, a posting opens its row in Calendar's Tasks on Whole chapter", () => {
    const sent = new URL(
      redirectedTo("/activity?posting=p1", ON)!,
      "http://frapp.test",
    );
    expect(sent.pathname).toBe("/events");
    expect(sent.searchParams.get("view")).toBe("tasks");
    expect(sent.searchParams.get("whose")).toBe("chapter");
    expect(sent.searchParams.get(POSTING_PARAM)).toBe("p1");
    expect(POSTING_ADDRESS).toContain(`${POSTING_PARAM}=:${POSTING_PARAM}`);
    // The rule writes the address Calendar's own helper does.
    expect(calendarPostingPath("p1")).toBe(
      POSTING_ADDRESS.replace(`:${POSTING_PARAM}`, "p1"),
    );
    expect(
      servedFrom(newFrappRewrites(), `${sent.pathname}${sent.search}`, ON),
    ).toBe("/x/events");
    const item = new URL(
      redirectedTo("/activity?item=i1", ON)!,
      "http://frapp.test",
    );
    expect(item.pathname).toBe("/events");
    expect(item.searchParams.get("view")).toBe("tasks");
  });

  it.each([
    [`/activity?posting=p1&${CURRENT_APP_PARAM}=0`, ON],
    ["/activity?posting=p1", ""],
    [`/activity?task=t1&${CURRENT_APP_PARAM}=0`, ON],
    ["/activity?task=t1", ""],
    ["/activity", ""],
  ])("%s stays on today's Activity (cookie %j)", (address, cookie) => {
    expect(redirectedTo(address, cookie)).toBeNull();
  });

  it("sends a task's new address to Activity where today's app answers", () => {
    const sent = new URL(
      redirectedTo("/events?task=t1", "")!,
      "http://frapp.test",
    );
    expect(sent.pathname).toBe("/activity");
    expect(sent.searchParams.get("task")).toBe("t1");
    expect(redirectedTo("/events?task=t1", ON)).toBeNull();
  });

  it("sends a task or the Tasks view marked for today's app to Activity", () => {
    const task = new URL(
      redirectedTo(`/events?task=t1&${CURRENT_APP_PARAM}=0`, ON)!,
      "http://frapp.test",
    );
    expect(task.pathname).toBe("/activity");
    expect(task.searchParams.get("task")).toBe("t1");
    // And Activity, marked so, stays on today's page.
    expect(redirectedTo(`${task.pathname}${task.search}`, ON)).toBeNull();
    for (const cookie of ["", ON]) {
      const view = redirectedTo(
        cookie
          ? `/events?view=tasks&${CURRENT_APP_PARAM}=0`
          : "/events?view=tasks",
        cookie,
      );
      expect(new URL(view!, "http://frapp.test").pathname).toBe("/activity");
    }
    expect(redirectedTo("/events?view=tasks", ON)).toBeNull();
  });
});

// Settings' old links (3F10, #7452): each old address reaches the window's
// own page, which opens its page there (`@repo/hooks/settings-old-links`)
// or, for a page not built yet, today's page marked for it.
describe("Settings' old links (3F10, #7452)", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;

  /** Where the window's page sends a query: a path, today's, or nowhere. */
  function opens(address: string): string | null {
    const url = new URL(address, "http://frapp.test");
    expect(servedFrom(newFrappRewrites(), address, ON)).toBe("/x/settings");
    const link = oldSettingsWebLink(Object.fromEntries(url.searchParams));
    if (!link) return null;
    return link.to === "today" ? "today" : oldSettingsWebPath(link);
  }

  /** A page's path once built, else today's page. */
  const built = (id: string, path: string) =>
    (BUILT_SETTINGS_PAGES as readonly string[]).includes(id) ? path : "today";

  it.each([
    ["/preferences?section=notifications", "/settings/notifications"],
    ["/preferences?section=chat", "/settings/chat"],
    ["/preferences?section=blocked", "/settings/chat?view=blocked"],
    ["/preferences", null],
  ])("sends %s on to the window, which opens %s", (address, path) => {
    const sent = redirectedTo(address, ON);
    const url = new URL(sent!, "http://frapp.test");
    expect(url.pathname).toBe(PREFERENCES_REDIRECT.to);
    expect(url.searchParams.get("section")).toBe(
      new URL(address, "http://frapp.test").searchParams.get("section"),
    );
    expect(opens(`${url.pathname}${url.search}`)).toBe(path);
  });

  it("keeps a section with a parameter only today's page reads on today's page, and leaves it there", () => {
    expect(opens("/settings?section=chat&only=today")).toBe("today");
    const today = currentAppAddress("/preferences", "section=chat&only=today");
    expect(redirectedTo(today, ON)).toBeNull();
    expect(servedFrom(newFrappRewrites(), today, ON)).toBeNull();
  });

  it.each([
    "/preferences?section=apps&gcal=confirm&gcal_code=c&gcal_state=s",
    "/preferences?section=account&linking=google",
  ])(
    "leaves an outside sign-in's return %s to the page that finishes it",
    (address) => {
      expect(redirectedTo(address, ON)).toBeNull();
      expect(servedFrom(newFrappRewrites(), address, ON)).toMatch(
        /^\/x\/settings\/(linked-apps|account)$/,
      );
    },
  );

  it.each([
    [`/preferences?${CURRENT_APP_PARAM}=0`, ON],
    ["/preferences?section=chat", ""],
  ])("leaves %s on today's page (cookie %j)", (address, cookie) => {
    expect(redirectedTo(address, cookie)).toBeNull();
  });

  it.each([
    // `/settings?…`, Chapter settings' rail.
    ["/settings?tab=org", () => "/settings/chapter/profile"],
    [
      "/settings?tab=roles&role=r1",
      () => "/settings/chapter/roles?view=role&item=r1",
    ],
    // Discord import opens Chat's view (3H step 5, #7697), carrying its
    // page and Discord's return; any other tool is today's.
    [
      "/settings?tab=chat&tool=discord-import&page=issues",
      () => "/settings/chapter/chat?tab=chat&view=discord-import&page=issues",
    ],
    [
      "/settings?tab=chat&tool=discord-import&wizard=bot&discord=pending&handshake=h1",
      () =>
        "/settings/chapter/chat?tab=chat&view=discord-import&discord=pending&handshake=h1&wizard=bot",
    ],
    ["/settings?tab=chat&tool=x&page=y", () => "today"],
    [
      "/settings?tab=points",
      () => built("points-and-hours", "/settings/chapter/points?tab=points"),
    ],
    // Today's old routes, each as it redirects today: `/chat-admin` to Chat
    // admin, `/roles` to Roles, `/reports` to the export, `/billing` to
    // Plan and billing (`components/billing/billing-redirect.tsx`), and a
    // new report's link (`CHAT_REPORTS_SETTINGS_PATH`).
    [
      "/settings?tab=chat&page=chat-admin",
      () => "/settings/chapter/chat?tab=chat&view=channels",
    ],
    ["/settings?tab=roles", () => "/settings/chapter/roles"],
    [
      "/settings?tab=reports&page=reports",
      () => built("reports", "/settings/chapter/reports"),
    ],
    [
      "/settings?tab=billing",
      () => built("billing", "/settings/chapter/billing"),
    ],
    [
      "/settings?tab=chat&page=reports",
      () => "/settings/chapter/chat?tab=chat&view=reports",
    ],
  ])("serves %s from the window, which opens its page", (address, path) => {
    expect(opens(address)).toBe(path());
  });

  it("serves the window's own address as the window", () => {
    expect(opens("/settings")).toBeNull();
  });
});

// #7713: parameters whose job another page of the new tree does go there
// with the switch on, and stay on today's page without it.
describe("addresses moved to the page that does their job (#7713)", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;
  const at = (address: string, cookie: string) => {
    const sent = redirectedTo(address, cookie);
    return sent === null ? null : new URL(sent, "http://frapp.test");
  };

  // Chat's (#6450, #6459).
  it("sends today's chat's New message to Messages' New message", () => {
    const sent = at("/chat?new=1", ON)!;
    expect(`${sent.pathname}${sent.search}`).toBe("/messages?new=1");
    expect(servedFrom(newFrappRewrites(), "/messages?new=1", ON)).toBe(
      "/x/messages",
    );
    expect(at("/chat?new=1", "")).toBeNull();
    expect(at(`/chat?new=1&${CURRENT_APP_PARAM}=0`, ON)).toBeNull();
  });

  it("sends today's chapter wizard to founding a chapter", () => {
    expect(at(CREATE_CHAPTER_PATH, ON)?.pathname).toBe("/found");
    expect(at(CREATE_CHAPTER_PATH, "")).toBeNull();
    // `/found` marked for today's app goes to the wizard, which stays.
    expect(at(`${CREATE_CHAPTER_PATH}&${CURRENT_APP_PARAM}=0`, ON)).toBeNull();
  });

  it("opens one channel's settings as that channel with its details", () => {
    const sent = at("/settings?tab=chat&page=chat-admin&channel=c1", ON)!;
    expect(sent.pathname).toBe("/chat");
    expect(sent.searchParams.get("channel")).toBe("c1");
    expect(sent.searchParams.get(ONE_SHOT_ADDRESS_PARAMS.pane)).toBe(
      CHAT_DETAILS_PANE,
    );
    expect(
      servedFrom(newFrappRewrites(), `${sent.pathname}${sent.search}`, ON),
    ).toBe("/x/chat");
    expect(at("/settings?tab=chat&page=chat-admin&channel=c1", "")).toBeNull();
  });

  // Today's shell sends a locked-out member to a bare `/no-access` with
  // `router.replace`, which drops `frapp_new`; a redirect behind the
  // cookie would loop with the preview gate's way out (#6459 review). The
  // new gate draws the page in place and sends no one there, so only the
  // flip redirects it.
  it("leaves today's no-access page alone behind the switch", () => {
    expect(at("/no-access", ON)).toBeNull();
  });

  it("names Google Calendar's whole return among Events' moved parameters", () => {
    expect(MOVED_ADDRESS_PARAMS["/events"]).toEqual(
      expect.arrayContaining([...GOOGLE_CALENDAR_RETURN_PARAMS]),
    );
  });

  it("opens today's hour grid's day in Schedule, and doesn't take its own address again", () => {
    const sent = at("/events?hours=2026-12-06", ON)!;
    expect(sent.pathname).toBe("/events");
    expect(sent.searchParams.get("day")).toBe("2026-12-06");
    expect(at(`${sent.pathname}${sent.search}`, ON)).toBeNull();
    expect(
      servedFrom(newFrappRewrites(), `${sent.pathname}${sent.search}`, ON),
    ).toBe("/x/events");
  });

  it("sends Google Calendar's return to Linked apps with its code and sign-in", () => {
    const sent = at("/events?gcal=confirm&gcal_code=c&gcal_state=s", ON)!;
    expect(sent.pathname).toBe(PREFERENCES_RETURNS.apps);
    expect(sent.searchParams.get("gcal")).toBe("confirm");
    expect(sent.searchParams.get("gcal_code")).toBe("c");
    expect(sent.searchParams.get("gcal_state")).toBe("s");
    expect(servedFrom(newFrappRewrites(), sent.pathname, ON)).toBe(
      "/x/settings/linked-apps",
    );
  });

  it("opens the ledger's member in the Directory", () => {
    const sent = at("/settings?tab=points&page=points-ledger&member=m1", ON)!;
    expect(sent.pathname).toBe("/members");
    expect(sent.searchParams.get("member")).toBe("m1");
    expect(servedFrom(newFrappRewrites(), sent.pathname, ON)).toBe(
      "/x/members",
    );
  });

  it.each([
    ["/events?hours=2026-12-06", ""],
    ["/events?gcal=confirm&gcal_code=c&gcal_state=s", ""],
    ["/settings?member=m1", ""],
    [`/events?hours=2026-12-06&${CURRENT_APP_PARAM}=0`, ON],
    [`/events?gcal=denied&${CURRENT_APP_PARAM}=0`, ON],
    [`/settings?member=m1&${CURRENT_APP_PARAM}=0`, ON],
  ])("leaves %s on today's page (cookie %j)", (address, cookie) => {
    expect(at(address, cookie)).toBeNull();
    expect(servedFrom(newFrappRewrites(), address, cookie)).toBeNull();
  });
});

describe("Backwork's old links (3C13, #7305)", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;
  it("sends today's /backwork to Resources' Backwork view with the switch on", () => {
    const sent = redirectedTo("/backwork", ON);
    expect(sent).toBe(BACKWORK_VIEW_ADDRESS);
    expect(servedFrom(newFrappRewrites(), sent!, ON)).toBe("/x/documents");
  });

  // #7713: today's panels go to theirs, the clean-up list to the view's
  // own and the single-file Upload to the new upload.
  it.each(Object.entries(BACKWORK_PANELS))(
    "sends today's /backwork?panel=%s to %s with the switch on",
    (panel, to) => {
      const sent = new URL(
        redirectedTo(`/backwork?panel=${panel}`, ON)!,
        "http://frapp.test",
      );
      const want = new URL(to, "http://frapp.test");
      expect(sent.pathname).toBe(want.pathname);
      for (const [key, value] of want.searchParams) {
        expect(sent.searchParams.get(key)).toBe(value);
      }
      expect(
        servedFrom(newFrappRewrites(), `${sent.pathname}${sent.search}`, ON),
      ).toMatch(/^\/x\/(documents|backwork\/upload)$/);
    },
  );

  it("sends the clean-up list's new address to today's where today's app answers", () => {
    const sent = new URL(
      redirectedTo(BACKWORK_PANELS.cleanup, "")!,
      "http://frapp.test",
    );
    expect(sent.pathname).toBe("/backwork");
    expect(sent.searchParams.get("panel")).toBe("cleanup");
  });

  it.each<[string, string]>([
    [`/backwork?panel=cleanup&${CURRENT_APP_PARAM}=0`, ON],
    [`/backwork?${CURRENT_APP_PARAM}=0`, ON],
    ["/backwork", ""],
    ["/backwork/upload", ON],
  ])("leaves %s where it is (cookie %j)", (address, cookie) => {
    expect(redirectedTo(address, cookie)).toBeNull();
  });

  it("sends the view's address to today's /backwork where today's app answers", () => {
    for (const address of [
      "/documents?view=backwork",
      `/documents?view=backwork&${CURRENT_APP_PARAM}=0`,
    ]) {
      const cookie = address.includes(CURRENT_APP_PARAM) ? ON : "";
      const sent = new URL(redirectedTo(address, cookie)!, "http://frapp.test");
      expect(sent.pathname).toBe("/backwork");
      // And today's /backwork, so reached, stays there.
      expect(redirectedTo(`${sent.pathname}${sent.search}`, cookie)).toBeNull();
    }
    expect(redirectedTo("/documents?view=backwork", ON)).toBeNull();
    expect(redirectedTo("/documents?view=other", "")).toBeNull();
  });
});

describe("today's minutes addresses (3B12, #7290)", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;

  it.each([
    ["/meetings/m1", "/x/meetings/m1"],
    ["/meetings/m1/notes", "/x/meetings/m1/notes"],
    ["/meetings/m1/transcript", "/x/meetings/m1/transcript"],
  ])(
    "serves %s from the new tree's resolver with the switch on",
    (address, page) => {
      expect(servedFrom(newFrappRewrites(), address, ON)).toBe(page);
      expect(redirectedTo(address, ON)).toBeNull();
    },
  );

  it.each<[string, string]>([
    ["/meetings/m1", ""],
    ["/meetings/m1/transcript", ""],
    // The resolver's way back for minutes it can't place.
    [currentAppAddress("/meetings/m1", ""), ON],
    [currentAppAddress("/meetings/m1/notes", ""), ON],
    // Nothing else under a meeting, nor `/meetings` itself, is served.
    ["/meetings", ON],
    ["/meetings/m1/other", ON],
  ])("leaves %s on today's page (cookie %j)", (address, cookie) => {
    expect(servedFrom(newFrappRewrites(), address, cookie)).toBeNull();
    expect(redirectedTo(address, cookie)).toBeNull();
  });

  it("names each of today's minutes pages, and nothing the new app routes already", () => {
    expect(
      MEETING_ADDRESSES.map(
        (source) => webAddressRow(source.replace(":id", "m1"))?.path,
      ),
    ).toEqual([
      "/meetings/[id]",
      "/meetings/[id]/notes",
      "/meetings/[id]/transcript",
    ]);
    expect(NEW_FRAPP_ROUTES).not.toContain("/meetings");
  });

  it("sends the resolver's own address back to today's without the cookie", () => {
    expect(redirectedTo("/x/meetings/m1/transcript", "")).toMatch(
      /^\/meetings\/m1\/transcript\??$/,
    );
  });
});

describe("Resources' old links (3C13, #7305)", () => {
  const ON = `${NEW_FRAPP_COOKIE}=1`;
  // Every address the app itself writes into `/documents` with `type` or
  // `new`, and where it lands with the switch on: Resources reads `type=`
  // minutes (`placeFromAddress`) and `new=1` (Upload), and today's page
  // keeps New minutes. The legacy Ask's and the new New's hrefs are held to
  // these strings by `components/ask/new-actions.spec.tsx` and
  // `frapp/ask/ask-page.spec.tsx`.
  const minutesNew = newIntentHref(MINUTES_DOCUMENTS_HREF, "minutes");
  it.each<[string, string, string | null]>([
    // `/meetings`, today's minutes page's way back and Ask source links.
    ["MINUTES_DOCUMENTS_HREF", MINUTES_DOCUMENTS_HREF, "/x/documents"],
    // Today's Ask's Upload and the new New's Upload.
    ["today's New Upload", newIntentHref("/documents"), "/x/documents"],
    [
      "the new New's Upload",
      newIntentPath(PLACE_PATHS.resources),
      "/x/documents",
    ],
    // Upload's own address, which `new=1` is replaced by.
    ["Upload over the top", uploadPath(null), "/x/documents"],
    ["Upload over a folder", uploadPath("House"), "/x/documents"],
    // Today's Ask's New minutes, `/meetings?new=1` and the new New's open
    // Resources' New minutes pane (#7713).
    ["today's New minutes", minutesNew, "/x/documents"],
    [
      "the new New's New minutes",
      newIntentPath(
        `${PLACE_PATHS.resources}?${WEB_ADDRESS_PARAMS.documents.type}=${MINUTES_TYPE_PARAM_VALUE}`,
        "minutes",
      ),
      "/x/documents",
    ],
  ])("%s (%s) is served from %s", (_name, address, served) => {
    expect(servedFrom(newFrappRewrites(), address, ON)).toBe(served);
  });

  it("writes each producer's address as Resources and today's page read it", () => {
    expect(MINUTES_DOCUMENTS_HREF).toBe("/documents?type=minutes");
    expect(minutesNew).toBe("/documents?type=minutes&new=minutes");
    expect(newIntentHref("/documents")).toBe("/documents?new=1");
    expect(newIntentPath(PLACE_PATHS.resources)).toBe("/documents?new=1");
    expect(uploadPath(null)).toBe("/documents?panel=upload");
    expect(WEB_ADDRESS_PARAMS.documents.type).toBe(DOCUMENTS_TYPE_PARAM);
    expect(ONE_SHOT_ADDRESS_PARAMS.new).toBe("new");
  });

  it("leaves today's page at every one of them without the switch, and when marked", () => {
    for (const address of [
      MINUTES_DOCUMENTS_HREF,
      minutesNew,
      newIntentHref("/documents"),
    ]) {
      expect(servedFrom(newFrappRewrites(), address, "")).toBeNull();
      expect(
        servedFrom(newFrappRewrites(), `${address}&${CURRENT_APP_PARAM}=0`, ON),
      ).toBeNull();
      expect(redirectedTo(address, ON)).toBeNull();
      expect(redirectedTo(address, "")).toBeNull();
    }
  });
});

describe("leaving the preview", () => {
  it("lands on the same address, or the front door from a page today's app lacks", () => {
    expect(currentAppPathFor("/x/messages")).toBe("/messages");
    expect(currentAppPathFor("/messages")).toBe("/messages");
    // Today's app has no /gallery: the same address would be a 404.
    expect(currentAppPathFor("/x/gallery")).toBe("/");
    expect(currentAppPathFor("/gallery")).toBe("/");
    expect(currentAppPathFor("/x/gallery/anything")).toBe("/");
    // A route that only starts the same is its own page.
    expect(currentAppPathFor("/x/galleryish")).toBe("/galleryish");
  });

  it("lands on today's nearest page from one only the new app has an address for", () => {
    // Today's app has no /settings/appearance; a member's own settings are
    // at /preferences there (#6720).
    expect(currentAppPathFor("/x/settings/appearance")).toBe("/preferences");
    expect(currentAppPathFor("/settings/appearance")).toBe("/preferences");
    expect(currentAppPathFor("/x/settings")).toBe("/settings");
    // Settings' window (#6456): User's pages land on today's own settings,
    // Chapter's on today's Chapter settings.
    expect(currentAppPathFor("/x/settings/notifications")).toBe("/preferences");
    expect(currentAppPathFor("/x/settings/chapter")).toBe("/settings");
    expect(currentAppPathFor("/settings/chapter/points")).toBe("/settings");
    expect(currentAppPathFor("/x/settings/chapter/points/more")).toBe(
      "/settings/chapter/points/more",
    );
    // A name every object has is not a page.
    expect(currentAppPathFor("/constructor")).toBe("/constructor");
  });

  it("serves every new address from a route the new app takes, and lands on one of today's pages", () => {
    for (const [address, lands] of Object.entries(NEW_ADDRESS_ROUTES)) {
      expect(
        NEW_FRAPP_ROUTES.some(
          (route) => address === route || address.startsWith(`${route}/`),
        ),
      ).toBe(true);
      expect(webAddressRow(address)).toBeNull();
      expect(webAddressRow(lands)?.path).toBe(lands);
    }
  });

  it("lists only pages the new app serves as preview only", () => {
    for (const route of PREVIEW_ONLY_ROUTES) {
      expect(NEW_FRAPP_ROUTES).toContain(route);
    }
  });
});
