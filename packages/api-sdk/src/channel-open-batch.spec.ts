import { afterEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "./client";
import {
  CHANNEL_OPEN_HEADER,
  CHANNEL_OPEN_HOLD_MS,
  CHANNEL_OPEN_PAGE_LIMIT,
  CHANNEL_OPEN_REREAD,
  channelOpenPartFor,
  takeChannelOpenActions,
} from "./channel-open-batch";

const BASE = "https://api.test";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const OPEN = {
  channel: { id: "c-1", name: "general", can_post: true },
  messages: [
    { id: "m-1", content: "hi" },
    { id: "m-2", content: "file" },
  ],
  actions: [{ id: "a-1", message_id: "m-1", action_type: "reaction:👍" }],
  attachments: { "m-2": [{ id: "f-1" }] },
  link_preview_images: { "m-1": "https://signed/image" },
  members: [{ user_id: "u-1" }],
  mention_roles: [{ role_id: "r-1" }],
  background: { background: "plain" },
  important: { messages: [{ id: "m-1" }], total: 1 },
};

/** Answers the open from `open` and any other route by echoing its path. */
function stubFetch(
  open: () => Response | Promise<Response> = () => json(OPEN),
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(request.url);
      if (url.pathname.endsWith("/open")) return open();
      return json({ route: `${url.pathname}${url.search}` });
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

let tokens = 0;
/** A client with a session of its own, so no test sees another's held open. */
function client() {
  const token = `token-${++tokens}`;
  return createFrappClient({
    baseUrl: BASE,
    getAuthToken: () => token,
    getChapterId: () => "chapter-1",
    batchFirstScreenReads: true,
  });
}

/** The thread's opening read, as chat-core's `readNewestPage` sends it. */
const page = (api: ReturnType<typeof client>, id = "c-1") =>
  api.GET("/v1/channels/{id}/messages", {
    params: { path: { id }, query: { limit: CHANNEL_OPEN_PAGE_LIMIT } },
    headers: { [CHANNEL_OPEN_HEADER]: "1" },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("channelOpenPartFor", () => {
  it("names the parts an open answers", () => {
    expect(
      channelOpenPartFor("GET", "/v1/channels/{id}/messages", {
        path: { id: "c" },
        query: { limit: 50 },
      }),
    ).toBeNull();
    expect(
      channelOpenPartFor(
        "GET",
        "/v1/channels/{id}/messages",
        { path: { id: "c" }, query: { limit: 50 } },
        true,
      ),
    ).toEqual({ channelId: "c", part: { kind: "messages" } });
    expect(
      channelOpenPartFor("GET", "/v1/channels/mention-roles", {
        query: { channel_id: "c" },
      }),
    ).toEqual({ channelId: "c", part: { kind: "mention_roles" } });
    expect(
      channelOpenPartFor("GET", "/v1/channels/{id}/messages/attachments", {
        path: { id: "c" },
        query: { message_ids: "m-1,m-2" },
      }),
    ).toEqual({
      channelId: "c",
      part: { kind: "attachments", messageIds: ["m-1", "m-2"] },
    });
  });

  it("leaves writes, cursors, other page sizes and chapter-wide reads alone", () => {
    const none = [
      channelOpenPartFor("POST", "/v1/channels/{id}/messages", {
        path: { id: "c" },
      }),
      channelOpenPartFor("GET", "/v1/channels/{id}/messages", {
        path: { id: "c" },
        query: { limit: 50, since: "m-1" },
      }),
      channelOpenPartFor("GET", "/v1/channels/{id}/messages", {
        path: { id: "c" },
        query: { limit: 100 },
      }),
      channelOpenPartFor("GET", "/v1/channels/mention-roles", { query: {} }),
      channelOpenPartFor("GET", "/v1/channels/{id}/pins", {
        path: { id: "c" },
      }),
    ];
    expect(none).toEqual([null, null, null, null, null]);
  });
});

describe("channel open batching (#7465)", () => {
  it("answers a channel screen's reads from one open, each with its route's body", async () => {
    const fetchMock = stubFetch();
    const api = client();

    const [channel, members, roles, background, important, messages] =
      await Promise.all([
        api.GET("/v1/channels/{id}", { params: { path: { id: "c-1" } } }),
        api.GET("/v1/channels/{id}/members", {
          params: { path: { id: "c-1" } },
        }),
        api.GET("/v1/channels/mention-roles", {
          params: { query: { channel_id: "c-1" } },
        }),
        api.GET("/v1/chat-backgrounds/channels/{id}", {
          params: { path: { id: "c-1" } },
        }),
        api.GET("/v1/channels/{id}/important", {
          params: { path: { id: "c-1" } },
        }),
        page(api),
      ]);

    expect(urlsOf(fetchMock)).toEqual(["/v1/channels/c-1/open"]);
    expect(channel.data).toEqual(OPEN.channel);
    expect(members.data).toEqual(OPEN.members);
    expect(roles.data).toEqual(OPEN.mention_roles);
    expect(background.data).toEqual(OPEN.background);
    expect(important.data).toEqual(OPEN.important);
    expect(messages.data).toEqual(OPEN.messages);
    expect(takeChannelOpenActions("c-1", ["m-1", "m-2"])).toEqual(OPEN.actions);
    // Once only.
    expect(takeChannelOpenActions("c-1", ["m-1", "m-2"])).toBeNull();
  });

  it("sends a part to its own route when the API's open doesn't bring it", async () => {
    const older: Partial<typeof OPEN> = { ...OPEN };
    delete older.important;
    const fetchMock = stubFetch(() => json(older));
    const api = client();
    const [strip] = await Promise.all([
      api.GET("/v1/channels/{id}/important", {
        params: { path: { id: "c-1" } },
      }),
      page(api),
    ]);
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/important",
    ]);
    expect(strip.data).toEqual({ route: "/v1/channels/c-1/important" });
  });

  it("answers the page's files and link images afterwards, only where the open had some", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await page(api);

    const files = await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-1,m-2" } },
    });
    const images = await api.GET(
      "/v1/channels/{id}/messages/link-preview-images",
      { params: { path: { id: "c-1" }, query: { message_ids: "m-1" } } },
    );
    const older = await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-9" } },
    });

    // m-1 had no files in the open, so that read goes to the route.
    expect(files.data).toEqual({
      route: "/v1/channels/c-1/messages/attachments?message_ids=m-1%2Cm-2",
    });
    expect(images.data).toEqual({ "m-1": "https://signed/image" });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages/attachments?message_ids=m-1%2Cm-2",
      "/v1/channels/c-1/messages/attachments?message_ids=m-9",
    ]);
    expect(older.data).toEqual({
      route: "/v1/channels/c-1/messages/attachments?message_ids=m-9",
    });
  });

  it("answers a message's files and image once: a second read is a change, and goes to its route", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await page(api);
    const read = () =>
      api.GET("/v1/channels/{id}/messages/link-preview-images", {
        params: { path: { id: "c-1" }, query: { message_ids: "m-1" } },
      });
    const first = await read();
    await read();
    const files = await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    expect(first.data).toEqual({ "m-1": "https://signed/image" });
    expect(files.data).toEqual({ "m-2": [{ id: "f-1" }] });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages/link-preview-images?message_ids=m-1",
    ]);
  });

  it("treats a newest-page read without the opening mark as a catch-up, on its own route", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await api.GET("/v1/channels/{id}/messages", {
      params: {
        path: { id: "c-1" },
        query: { limit: CHANNEL_OPEN_PAGE_LIMIT },
      },
    });
    expect(urlsOf(fetchMock)).toEqual(["/v1/channels/c-1/messages?limit=50"]);
  });

  it("never sends the opening mark to the API", async () => {
    const fetchMock = stubFetch(() => json({ message: "no" }, 404));
    const api = client();
    await page(api);
    for (const call of fetchMock.mock.calls) {
      const request =
        call[0] instanceof Request
          ? call[0]
          : new Request(String(call[0]), call[1]);
      expect(request.headers.has(CHANNEL_OPEN_HEADER)).toBe(false);
    }
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages?limit=50",
    ]);
  });

  it("does not hold an open that lands after a write by the same session", async () => {
    let land!: (response: Response) => void;
    const fetchMock = stubFetch(
      () => new Promise<Response>((resolve) => (land = resolve)),
    );
    const api = client();
    const opening = page(api);
    await vi.waitFor(() =>
      expect(urlsOf(fetchMock)).toContain("/v1/channels/c-1/open"),
    );
    await api.POST("/v1/channels/messages/{messageId}/actions", {
      params: { path: { messageId: "m-1" } },
      body: { action_type: "reaction:👍" } as never,
    });
    land(json(OPEN));
    await opening;
    await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    expect(urlsOf(fetchMock).at(-1)).toBe(
      "/v1/channels/c-1/messages/attachments?message_ids=m-2",
    );
  });

  it("sends a part read alone, with no page read to open on, to its own route", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await api.GET("/v1/channels/{id}/members", {
      params: { path: { id: "c-1" } },
    });
    expect(urlsOf(fetchMock)).toEqual(["/v1/channels/c-1/members"]);
  });

  it("falls back to every read's own route when the open fails", async () => {
    const fetchMock = stubFetch(() => json({ message: "Cannot GET" }, 404));
    const api = client();
    const [messages, members] = await Promise.all([
      page(api),
      api.GET("/v1/channels/{id}/members", {
        params: { path: { id: "c-1" } },
      }),
    ]);
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages?limit=50",
      "/v1/channels/c-1/members",
    ]);
    expect(messages.data).toEqual({
      route: "/v1/channels/c-1/messages?limit=50",
    });
    expect(members.data).toEqual({ route: "/v1/channels/c-1/members" });
    expect(takeChannelOpenActions("c-1", [])).toBeNull();
  });

  it("hands each once-only part out once: a refetch goes to its route", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await Promise.all([
      page(api),
      api.GET("/v1/channels/{id}", { params: { path: { id: "c-1" } } }),
    ]);
    await api.GET("/v1/channels/{id}", { params: { path: { id: "c-1" } } });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1",
    ]);
  });

  it.each([
    ["it was sent with the open", true],
    ["it was asked for while the open was out", false],
  ])(
    "keeps a part for the screen that asks again when a first read of it is called off: %s (#9459)",
    async (_, together) => {
      let answer: (response: Response) => void = () => undefined;
      const fetchMock = stubFetch(
        () => new Promise<Response>((resolve) => (answer = resolve)),
      );
      const api = client();
      const background = (signal?: AbortSignal) =>
        api.GET("/v1/chat-backgrounds/channels/{id}", {
          params: { path: { id: "c-1" } },
          signal,
        });
      const left = new AbortController();
      const messages = page(api);
      const batched = together ? background(left.signal) : null;
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const waiting = batched ?? background(left.signal);
      // Past the client's own middleware, so the read is waiting on the open.
      await new Promise((resolve) => setTimeout(resolve, 5));
      left.abort();
      await waiting.catch(() => undefined);
      answer(json(OPEN));
      await messages;

      expect((await background()).data).toEqual(OPEN.background);
      expect(
        urlsOf(fetchMock).filter((url) => url.endsWith("/open")),
      ).toHaveLength(1);
    },
  );

  it("opens again when the newest page is read again", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await page(api);
    await Promise.all([
      page(api),
      api.GET("/v1/channels/{id}/members", {
        params: { path: { id: "c-1" } },
      }),
    ]);
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/open",
    ]);
  });

  it("keeps an open through bookkeeping, and drops it on any other write", async () => {
    const fetchMock = stubFetch();
    const api = client();
    await page(api);
    await api.POST("/v1/channels/{id}/read", {
      params: { path: { id: "c-1" } },
    });
    await api.POST("/v1/rows", {
      body: { account: "a", sent_at: "2026-12-24T00:00:00.000Z", rows: [] },
    });
    await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    await api.POST("/v1/channels/messages/{messageId}/actions", {
      params: { path: { messageId: "m-1" } },
      body: { action_type: "reaction:👍" } as never,
    });
    await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/read",
      "/v1/rows",
      "/v1/channels/messages/m-1/actions",
      "/v1/channels/c-1/messages/attachments?message_ids=m-2",
    ]);
  });

  // The chat a tapped notification opens, read before its screen is up.
  describe("an open asked for by name (#8982)", () => {
    const named = (api: ReturnType<typeof client>) =>
      api.GET("/v1/channels/{id}/open", { params: { path: { id: "c-1" } } });
    const members = (api: ReturnType<typeof client>) =>
      api.GET("/v1/channels/{id}/members", {
        params: { path: { id: "c-1" } },
      });

    // What a launch and a tap write while the open is out.
    const writes: [
      string,
      string,
      (api: ReturnType<typeof client>) => Promise<unknown>,
    ][] = [
      [
        "the receipt that marks the notification read",
        "/v1/notifications/n-1/read",
        (api) =>
          api.PATCH("/v1/notifications/{id}/read", {
            params: { path: { id: "n-1" } },
          }),
      ],
      [
        "the phone's push token",
        "/v1/push-tokens",
        (api) => api.POST("/v1/push-tokens", { body: {} as never }),
      ],
      [
        "what the member pressed",
        "/v1/analytics/events",
        (api) => api.POST("/v1/analytics/events", { body: {} as never }),
      ],
    ];
    it.each(writes)(
      "goes out at once, and answers the screen's other reads while it is out and after, through %s",
      async (_what, url, write) => {
        let land!: (response: Response) => void;
        const fetchMock = stubFetch(
          () => new Promise<Response>((resolve) => (land = resolve)),
        );
        const api = client();
        const opening = named(api);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const written = write(api);
        const during = members(api);
        await written;
        land(json(OPEN));

        expect((await opening).data).toEqual(OPEN);
        expect((await during).data).toEqual(OPEN.members);
        const files = await api.GET("/v1/channels/{id}/messages/attachments", {
          params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
        });
        expect(files.data).toEqual({ "m-2": [{ id: "f-1" }] });
        expect(urlsOf(fetchMock)).toEqual(["/v1/channels/c-1/open", url]);
      },
    );

    it.each(["on its way", "held"])(
      "never answers a read that follows someone else's change from an open %s (#8804)",
      async (when) => {
        let land!: (response: Response) => void;
        const fetchMock = stubFetch(
          () => new Promise<Response>((resolve) => (land = resolve)),
        );
        const api = client();
        const opening = named(api);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const reread = () =>
          api.GET("/v1/channels/{id}/important", {
            params: { path: { id: "c-1" } },
            headers: { [CHANNEL_OPEN_HEADER]: CHANNEL_OPEN_REREAD },
          });
        const early = when === "on its way" ? await reread() : null;
        land(json(OPEN));
        await opening;
        const answer = early ?? (await reread());

        expect(answer.data).toEqual({ route: "/v1/channels/c-1/important" });
        const sent = fetchMock.mock.calls[1]!;
        const request =
          sent[0] instanceof Request
            ? sent[0]
            : new Request(String(sent[0]), sent[1]);
        expect(request.headers.has(CHANNEL_OPEN_HEADER)).toBe(false);
        // The open still answers the rest.
        expect((await members(api)).data).toEqual(OPEN.members);
        expect(urlsOf(fetchMock)).toEqual([
          "/v1/channels/c-1/open",
          "/v1/channels/c-1/important",
        ]);
      },
    );

    it("hands back its own failure, once, and leaves the others to their routes", async () => {
      const fetchMock = stubFetch(() => json({ message: "no" }, 500));
      const api = client();
      const [opened, listed] = await Promise.all([named(api), members(api)]);
      expect(opened.response.status).toBe(500);
      expect(listed.data).toEqual({ route: "/v1/channels/c-1/members" });
      expect(urlsOf(fetchMock)).toEqual([
        "/v1/channels/c-1/open",
        "/v1/channels/c-1/members",
      ]);
    });
  });

  it("stops answering once the hold has passed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T10:00:00.000Z"));
    const fetchMock = stubFetch();
    const api = client();
    await page(api);
    vi.setSystemTime(Date.now() + CHANNEL_OPEN_HOLD_MS + 1);
    await api.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages/attachments?message_ids=m-2",
    ]);
  });

  it("never answers one session's read from another's open", async () => {
    const fetchMock = stubFetch();
    const first = client();
    const second = client();
    await page(first);
    await second.GET("/v1/channels/{id}/messages/attachments", {
      params: { path: { id: "c-1" }, query: { message_ids: "m-2" } },
    });
    expect(urlsOf(fetchMock)).toEqual([
      "/v1/channels/c-1/open",
      "/v1/channels/c-1/messages/attachments?message_ids=m-2",
    ]);
  });
});
