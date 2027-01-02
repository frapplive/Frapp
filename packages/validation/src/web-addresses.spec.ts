import { describe, expect, it } from "vitest";
import { JOIN_REQUESTS_EMAILED } from "./join-request";
import {
  DOCKED_PANELS,
  ONE_SHOT_ADDRESS_PARAMS,
  REQUESTS_ALL,
  WEB_ADDRESSES,
  WEB_ADDRESS_PARAMS,
  frappAddressFor,
  frappPathForLink,
  phoneAddressFor,
  webAddressRow,
} from "./web-addresses";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "./message-link";

describe("web addresses", () => {
  it("keeps chat's link names", () => {
    expect(WEB_ADDRESS_PARAMS.chat.channel).toBe(CHAT_LINK_CHANNEL_PARAM);
    expect(WEB_ADDRESS_PARAMS.chat.message).toBe(CHAT_LINK_MESSAGE_PARAM);
    expect(ONE_SHOT_ADDRESS_PARAMS.message).toBe(CHAT_LINK_MESSAGE_PARAM);
  });

  it("lists each path once", () => {
    const paths = WEB_ADDRESSES.map((row) => row.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("names only parameters the page owns", () => {
    for (const row of WEB_ADDRESSES) {
      for (const target of row.phone ?? []) {
        for (const name of [
          ...(target.when ?? []),
          ...Object.keys(target.params ?? {}),
        ]) {
          expect(row.params, `${row.path} ${name}`).toContain(name);
        }
      }
    }
  });

  it("every phone list ends on a screen that needs no parameter", () => {
    for (const row of WEB_ADDRESSES) {
      if (!row.phone) continue;
      expect(row.phone.at(-1)?.when ?? [], row.path).toEqual([]);
    }
  });

  it("maps a thread link to the thread screen", () => {
    expect(phoneAddressFor("/chat", "?channel=c1&thread=m1")).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", threadRootId: "m1" },
    });
  });

  it("keeps the message on a thread link", () => {
    expect(
      phoneAddressFor("/chat", "?channel=c1&thread=t1&message=m1"),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", threadRootId: "t1", focusMessageId: "m1" },
    });
  });

  it("maps a message link to the channel at that message", () => {
    expect(phoneAddressFor("/chat", "?channel=c1&message=m2")).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", focusMessageId: "m2" },
    });
  });

  it("maps an event, a day and the calendar", () => {
    expect(phoneAddressFor("/events", "?day=2026-11-30&event=e1")).toEqual({
      pathname: "/event-details",
      params: { id: "e1" },
    });
    expect(phoneAddressFor("/events", "?event=e1&excuse=1")).toEqual({
      pathname: "/event-details",
      params: { id: "e1", excuse: "1" },
    });
    expect(phoneAddressFor("/events", "?day=2026-11-30")).toEqual({
      pathname: "/calendar-day",
      params: { day: "2026-11-30" },
    });
    expect(phoneAddressFor("/events", "")).toEqual({
      pathname: "/events",
      params: {},
    });
  });

  it("maps a member and a prospect", () => {
    expect(phoneAddressFor("/members", "?tab=all&member=u1")).toEqual({
      pathname: "/member",
      params: { userId: "u1" },
    });
    expect(
      phoneAddressFor("/rush", new URLSearchParams({ prospect: "p1" })),
    ).toEqual({ pathname: "/rush-prospect", params: { candidateId: "p1" } });
  });

  it("maps a vote on bids (#7674)", () => {
    expect(phoneAddressFor("/rush", "?vote=v1")).toEqual({
      pathname: "/bid-vote",
      params: { vote: "v1" },
    });
  });

  it("maps an album and the Photos page (#6263)", () => {
    expect(phoneAddressFor("/photos", "?album=a1")).toEqual({
      pathname: "/photo-album",
      params: { id: "a1" },
    });
    expect(phoneAddressFor("/photos", "?album=a1&panel=add")).toEqual({
      pathname: "/photo-album",
      params: { id: "a1" },
    });
    expect(phoneAddressFor("/photos", "?album=a1&photo=p1")).toEqual({
      pathname: "/photo-album",
      params: { id: "a1" },
    });
    expect(phoneAddressFor("/photos", "")).toEqual({
      pathname: "/photos",
      params: {},
    });
  });

  it("opens a role or a tier of Chapter settings on the phone's own screen (#6049)", () => {
    expect(phoneAddressFor("/settings", "?tab=roles&role=r1")).toEqual({
      pathname: "/role",
      params: { roleId: "r1" },
    });
    expect(phoneAddressFor("/settings", "?tab=roles&tier=t1")).toEqual({
      pathname: "/role-tier",
      params: { tierId: "t1" },
    });
    // A role opened from its tier is the role.
    expect(
      phoneAddressFor("/settings", "?tab=roles&tier=t1&role=r1")?.pathname,
    ).toBe("/role");
    expect(
      phoneAddressFor(
        "/settings",
        "?tab=chat&page=chat-admin&channel=c1&focus=description",
      ),
    ).toEqual({
      pathname: "/channel-settings",
      params: { channelId: "c1", focus: "description" },
    });
    expect(phoneAddressFor("/settings", "")).toEqual({
      pathname: "/chapter-settings",
      params: {},
    });
  });

  it("leaves web-only pages and unknown paths in the browser", () => {
    expect(phoneAddressFor("/backwork", "")).toBeNull();
    expect(phoneAddressFor("/meetings/abc/notes", "")).toBeNull();
    expect(phoneAddressFor("/nowhere", "")).toBeNull();
  });

  it("matches a dynamic segment", () => {
    expect(webAddressRow("/meetings/abc")?.path).toBe("/meetings/[id]");
    expect(webAddressRow("/meetings/abc/notes/")?.path).toBe(
      "/meetings/[id]/notes",
    );
    expect(webAddressRow("/meetings")).toBeNull();
    expect(webAddressRow("/settings/chat")?.path).toBe("/settings/[page]");
    expect(webAddressRow("/settings/chapter")?.path).toBe("/settings/chapter");
    expect(webAddressRow("/settings/chapter/roles")?.path).toBe(
      "/settings/chapter/[page]",
    );
  });
});

describe("new-look phone screens (#7609)", () => {
  const ID = "11111111-2222-4333-8444-555555555555";
  const OWN = "https://app.staging.frapp.live";

  /**
   * Every parameter a page owns that is not a record's id: a view, a tab, a
   * panel, a mode. A new parameter fails the next test until it is named
   * here or in its row's `ids`, so no id slips past the screen check.
   */
  const NOT_IDS: Record<string, readonly string[]> = {
    "/chat": ["pane"],
    "/messages": ["pane"],
    "/documents": ["type", "panel", "view", "class"],
    "/events": [
      "day",
      "edit",
      "hours",
      "excuse",
      "attend",
      "tab",
      "part",
      "view",
      "whose",
      "who",
      "item",
    ],
    "/activity": ["view"],
    "/members": ["tab", "sort", "points", "office", "asks"],
    "/rush": ["view", "form", "question"],
    "/recruitment": ["season", "form", "view"],
    "/chapters": ["view"],
    "/photos": ["panel"],
    "/profile": ["open"],
    "/preferences": ["section"],
    "/settings": ["tab", "page", "tool", "groups", "from", "focus"],
    "/settings/appearance": ["tab", "view"],
    "/settings/chapter": ["tab", "view"],
    "/settings/[page]": ["tab", "view"],
    "/settings/chapter/[page]": ["tab", "view"],
    "/backwork": ["panel"],
    "/backwork/upload": ["department", "number"],
    "/council-events": ["edit", "day"],
    "/meetings/[id]": ["part"],
    "/suggestions": ["view", "edit", "panel"],
  };

  it("names every parameter as a record's id or not", () => {
    for (const row of WEB_ADDRESSES) {
      for (const param of row.params) {
        const isId = (row.ids ?? []).includes(param);
        const isNot = (NOT_IDS[row.path] ?? []).includes(param);
        expect(
          isId !== isNot,
          `${row.path}?${param}= is ${isId ? "both" : "neither"} an id and not one`,
        ).toBe(true);
      }
    }
  });

  it("gives every record id a screen, or says why not", () => {
    for (const row of WEB_ADDRESSES) {
      for (const id of row.ids ?? []) {
        const opened = (row.frapp ?? []).some(
          (target) => target.when.includes(id) || id in target.params,
        );
        const reason = row.frappMissing?.[id]?.trim();
        expect(
          opened || Boolean(reason),
          `${row.path}?${id}= has no new-look screen and no reason`,
        ).toBe(true);
        expect(row.params, `${row.path} owns ${id}`).toContain(id);
      }
    }
  });

  it("only names parameters the page owns", () => {
    for (const row of WEB_ADDRESSES) {
      for (const target of row.frapp ?? []) {
        for (const name of [
          ...target.when,
          ...Object.keys(target.params),
          ...(target.implied ?? []),
        ]) {
          expect(row.params, `${row.path} → ${target.pathname}`).toContain(
            name,
          );
        }
      }
    }
  });

  it.each([
    [`/documents?document=${ID}`, `/resource-file?id=${ID}`],
    [`/documents?folder=f1&document=${ID}`, `/resource-file?id=${ID}`],
    [`/documents?folder=${ID}`, `/resources?folder=${ID}`],
    [`/documents?folder=f1&access=${ID}`, `/resource-access?id=${ID}`],
    ["/documents?folder=+", "/resources?folder=%20"],
    [`/events?event=${ID}`, `/event?id=${ID}`],
    [`/events?event=${ID}&excuse=1`, `/event?id=${ID}&excuse=1`],
    [`/events?minutes=${ID}`, `/minutes?id=${ID}`],
    [`/events?task=${ID}`, `/task?id=${ID}`],
    [`/activity?task=${ID}`, `/task?id=${ID}`],
    [`/activity?review=${ID}`, `/task?id=${ID}`],
    [`/activity?extension=${ID}`, `/task?id=${ID}`],
    [`/members?member=${ID}`, `/member?member=${ID}`],
    [`/members?tab=alumni&member=${ID}`, `/member?member=${ID}`],
    ["/members?tab=alumni", "/directory?list=alumni"],
    [JOIN_REQUESTS_EMAILED, "/directory?list=actives"],
    ["/documents?view=backwork", "/resources?view=backwork"],
    [`/documents?view=backwork&document=${ID}`, "/resources?view=backwork"],
    [
      "/documents?view=backwork&class=MATH+2010",
      "/resources?view=backwork&class=MATH%202010",
    ],
    [`/rush?prospect=${ID}`, `/prospect?prospect=${ID}`],
    [`/rush?vote=${ID}`, `/bid-vote?vote=${ID}`],
    ["/recruitment?view=chapters", "/council-recruitment?view=chapters"],
    [`/recruitment?candidate=${ID}`, `/council-candidate?candidate=${ID}`],
    ["/chapters?view=officers", "/council-chapters?view=officers"],
    [`/chapters?chapter=${ID}`, `/council-chapter?chapter=${ID}`],
    ["/profile", "/profile"],
    ["/profile?open=points", "/profile?open=points"],
    ["/profile?open=service", "/profile?open=service"],
    [`/profile?field=${ID}`, "/profile"],
    [`/photos?album=${ID}`, `/photo-album?id=${ID}`],
    [`/chat?channel=c1`, "/channel?channel=c1"],
    [`/chat?channel=c1&utm_source=slack`, "/channel?channel=c1"],
    [`/events?view=tasks&event=${ID}`, `/event?id=${ID}`],
    [`/chat?channel=c1&message=m1`, "/channel?channel=c1&message=m1"],
    [`/messages?channel=c1&thread=t1`, "/thread?channel=c1&thread=t1"],
    // What was open beside it on the web is the web's.
    ["/chat?channel=c1&pane=details&item=links", "/channel?channel=c1"],
    [
      "/chat?channel=c1&thread=t1&pane=form&item=m1",
      "/thread?channel=c1&thread=t1",
    ],
    [`/messages?request=${REQUESTS_ALL}`, "/message-request?request=all"],
    [`/messages?request=${ID}`, `/message-request?request=${ID}`],
  ])("opens %s at %s", (address, path) => {
    expect(frappPathForLink(`${OWN}${address}`, [OWN])).toBe(path);
  });

  it.each([
    // Only the dashboard draws an event's editor, a day or the hours.
    `/events?event=${ID}&edit=1`,
    `/events?event=${ID}&day=2026-12-10`,
    `/events?day=2026-12-10`,
    `/documents?type=minutes`,
    // Google Drive's settings and its review, over Resources (#6598).
    `/documents?panel=${DOCKED_PANELS.documents.drive}`,
    `/documents?panel=${DOCKED_PANELS.documents.driveAccess}`,
    "/settings/chapter/resources?tab=documents&view=drive-access",
    `/members`,
    `/meetings/${ID}`,
    `/settings?tab=roles&role=${ID}`,
    `/documents?document=%20`,
    `/nowhere?document=${ID}`,
  ])("leaves %s a web page", (address) => {
    expect(frappPathForLink(`${OWN}${address}`, [OWN])).toBeNull();
  });

  // #7713: a posting opens Tasks with it held.
  it("opens a posting up for grabs on Tasks", () => {
    for (const [path, search] of [
      ["/events", "?view=tasks&whose=chapter&posting=p1"],
      ["/activity", "?posting=p1"],
    ] as const) {
      expect(frappAddressFor(path, search)).toEqual({
        pathname: "/tasks",
        params: { posting: "p1" },
      });
    }
  });

  it("reads only the build's own origin", () => {
    expect(
      frappPathForLink(`https://app.frapp.live/documents?document=${ID}`, [
        OWN,
      ]),
    ).toBeNull();
    expect(frappPathForLink("not a link", [OWN])).toBeNull();
    expect(frappAddressFor("/documents", `?document=${ID}`)).toEqual({
      pathname: "/resource-file",
      params: { id: ID },
    });
  });

  // One channel's settings are its details in the new look (#6450).
  it("opens a link to one channel's settings as its details", () => {
    const details = {
      pathname: "/channel-details",
      params: { channel: "c1" },
    };
    expect(
      frappAddressFor("/settings", "?tab=chat&page=chat-admin&channel=c1"),
    ).toEqual(details);
    expect(
      frappAddressFor(
        "/settings",
        "?tab=chat&page=chat-admin&channel=c1&focus=description",
      ),
    ).toEqual(details);
    expect(frappAddressFor("/settings", "?tab=roles&role=r1")).toBeNull();
  });
});
