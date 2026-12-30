import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_VISIT_HEADER,
  INBOX_FIRST_PAGE_SIZE,
  TASK_LIST_PAGE_SIZE,
} from "@repo/validation";
import {
  type ApiCall,
  type ApiCallEnd,
  createFrappClient,
  REQUEST_ID_HEADER,
  REQUEST_TIMEOUT_MS,
} from "./client";
import {
  bootstrapSectionFor,
  FIRST_SCREEN_BATCH_TIMEOUT_MS,
  FIRST_SCREEN_COMPANION_TTL_MS,
} from "./first-screen-batch";

const BASE = "https://api.test";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** A fetch that answers the bootstrap from `sections` and any route by echoing its path. */
function stubFetch(
  bootstrap: (include: string[]) => Response | Promise<Response>,
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(request.url);
      if (url.pathname === "/v1/bootstrap") {
        return bootstrap(url.searchParams.get("include")?.split(",") ?? []);
      }
      return json({ route: url.pathname });
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function urlsOf(fetchMock: ReturnType<typeof stubFetch>): string[] {
  return fetchMock.mock.calls.map(([input, init]) => {
    const request =
      input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(request.url);
    return `${url.pathname}${url.search}`;
  });
}

/** The headers a fetch call sent, from its `Request` or its `init`. */
function headersOf([input, init]: [RequestInfo | URL, RequestInit?]): Headers {
  return input instanceof Request ? input.headers : new Headers(init?.headers);
}

function client(
  overrides: {
    token?: string;
    chapter?: string;
    onCall?: (call: ApiCall) => (ended: ApiCallEnd) => void;
  } = {},
) {
  return createFrappClient({
    baseUrl: BASE,
    onCall: overrides.onCall,
    clientVisit: () => "v0123456789abcdef",
    getAuthToken: () => overrides.token ?? "token-1",
    getChapterId: () => overrides.chapter ?? "chapter-1",
    batchFirstScreenReads: true,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("bootstrapSectionFor", () => {
  it("names the section a covered read stands for", () => {
    expect(bootstrapSectionFor("GET", "/v1/channels/unread", undefined)).toBe(
      "channel_unread",
    );
    expect(bootstrapSectionFor("GET", "/v1/users/me", {})).toBe("user");
  });

  it("pairs each section with the route the API says it stands for", () => {
    // `BootstrapDto` names each section's route, and the API's own tests hold
    // the section to that route's answer.
    const types = readFileSync(new URL("./types.ts", import.meta.url), "utf8");
    const dto = types.slice(types.indexOf("BootstrapDto: {"));
    const named = [
      ...dto
        .slice(0, dto.indexOf("\n        };"))
        .matchAll(
          /As `GET (\/v1\/[^?`]+)(?:\?([^`]*))?`[^]*?\*\/\s+([a-z_]+)\?:/g,
        ),
    ];
    expect(named.length).toBeGreaterThan(30);
    expect(
      named.map(([, route, query]) =>
        bootstrapSectionFor(
          "GET",
          route!,
          Object.fromEntries(new URLSearchParams(query)),
        ),
      ),
    ).toEqual(named.map(([, , , section]) => section));
  });

  it("leaves writes, other routes and parameterised reads alone", () => {
    expect(bootstrapSectionFor("POST", "/v1/channels", undefined)).toBeNull();
    expect(
      bootstrapSectionFor("GET", "/v1/channels/{id}", undefined),
    ).toBeNull();
    expect(
      bootstrapSectionFor("GET", "/v1/channels", { archived: true }),
    ).toBeNull();
  });

  it("answers the inbox only at the page the bootstrap reads", () => {
    // One definition in `@repo/validation`, which the API's bootstrap reads
    // and `useNotifications` asks for by default (#4962).
    expect(
      bootstrapSectionFor("GET", "/v1/notifications", {
        limit: INBOX_FIRST_PAGE_SIZE,
      }),
    ).toBe("notifications");
    expect(
      bootstrapSectionFor("GET", "/v1/notifications", {
        limit: INBOX_FIRST_PAGE_SIZE - 1,
      }),
    ).toBeNull();
    expect(
      bootstrapSectionFor("GET", "/v1/notifications", undefined),
    ).toBeNull();
  });
});

describe("the caller's own open tasks", () => {
  const section = (query: Record<string, unknown>) =>
    bootstrapSectionFor("GET", "/v1/tasks", query);

  it("are answered at the first page the hooks ask for", () => {
    expect(section({ scope: "mine_open", limit: TASK_LIST_PAGE_SIZE })).toBe(
      "my_open_tasks",
    );
  });

  it("leave every other task read to its route", () => {
    expect(section({ limit: TASK_LIST_PAGE_SIZE })).toBeNull();
    expect(section({ scope: "mine_open" })).toBeNull();
    // The next page.
    expect(
      section({
        scope: "mine_open",
        limit: TASK_LIST_PAGE_SIZE,
        before: "2026-12-30T00:00:00Z",
        before_id: "t-1",
      }),
    ).toBeNull();
  });
});

describe("first-screen batching", () => {
  it("sends what sits around the page as a call of its own, which holds nothing back (#9459)", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = stubFetch(async (include) => {
      if (include.includes("threads")) await held;
      return json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      );
    });
    const api = client({ token: "token-around" });

    const threads = api.GET("/v1/threads");
    const needsYou = api.GET("/v1/activity/needs-you");
    const channels = api.GET("/v1/channels");
    const unread = api.GET("/v1/channels/unread");

    expect((await channels).data).toEqual({ section: "channels" });
    expect((await unread).data).toEqual({ section: "channel_unread" });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=threads,needs_you",
      "/v1/bootstrap?include=channels,channel_unread",
    ]);
    release();
    expect((await threads).data).toEqual({ section: "threads" });
    expect((await needsYou).data).toEqual({ section: "needs_you" });
  });

  it("keeps every part around the page out of the shell's and the page's calls (#9459)", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, []]))),
    );
    const api = client({ token: "token-all-around" });
    await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
      api.GET("/v1/event-types"),
      api.GET("/v1/events/channel-meetings"),
      api.GET("/v1/council-events"),
      api.GET("/v1/activity/now"),
      api.GET("/v1/activity/needs-you"),
      api.GET("/v1/tasks", {
        params: { query: { scope: "mine_open", limit: TASK_LIST_PAGE_SIZE } },
      }),
      api.GET("/v1/threads"),
      api.GET("/v1/shared-conversations"),
      api.GET("/v1/scheduled-messages"),
      api.GET("/v1/chat/timeout"),
      api.GET("/v1/ai/consent"),
    ]);
    expect(
      urlsOf(fetchMock)
        .map((url) => url.split("include=")[1])
        .sort(),
    ).toEqual([
      "channels,channel_unread,documents_any",
      "event_types,channel_meetings,council_events,events_now,needs_you,my_open_tasks,threads,shared_conversations,scheduled_messages,chat_timeout,ai_consent",
      "user,permissions,whats_new",
    ]);
  });

  it("sends a lone read from around the page to its route, not with the page's", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    const api = client({ token: "token-around-one" });

    await Promise.all([
      api.GET("/v1/threads"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);

    expect(urlsOf(fetchMock).sort()).toEqual([
      "/v1/bootstrap?include=channels,channel_unread",
      "/v1/threads",
    ]);
  });

  it("answers reads fired together from one bootstrap call per layer", async () => {
    const fetchMock = stubFetch((include) =>
      json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      ),
    );
    const api = client();

    const [unread, me, roster, channels] = await Promise.all([
      api.GET("/v1/channels/unread"),
      api.GET("/v1/users/me"),
      api.GET("/v1/members/roster"),
      api.GET("/v1/channels"),
    ]);

    // The shell's sections go out apart from the page's (#5049).
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=user,member_roster,whats_new",
      "/v1/bootstrap?include=channel_unread,channels",
    ]);
    expect(unread.data).toEqual({ section: "channel_unread" });
    expect(me.data).toEqual({ section: "user" });
    expect(roster.data).toEqual({ section: "member_roster" });
    expect(channels.data).toEqual({ section: "channels" });
  });

  it("answers the shell's layer without waiting on a slow page layer (#5049)", async () => {
    let releasePage: () => void = () => {};
    const pageHeld = new Promise<void>((resolve) => {
      releasePage = resolve;
    });
    stubFetch(async (include) => {
      if (include.includes("channels")) await pageHeld;
      return json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      );
    });
    const api = client({ token: "token-layers" });

    const me = api.GET("/v1/users/me");
    const permissions = api.GET("/v1/users/me/permissions");
    const channels = api.GET("/v1/channels");
    const unread = api.GET("/v1/channels/unread");

    expect((await me).data).toEqual({ section: "user" });
    expect((await permissions).data).toEqual({ section: "permissions" });
    releasePage();
    expect((await channels).data).toEqual({ section: "channels" });
    expect((await unread).data).toEqual({ section: "channel_unread" });
  });

  it("keeps a batch whole when one layer would be a single section", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    const api = client({ token: "token-one" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);

    // Split, permissions would go to its own route and lose its companions.
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=permissions,channels,channel_unread,documents_any",
    ]);
  });

  it("fetches each companion once, with the layer of its kind", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    const api = client({ token: "token-split-companions" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/users/me"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);

    // What's new rides with the shell; the nav's "not set up yet" read rides
    // with the page, so the shell's answer never waits on it.
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=permissions,user,whats_new",
      "/v1/bootstrap?include=channels,channel_unread,documents_any",
    ]);
  });

  it("lets a companion read wait for the slower page layer instead of sending its own", async () => {
    let releasePage: () => void = () => undefined;
    const pageHeld = new Promise<void>((resolve) => {
      releasePage = resolve;
    });
    const fetchMock = stubFetch(async (include) => {
      if (include.includes("channels")) await pageHeld;
      return json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      );
    });
    const api = client({ token: "token-companion-waits" });

    const shell = Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/users/me"),
    ]);
    const page = Promise.all([
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);
    await shell;
    // What the setup checklist fires once permissions answer, while the page
    // layer, which carries its companion, is still out.
    const follower = api.GET("/v1/documents/any");
    await new Promise((resolve) => setTimeout(resolve, 50));
    releasePage();
    const documents = await follower;
    await page;

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=permissions,user,whats_new",
      "/v1/bootstrap?include=channels,channel_unread,documents_any",
    ]);
    expect(documents.data).toEqual({ section: "documents_any" });
  });

  it("sends the bootstrap with the reads' own credentials and a fresh request id", async () => {
    const fetchMock = stubFetch(() => json({ user: {}, settings: {} }));
    const api = client({ token: "token-9", chapter: "chapter-9" });

    await Promise.all([api.GET("/v1/users/me"), api.GET("/v1/settings")]);

    const headers = headersOf(fetchMock.mock.calls[0]!);
    expect(headers.get("authorization")).toBe("Bearer token-9");
    expect(headers.get("x-chapter-id")).toBe("chapter-9");
    expect(headers.get(REQUEST_ID_HEADER)).toMatch(/^req_/);
  });

  it("sends a lone read on its own route", async () => {
    const fetchMock = stubFetch(() => json({}));
    const api = client();

    const { data } = await api.GET("/v1/channels/unread");

    expect(urlsOf(fetchMock)).toEqual(["/v1/channels/unread"]);
    expect(data).toEqual({ route: "/v1/channels/unread" });
  });

  it("sends a read the bootstrap doesn't cover straight away, outside the batch", async () => {
    const fetchMock = stubFetch(() => json({ user: {}, settings: {} }));
    const api = client();

    await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/settings"),
      api.GET("/v1/channels/{id}/pins", { params: { path: { id: "c-1" } } }),
    ]);

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/pins",
      "/v1/bootstrap?include=user,settings,whats_new",
    ]);
  });

  it("reads a section that came back null on its own route", async () => {
    const fetchMock = stubFetch(() =>
      json({ user: { id: "u" }, settings: null }),
    );
    const api = client();

    const [me, settings] = await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/settings"),
    ]);

    expect(me.data).toEqual({ id: "u" });
    expect(settings.data).toEqual({ route: "/v1/settings" });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=user,settings,whats_new",
      "/v1/settings",
    ]);
  });

  it("falls back to every read's own route when the bootstrap is refused", async () => {
    const fetchMock = stubFetch(() => json({ statusCode: 403 }, 403));
    const api = client();

    const [me, settings] = await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/settings"),
    ]);

    expect(me.data).toEqual({ route: "/v1/users/me" });
    expect(settings.data).toEqual({ route: "/v1/settings" });
    expect(urlsOf(fetchMock).slice(1).sort()).toEqual([
      "/v1/settings",
      "/v1/users/me",
    ]);
  });

  it("falls back when the bootstrap call fails on the network", async () => {
    stubFetch(() => {
      throw new TypeError("Network request failed");
    });
    const api = client();

    const [me] = await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/settings"),
    ]);

    expect(me.data).toEqual({ route: "/v1/users/me" });
  });

  it("never answers one chapter's read from another chapter's batch", async () => {
    const fetchMock = stubFetch(() => json({ user: {}, settings: {} }));
    const first = client({ chapter: "chapter-1" });
    const second = client({ chapter: "chapter-2" });

    await Promise.all([first.GET("/v1/users/me"), second.GET("/v1/settings")]);

    // One read per chapter: neither batch reaches two sections.
    expect(urlsOf(fetchMock).sort()).toEqual(["/v1/settings", "/v1/users/me"]);
  });

  it("lets a user read sent before the chapter is known join the chapter's batch", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    // Web builds a client per active chapter; the first exists before the
    // persisted chapter loads, and its reads name none.
    const early = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => "token-1",
      batchFirstScreenReads: true,
    });
    const api = client({ chapter: "chapter-1" });

    await Promise.all([
      early.GET("/v1/users/me"),
      early.GET("/v1/chapters"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=user,chapters,whats_new",
      "/v1/bootstrap?include=channels,channel_unread",
    ]);
    for (const call of fetchMock.mock.calls) {
      expect(headersOf(call).get("x-chapter-id")).toBe("chapter-1");
    }
  });

  it("keeps a chapter read that names no chapter out of another chapter's batch", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    const early = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => "token-1",
      batchFirstScreenReads: true,
    });
    const api = client({ chapter: "chapter-1" });

    await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/settings"),
      early.GET("/v1/channels"),
    ]);

    expect(urlsOf(fetchMock).sort()).toEqual([
      "/v1/bootstrap?include=user,settings,whats_new",
      "/v1/channels",
    ]);
  });

  it("never batches one session's reads with another's", async () => {
    const fetchMock = stubFetch(() => json({}));
    const first = client({ token: "token-1" });
    const second = client({ token: "token-2" });

    await Promise.all([first.GET("/v1/users/me"), second.GET("/v1/settings")]);

    expect(urlsOf(fetchMock).sort()).toEqual(["/v1/settings", "/v1/users/me"]);
  });

  it("fetches the reads that follow and answers each one's first read from them", async () => {
    const fetchMock = stubFetch((include) =>
      json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      ),
    );
    const api = client({ token: "token-companion" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
    ]);
    // The nav asks once permissions have answered; the batch already has it.
    const documents = await api.GET("/v1/documents/any");
    // A second read of it is a refetch, and goes out on its own route.
    const again = await api.GET("/v1/documents/any");

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=permissions,channels,documents_any",
      "/v1/documents/any",
    ]);
    expect(documents.data).toEqual({ section: "documents_any" });
    expect(again.data).toEqual({ route: "/v1/documents/any" });
  });

  it("lets a held answer lapse", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const fetchMock = stubFetch((include) =>
        json(Object.fromEntries(include.map((section) => [section, {}]))),
      );
      const api = client({ token: "token-lapse" });

      await Promise.all([api.GET("/v1/users/me"), api.GET("/v1/settings")]);
      vi.setSystemTime(Date.now() + FIRST_SCREEN_COMPANION_TTL_MS + 1);
      await api.GET("/v1/users/me/whats-new");

      expect(urlsOf(fetchMock)).toEqual([
        "/v1/bootstrap?include=user,settings,whats_new",
        "/v1/users/me/whats-new",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("batches a read whose query names only undefined values, as the documents list sends", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, []]))),
    );
    const api = client({ token: "token-undefined-query" });

    await Promise.all([
      api.GET("/v1/documents", {
        params: { query: { folder: undefined, search: undefined } },
      }),
      api.GET("/v1/channels"),
    ]);

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=documents,channels",
    ]);
  });

  it("holds no companion that came back null, so its read goes to its route", async () => {
    stubFetch(() =>
      json({
        permissions: { permissions: [] },
        channels: [],
        documents_any: null,
      }),
    );
    const api = client({ token: "token-null-companion" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
    ]);
    const documents = await api.GET("/v1/documents/any");

    expect(documents.data).toEqual({ route: "/v1/documents/any" });
  });

  it("lets a chapter read take over only a batch of user reads", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    const early = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => "token-takeover",
      batchFirstScreenReads: true,
    });
    const api = client({ token: "token-takeover", chapter: "chapter-1" });

    // A chapter read with no chapter header is answered for whatever chapter
    // its own route resolves; a chapter-1 batch must not answer it.
    await Promise.all([
      early.GET("/v1/channels"),
      early.GET("/v1/users/me"),
      api.GET("/v1/channels/unread"),
      api.GET("/v1/settings"),
      api.GET("/v1/chapters/current"),
      api.GET("/v1/channels/categories/list"),
    ]);

    expect(urlsOf(fetchMock).sort()).toEqual([
      "/v1/bootstrap?include=channel_unread,channel_categories",
      "/v1/bootstrap?include=settings,current_chapter",
      "/v1/channels",
      "/v1/users/me",
    ]);
  });

  it("never sends a batch with no chapter, which the bootstrap would refuse", async () => {
    // A member with no chapter yet (onboarding) reads only user sections.
    const fetchMock = stubFetch(() => json({}));
    const api = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => "token-no-chapter",
      batchFirstScreenReads: true,
    });

    await Promise.all([
      api.GET("/v1/users/me"),
      api.GET("/v1/chapters"),
      api.GET("/v1/settings"),
    ]);

    expect(urlsOf(fetchMock).sort()).toEqual([
      "/v1/chapters",
      "/v1/settings",
      "/v1/users/me",
    ]);
  });

  it("drops a session's held answers when it writes", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, []]))),
    );
    const api = client({ token: "token-write" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
    ]);
    // An upload, then the list's invalidation re-reads it: from the route.
    await api.POST("/v1/documents/upload-url", {
      body: { file_name: "a.pdf", content_type: "application/pdf" },
    } as never);
    await api.GET("/v1/documents/any");

    expect(urlsOf(fetchMock).at(-1)).toBe("/v1/documents/any");
  });

  it("tells of one trip for the reads it answered, and of each it had to let go", async () => {
    let refuses = false;
    const fetchMock = stubFetch((include) =>
      refuses
        ? json({ message: "down" }, 503)
        : json(Object.fromEntries(include.map((section) => [section, {}]))),
    );
    let told: [string, boolean, string][] = [];
    const ids: string[] = [];
    const api = client({
      token: "token-told",
      onCall: ({ route, batch, requestId }) => {
        ids.push(requestId);
        return ({ outcome }) => told.push([route, batch, outcome]);
      },
    });
    const open = () =>
      Promise.all([api.GET("/v1/users/me"), api.GET("/v1/settings")]);

    await open();
    expect(told).toEqual([["/v1/bootstrap", true, "ok"]]);
    const { headers } = fetchMock.mock.calls[0][0] as Request;
    expect(ids).toEqual([headers.get(REQUEST_ID_HEADER)]);
    expect(headers.get(CLIENT_VISIT_HEADER)).toBe("v0123456789abcdef");

    told = [];
    refuses = true;
    // A write lets go of what is held, so these ask again.
    await api.POST("/v1/tasks", { body: {} as never });
    await open();
    expect(told).toEqual([
      ["/v1/tasks", false, "ok"],
      ["/v1/bootstrap", true, "failed"],
      ["/v1/users/me", false, "ok"],
      ["/v1/settings", false, "ok"],
    ]);
  });

  it("tells only of the trip when the screen is left while its reads wait for it", async () => {
    const trip = Promise.withResolvers<Response>();
    stubFetch(() => trip.promise);
    const told: string[] = [];
    const api = client({
      token: "token-left",
      onCall: ({ route }) => {
        told.push(route);
        return () => undefined;
      },
    });
    const left = new AbortController();
    const { signal } = left;
    const reads = [
      api.GET("/v1/users/me", { signal }),
      api.GET("/v1/settings", { signal }),
    ];
    await vi.waitFor(() => expect(told).toEqual(["/v1/bootstrap"]));
    left.abort();
    // It has nothing for them, so each goes on to its own route.
    trip.resolve(json({}));
    await Promise.allSettled(reads);
    expect(told).toEqual(["/v1/bootstrap"]);
  });

  it("keeps a session's held answers through the bookkeeping around a channel open (#7463)", async () => {
    const fetchMock = stubFetch((include) =>
      json(Object.fromEntries(include.map((section) => [section, []]))),
    );
    const api = client({ token: "token-stamp" });

    await Promise.all([
      api.GET("/v1/users/me/permissions"),
      api.GET("/v1/channels"),
    ]);
    // The open stamps its channel read, then the nav's check asks for its
    // companion answer: still held, so no second call.
    await api.POST("/v1/channels/{id}/read", {
      params: { path: { id: "c1" } },
    } as never);
    await api.POST("/v1/rows", {
      body: { account: "a", sent_at: "2026-12-24T00:00:00.000Z", rows: [] },
    });
    const before = urlsOf(fetchMock).length;
    await api.GET("/v1/documents/any");

    expect(urlsOf(fetchMock).length).toBe(before);
  });

  it("waits for the bootstrap as long as a read waits for its route", () => {
    expect(FIRST_SCREEN_BATCH_TIMEOUT_MS).toBe(REQUEST_TIMEOUT_MS.read);
  });

  it("waits for a slow bootstrap instead of re-sending its reads", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(
        (input: RequestInfo | URL, init?: RequestInit) => {
          const request =
            input instanceof Request ? input : new Request(String(input), init);
          const url = new URL(request.url);
          if (url.pathname === "/v1/bootstrap") {
            // A database stall: the answer comes, but late. Like a real
            // fetch, it fails if the batch gives up first.
            return new Promise<Response>((resolve, reject) => {
              const timer = setTimeout(
                () => resolve(json({ user: { id: "me" }, settings: {} })),
                10_000,
              );
              init?.signal?.addEventListener("abort", () => {
                clearTimeout(timer);
                reject(new DOMException("aborted", "AbortError"));
              });
            });
          }
          return Promise.resolve(json({ route: url.pathname }));
        },
      );
      vi.stubGlobal("fetch", fetchMock);
      const api = client({ token: "token-slow" });

      const reads = Promise.all([
        api.GET("/v1/users/me"),
        api.GET("/v1/settings"),
      ]);
      await vi.advanceTimersByTimeAsync(10_050);
      const [me] = await reads;

      expect(me.data).toEqual({ id: "me" });
      expect(urlsOf(fetchMock).map((u) => u.split("?")[0])).toEqual([
        "/v1/bootstrap",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets a cancelled read leave a stalled batch at once", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const request =
            input instanceof Request ? input : new Request(String(input), init);
          const signal = init?.signal ?? request.signal;
          // Everything stalls; only an abort ends a call.
          return new Promise<Response>((_, reject) => {
            if (signal.aborted) {
              reject(new DOMException("aborted", "AbortError"));
              return;
            }
            signal.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          });
        }),
      );
      const api = client({ token: "token-cancel" });
      const controller = new AbortController();

      const cancelled = api
        .GET("/v1/users/me", { signal: controller.signal })
        .then(
          () => "answered",
          () => "failed",
        );
      void api.GET("/v1/settings").catch(() => undefined);
      await vi.advanceTimersByTimeAsync(1_000);
      controller.abort();
      await vi.advanceTimersByTimeAsync(50);

      await expect(
        Promise.race([cancelled, Promise.resolve("still waiting")]),
      ).resolves.toBe("failed");
    } finally {
      await vi.advanceTimersByTimeAsync(40_000);
      vi.useRealTimers();
    }
  });

  it("sends the reads on their routes when the bootstrap stalls", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(
        (input: RequestInfo | URL, init?: RequestInit) => {
          const request =
            input instanceof Request ? input : new Request(String(input), init);
          const url = new URL(request.url);
          if (url.pathname === "/v1/bootstrap") {
            // Never answers; only the abort ends it.
            return new Promise<Response>((_, reject) => {
              init?.signal?.addEventListener("abort", () =>
                reject(new DOMException("aborted", "AbortError")),
              );
            });
          }
          return Promise.resolve(json({ route: url.pathname }));
        },
      );
      vi.stubGlobal("fetch", fetchMock);
      const api = client({ token: "token-stall" });

      const reads = Promise.all([
        api.GET("/v1/users/me"),
        api.GET("/v1/settings"),
      ]);
      await vi.advanceTimersByTimeAsync(FIRST_SCREEN_BATCH_TIMEOUT_MS + 50);
      const [me] = await reads;

      expect(me.data).toEqual({ route: "/v1/users/me" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends the reads on their routes when the bootstrap's body never finishes (#4457)", async () => {
    vi.useFakeTimers();
    try {
      // The headers came; the connection dropped while the body downloaded.
      // On an iPhone (`expo/fetch`) that read never settles, and the abort
      // doesn't settle it either, so only the batch's own limit ends it.
      const fetchMock = stubFetch(
        () =>
          new Response(new ReadableStream<Uint8Array>(), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      );
      const api = client({ token: "token-dropped-body" });

      const reads = Promise.all([
        api.GET("/v1/users/me"),
        api.GET("/v1/settings"),
      ]);
      await vi.advanceTimersByTimeAsync(FIRST_SCREEN_BATCH_TIMEOUT_MS + 50);
      const [me, settings] = await reads;

      expect(me.data).toEqual({ route: "/v1/users/me" });
      expect(settings.data).toEqual({ route: "/v1/settings" });
      expect(urlsOf(fetchMock).map((u) => u.split("?")[0])).toEqual([
        "/v1/bootstrap",
        "/v1/users/me",
        "/v1/settings",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is off unless the client asks for it", async () => {
    const fetchMock = stubFetch(() => json({}));
    const api = createFrappClient({ baseUrl: BASE });

    await Promise.all([api.GET("/v1/users/me"), api.GET("/v1/settings")]);

    expect(urlsOf(fetchMock).sort()).toEqual(["/v1/settings", "/v1/users/me"]);
  });

  it("batches /v1/users/me/new-frapp in the shell layer with gate and shell reads", async () => {
    expect(
      bootstrapSectionFor("GET", "/v1/users/me/new-frapp", undefined),
    ).toBe("new_frapp_preview");
    const fetchMock = stubFetch((include) =>
      json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      ),
    );
    const api = client({ token: "token-new-frapp-wave" });

    const [preview, chapters, legal, permissions, current, channels, unread] =
      await Promise.all([
        api.GET("/v1/users/me/new-frapp"),
        api.GET("/v1/chapters"),
        api.GET("/v1/users/me/legal-acceptance"),
        api.GET("/v1/users/me/permissions"),
        api.GET("/v1/chapters/current"),
        api.GET("/v1/channels"),
        api.GET("/v1/channels/unread"),
      ]);

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=new_frapp_preview,chapters,legal_acceptance,permissions,current_chapter",
      "/v1/bootstrap?include=channels,channel_unread,documents_any",
    ]);
    expect(preview.data).toEqual({ section: "new_frapp_preview" });
    expect(chapters.data).toEqual({ section: "chapters" });
    expect(legal.data).toEqual({ section: "legal_acceptance" });
    expect(permissions.data).toEqual({ section: "permissions" });
    expect(current.data).toEqual({ section: "current_chapter" });
    expect(channels.data).toEqual({ section: "channels" });
    expect(unread.data).toEqual({ section: "channel_unread" });
  });

  it("falls back to /v1/users/me/new-frapp when chapterless or when bootstrap answers null", async () => {
    const chapterlessFetch = stubFetch(() => json({}));
    const chapterlessApi = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => "token-chapterless-preview",
      getChapterId: () => null,
      batchFirstScreenReads: true,
    });

    const [previewNoChapter] = await Promise.all([
      chapterlessApi.GET("/v1/users/me/new-frapp"),
      chapterlessApi.GET("/v1/chapters"),
    ]);

    expect(previewNoChapter.data).toEqual({ route: "/v1/users/me/new-frapp" });
    expect(urlsOf(chapterlessFetch).sort()).toEqual([
      "/v1/chapters",
      "/v1/users/me/new-frapp",
    ]);

    const nullSectionFetch = stubFetch(() =>
      json({
        new_frapp_preview: null,
        chapters: [{ chapter_id: "c-1" }],
      }),
    );
    const api = client({ token: "token-null-preview" });

    const [previewFallback, chapters] = await Promise.all([
      api.GET("/v1/users/me/new-frapp"),
      api.GET("/v1/chapters"),
    ]);

    expect(previewFallback.data).toEqual({ route: "/v1/users/me/new-frapp" });
    expect(chapters.data).toEqual([{ chapter_id: "c-1" }]);
    expect(urlsOf(nullSectionFetch)).toEqual([
      "/v1/bootstrap?include=new_frapp_preview,chapters",
      "/v1/users/me/new-frapp",
    ]);
  });

  it("batches /v1/users/me/release-ring in the shell layer", async () => {
    const fetchMock = stubFetch((include) =>
      json(
        Object.fromEntries(include.map((section) => [section, { section }])),
      ),
    );
    const api = client({ token: "token-release-ring" });

    const [ring] = await Promise.all([
      api.GET("/v1/users/me/release-ring"),
      api.GET("/v1/chapters/current"),
      api.GET("/v1/channels"),
      api.GET("/v1/channels/unread"),
    ]);

    expect(urlsOf(fetchMock)).toEqual([
      "/v1/bootstrap?include=release_ring,current_chapter",
      "/v1/bootstrap?include=channels,channel_unread",
    ]);
    expect(ring.data).toEqual({ section: "release_ring" });
  });
});
