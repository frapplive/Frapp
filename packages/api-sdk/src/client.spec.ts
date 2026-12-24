import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_APP_HEADER,
  CLIENT_VERSION_HEADER,
  TIME_ZONE_HEADER,
  REQUEST_ID_HEADER,
  REQUEST_TIMEOUT_MS,
  createFrappClient,
  type FrappClientConfig,
  ResponseCutOffError,
  isRequestTimeout,
  mintRequestId,
  withRequestIdInit,
} from "./client";
import { statusOf } from "./api-error";
import { CLIENT_BUILD_HEADER, CLIENT_HIDDEN_HEADER } from "@repo/validation";

function sentRequest(): Request {
  const [input, init] = vi.mocked(fetch).mock.calls[0] as [
    RequestInfo | URL,
    RequestInit | undefined,
  ];
  if (input instanceof Request) {
    return input;
  }
  return new Request(String(input), init);
}

describe("mintRequestId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("mints a req_ prefixed uuid, not a sentry-trace value", () => {
    const id = mintRequestId();
    expect(id).toMatch(/^req_[0-9a-f-]{36}$/i);
    expect(id).not.toMatch(/^[0-9a-f]{32}-[0-9a-f]{16}-/);
  });

  it("gives distinct ids to distinct calls", () => {
    expect(mintRequestId()).not.toBe(mintRequestId());
  });

  it("falls back to getRandomValues when randomUUID is missing", () => {
    const getRandomValues = vi.fn(<T extends ArrayBufferView>(array: T): T => {
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(7);
      return array;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    const id = mintRequestId();
    expect(id).toMatch(/^req_[0-9a-f-]{36}$/i);
    expect(getRandomValues).toHaveBeenCalledTimes(1);
  });

  it("still mints when crypto is absent (React Native today)", () => {
    vi.stubGlobal("crypto", undefined);
    const id = mintRequestId();
    expect(id).toMatch(/^req_[0-9a-f-]{36}$/i);
  });
});

describe("withRequestIdInit", () => {
  it("mints x-request-id when none was supplied", () => {
    const init = withRequestIdInit({ method: "GET" });
    const headers = new Headers(init.headers);
    expect(headers.get(REQUEST_ID_HEADER)).toMatch(/^req_[0-9a-f-]{36}$/i);
    expect(headers.get("sentry-trace")).toBeNull();
  });

  it("preserves a caller-supplied x-request-id", () => {
    const init = withRequestIdInit({
      headers: { [REQUEST_ID_HEADER]: "req_already" },
    });
    expect(new Headers(init.headers).get(REQUEST_ID_HEADER)).toBe(
      "req_already",
    );
  });
});

describe("createFrappClient request id", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubFetch() {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("attaches a minted x-request-id when the caller did not set one", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });

    await client.GET("/health");

    const id = sentRequest().headers.get(REQUEST_ID_HEADER);
    expect(id).toMatch(/^req_[0-9a-f-]{36}$/i);
  });

  it("preserves a caller-supplied x-request-id", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });

    await client.GET("/health", {
      headers: { [REQUEST_ID_HEADER]: "already-set" },
    });

    expect(sentRequest().headers.get(REQUEST_ID_HEADER)).toBe("already-set");
  });

  it("does not treat Authorization or x-chapter-id as the request id", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getAuthToken: () => "token-abc",
      getChapterId: () => "chapter-1",
    });

    await client.GET("/health");

    const headers = sentRequest().headers;
    expect(headers.get("Authorization")).toBe("Bearer token-abc");
    expect(headers.get("x-chapter-id")).toBe("chapter-1");
    expect(headers.get(REQUEST_ID_HEADER)).toMatch(/^req_[0-9a-f-]{36}$/i);
    expect(headers.get(REQUEST_ID_HEADER)).not.toBe("token-abc");
    expect(headers.get(REQUEST_ID_HEADER)).not.toBe("chapter-1");
  });
});

describe("createFrappClient chapter header", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
  }

  it("sends the active chapter when the call names none", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getChapterId: () => "chapter-active",
    });

    await client.GET("/health");

    expect(sentRequest().headers.get("x-chapter-id")).toBe("chapter-active");
  });

  it("keeps a chapter the call names itself (#4767)", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getChapterId: () => "chapter-active",
    });

    await client.GET("/health", {
      headers: { "x-chapter-id": "chapter-other" },
    });

    expect(sentRequest().headers.get("x-chapter-id")).toBe("chapter-other");
  });
});

describe("createFrappClient client version", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
  }

  it("sends the configured build on every request", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      clientVersion: "ios/0.9.0+12",
    });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(CLIENT_VERSION_HEADER)).toBe(
      "ios/0.9.0+12",
    );
  });

  it("sends no header when none is configured, as on web", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.has(CLIENT_VERSION_HEADER)).toBe(false);
    expect(sentRequest().headers.has(CLIENT_APP_HEADER)).toBe(false);
  });

  it("sends the configured app id on every request (#6487)", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      clientApp: "live.frapp.mobile.staging",
    });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(CLIENT_APP_HEADER)).toBe(
      "live.frapp.mobile.staging",
    );
  });

  it("sends the web build, and marks a call from a hidden tab (#7512)", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      clientBuild: "a0c8435",
    });
    vi.stubGlobal("document", { visibilityState: "hidden" });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(CLIENT_BUILD_HEADER)).toBe("a0c8435");
    expect(sentRequest().headers.get(CLIENT_HIDDEN_HEADER)).toBe("1");
  });

  it("marks a visible tab 0, so the cached preflight covers both", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });
    vi.stubGlobal("document", { visibilityState: "visible" });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(CLIENT_HIDDEN_HEADER)).toBe("0");
    expect(sentRequest().headers.has(CLIENT_BUILD_HEADER)).toBe(false);
  });

  it("sends no hidden mark off the browser", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.has(CLIENT_HIDDEN_HEADER)).toBe(false);
  });

  it("sends the device's zone so pushes can name local times", async () => {
    stubFetch();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getTimeZone: () => "America/Chicago",
    });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(TIME_ZONE_HEADER)).toBe("America/Chicago");
  });

  it("defaults the zone to the runtime's own", async () => {
    stubFetch();
    const client = createFrappClient({ baseUrl: "http://api.test" });

    await client.GET("/v1/client-policy");

    expect(sentRequest().headers.get(TIME_ZONE_HEADER)).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });
});

describe("createFrappClient onUnauthorized", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubStatus(status: number) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status })),
    );
  }

  it("reports a 401 for a request that carried a token", async () => {
    stubStatus(401);
    const onUnauthorized = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getAuthToken: () => "token",
      onUnauthorized,
    });

    await client.GET("/v1/client-policy");

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not report a 401 for a request sent without a token", async () => {
    stubStatus(401);
    const onUnauthorized = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getAuthToken: () => null,
      onUnauthorized,
    });

    await client.GET("/v1/client-policy");

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  // Web's reader throws when the sign-in refresh couldn't reach Auth, so the
  // read is never sent tokenless (FRAPP-API-E, #5360).
  it("sends nothing when the token reader throws, and rejects with its error", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const held = new TypeError("Failed to fetch (sign-in refresh)");
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getAuthToken: () => Promise.reject(held),
    });

    await expect(client.GET("/v1/client-policy")).rejects.toBe(held);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not report a 403, which is a refusal, not a dead session", async () => {
    stubStatus(403);
    const onUnauthorized = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      getAuthToken: () => "token",
      onUnauthorized,
    });

    await client.GET("/v1/client-policy");

    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("createFrappClient failed calls (#3394)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const answer = (response: Response) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

  it("gives an empty-bodied 502 (Content-Length: 0) an error carrying its status", async () => {
    answer(
      new Response(null, { status: 502, headers: { "Content-Length": "0" } }),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { error } = await client.POST("/v1/events", { body: {} as never });

    expect(error).toEqual({ statusCode: 502, message: undefined });
    expect(statusOf(error)).toBe(502);
  });

  it("gives an empty text body the same, so `if (error) throw error` throws", async () => {
    answer(new Response("", { status: 503 }));
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { error } = await client.GET("/v1/events");

    expect(error).toBeTruthy();
    expect(statusOf(error)).toBe(503);
  });

  it("keeps the API's own refusal as it was sent", async () => {
    const refusal = { statusCode: 403, message: "Forbidden", code: "x.y" };
    answer(
      new Response(JSON.stringify(refusal), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { error } = await client.GET("/v1/events");

    expect(error).toEqual(refusal);
  });

  it("drops a gateway's HTML page but keeps its status", async () => {
    answer(new Response("<html>Bad Gateway</html>", { status: 502 }));
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { error } = await client.GET("/v1/events");

    expect(error).toEqual({ statusCode: 502, message: undefined });
  });

  it.each(["GET", "PUT", "POST", "DELETE", "PATCH"] as const)(
    "settles an empty-bodied 502 the same way through %s",
    async (method) => {
      answer(new Response(null, { status: 502 }));
      const client = createFrappClient({ baseUrl: "http://api.test" });
      const call = client[method] as unknown as (
        path: string,
        init?: unknown,
      ) => Promise<{ error?: unknown }>;

      const { error } = await call("/v1/events");

      expect(statusOf(error)).toBe(502);
    },
  );

  it("settles it through the generic request() too", async () => {
    answer(new Response(null, { status: 502 }));
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { error } = await client.request("get", "/v1/events");

    expect(statusOf(error)).toBe(502);
  });

  it("still resolves a 204 with no body and no error", async () => {
    answer(new Response(null, { status: 204 }));
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const result = await client.DELETE("/v1/events/{id}", {
      params: { path: { id: "e1" } },
    });

    expect(result.error).toBeUndefined();
    expect(result.response.status).toBe(204);
  });
});

describe("createFrappClient request timeout (#3433)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A `fetch` that never answers, and records the signal it was given. */
  const hang = () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.signal) signals.push(init.signal);
        return new Promise<Response>(() => undefined);
      }),
    );
    return signals;
  };

  it.each([
    [
      "a read",
      () => createFrappClient({ baseUrl: "http://api.test" }).GET("/v1/events"),
      REQUEST_TIMEOUT_MS.read,
    ],
    [
      "a write",
      () =>
        createFrappClient({ baseUrl: "http://api.test" }).POST("/v1/events", {
          body: {} as never,
        }),
      REQUEST_TIMEOUT_MS.write,
    ],
    [
      "a chat send",
      () =>
        createFrappClient({ baseUrl: "http://api.test" }).POST(
          "/v1/channels/{id}/messages",
          { params: { path: { id: "c1" } }, body: {} as never },
        ),
      REQUEST_TIMEOUT_MS.watched,
    ],
    [
      "a model call",
      () =>
        createFrappClient({ baseUrl: "http://api.test" }).POST(
          "/v1/ai/away-summary",
          {
            body: {} as never,
          },
        ),
      REQUEST_TIMEOUT_MS.model,
    ],
  ] as const)(
    "fails %s that never answers after its limit, and aborts it",
    async (_name, send, limit) => {
      vi.useFakeTimers();
      const signals = hang();

      const settled = expect(send()).rejects.toSatisfy(isRequestTimeout);
      await vi.advanceTimersByTimeAsync(limit - 1);
      expect(signals[0]?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      await settled;
      expect(signals[0]?.aborted).toBe(true);
    },
  );

  it("fails as React Native's own timeout, the shape every dead-request reader knows", async () => {
    vi.useFakeTimers();
    hang();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      requestTimeoutMs: 10,
    });

    const call = client.GET("/v1/events").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10);
    const error = (await call) as Error;

    // `@repo/observability`'s reporter reads the message only on a TypeError
    // ("Network request timed out" is in its dead-fetch list), and mobile
    // check-in reads `instanceof TypeError` as an attempt that got no answer.
    expect(error).toBeInstanceOf(TypeError);
    expect(error.name).toBe("TypeError");
    expect(error.message).toBe("Network request timed out");
  });

  it("fails a response whose body stalls after its headers", async () => {
    vi.useFakeTimers();
    let bodySignal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodySignal = init?.signal ?? undefined;
        const stalled = new Response(
          new ReadableStream({ start: () => undefined }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
        return Promise.resolve(stalled);
      }),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const settled = expect(client.GET("/v1/events")).rejects.toSatisfy(
      isRequestTimeout,
    );
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS.read);

    await settled;
    expect(bodySignal?.aborted).toBe(true);
  });

  it.each([
    ["with no length", {}],
    ["with its declared length", { "Content-Length": "64" }],
  ])(
    "fails a 2xx whose body arrived cut off, %s, as a dead request (#4457)",
    async (_name, extra) => {
      // Android's expo/fetch: the connection dropped mid-body, and `text()`
      // resolved with what had arrived.
      vi.stubGlobal(
        "fetch",
        vi.fn(() =>
          Promise.resolve(
            new Response('{"events":[{"id":"evt_1","ti', {
              status: 200,
              headers: { "Content-Type": "application/json", ...extra },
            }),
          ),
        ),
      );
      const client = createFrappClient({ baseUrl: "http://api.test" });

      const error = (await client
        .GET("/v1/events")
        .catch((thrown: unknown) => thrown)) as Error;

      expect(error).toBeInstanceOf(ResponseCutOffError);
      // Every dead-request reader knows this shape: the Sentry reporter's
      // dead-fetch list, `errorCopy`, `canTryAgain`, the retry predicates.
      expect(error).toBeInstanceOf(TypeError);
      expect(error.name).toBe("TypeError");
      expect(error.message).toBe("Network request failed");
      expect(error.cause).toBeInstanceOf(SyntaxError);
    },
  );

  it("still reads an error answer whose body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response("<html>Bad gateway</html>", {
            status: 502,
            headers: { "Content-Type": "text/html" },
          }),
        ),
      ),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const result = await client.GET("/v1/events");

    expect(result.response.status).toBe(502);
    expect(statusOf(result.error)).toBe(502);
  });

  it("lets a stream run past the limit, and still stops it on the caller's abort", async () => {
    vi.useFakeTimers();
    let sent: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent = init?.signal ?? undefined;
        return Promise.resolve(
          new Response(new ReadableStream({ start: () => undefined }), {
            status: 200,
            headers: { "Content-Type": "text/event-stream; charset=utf-8" },
          }),
        );
      }),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });
    const stop = new AbortController();

    const { data } = await client.POST("/v1/ai/ask", {
      body: {} as never,
      parseAs: "stream",
      signal: stop.signal,
    });
    expect(data).toBeInstanceOf(ReadableStream);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS.write * 2);
    expect(sent?.aborted).toBe(false);

    stop.abort();
    expect(sent?.aborted).toBe(true);
  });

  it("aborts the request when the caller's signal does (a cancelled query)", async () => {
    const signals = hang();
    const client = createFrappClient({ baseUrl: "http://api.test" });
    const caller = new AbortController();

    void client.GET("/v1/events", { signal: caller.signal }).catch(() => {});
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    expect(signals[0]?.aborted).toBe(false);
    caller.abort();

    expect(signals[0]?.aborted).toBe(true);
  });

  it("clears its timer once the response arrives", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("[]", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const client = createFrappClient({ baseUrl: "http://api.test" });

    const { data } = await client.GET("/v1/events");

    expect(data).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("createFrappClient onFailedRequest (#8313)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tells the route pattern, method, status and code of a refused call", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ statusCode: 409, code: "invite.expired" }),
            { status: 409, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    const onFailedRequest = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      onFailedRequest,
    });
    await client.GET("/health");
    expect(onFailedRequest).toHaveBeenCalledWith({
      route: "/health",
      method: "GET",
      status: 409,
      code: "invite.expired",
    });
  });

  it("tells a call that never got an answer, with no status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Network request failed");
      }),
    );
    const onFailedRequest = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      onFailedRequest,
    });
    await expect(client.GET("/health")).rejects.toThrow();
    expect(onFailedRequest).toHaveBeenCalledWith({
      route: "/health",
      method: "GET",
      status: null,
      code: "TypeError",
    });
  });

  it("says nothing for a call the app cancelled itself", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted.", "AbortError");
      }),
    );
    const onFailedRequest = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      onFailedRequest,
    });
    await expect(client.GET("/health")).rejects.toThrow();
    expect(onFailedRequest).not.toHaveBeenCalled();
  });

  it("says nothing for a call that worked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ status: "ok" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const onFailedRequest = vi.fn();
    const client = createFrappClient({
      baseUrl: "http://api.test",
      onFailedRequest,
    });
    await client.GET("/health");
    expect(onFailedRequest).not.toHaveBeenCalled();
  });
});

describe("createFrappClient holdFor (#8691)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A hold on every call, both ways. */
  const both = (hold: () => Promise<void> | null) => () => ({
    send: hold(),
    answer: hold,
  });
  function setup(holdFor: FrappClientConfig["holdFor"]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json([])),
    );
    return createFrappClient({
      baseUrl: "https://api.example.test",
      getAuthToken: async () => "t",
      getChapterId: () => "c1",
      holdFor,
    });
  }

  it("sends nothing until the hold ends, and lets what isn't held go", async () => {
    let end = () => undefined as void;
    let hold: Promise<void> | null = new Promise((resolve) => (end = resolve));
    const client = setup((route) =>
      route === "/v1/chapters" ? null : both(() => hold)(),
    );
    await client.GET("/v1/chapters");
    expect(fetch).toHaveBeenCalledTimes(1);

    const held = client.GET("/v1/channels");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(fetch).toHaveBeenCalledTimes(1);
    hold = null;
    end();
    await held;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps back an answer that lands once a hold has started", async () => {
    let end = () => undefined as void;
    let hold: Promise<void> | null = null;
    const client = setup(both(() => hold));
    let answered = false;
    const read = client.GET("/v1/channels").then(() => (answered = true));
    hold = new Promise((resolve) => (end = resolve));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(answered).toBe(false);
    end();
    await read;
    expect(answered).toBe(true);
  });

  it("sends a call only its answer is held for, and drops that answer when it is refused", async () => {
    let refuse = () => undefined as void;
    const hold = new Promise<void>((_resolve, reject) => {
      refuse = () => reject(new Error("refused"));
    });
    const client = setup(() => ({ send: null, answer: () => hold }));
    const read = client.GET("/v1/channels/{id}/open", {
      params: { path: { id: "c1" } },
    });
    let settled = false;
    void read.then(
      () => (settled = true),
      () => (settled = true),
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
    refuse();
    await expect(read).rejects.toThrow("refused");
  });

  // The tapped chat's reader asks another route when its open fails (#8982).
  it.each([
    ["waits with a failure as with an answer", null, "Failed to fetch"],
    ["hands over the refusal, not the failure", "refused", "refused"],
  ])("%s", async (_what, refusal, said) => {
    let settle = () => undefined as void;
    const hold = new Promise<void>((resolve, reject) => {
      settle = () => (refusal ? reject(new Error(refusal)) : resolve());
    });
    const client = setup(() => ({ send: null, answer: () => hold }));
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    let failed = false;
    const read = client
      .GET("/v1/channels/{id}/open", { params: { path: { id: "c1" } } })
      .catch((error: unknown) => {
        failed = true;
        return error;
      });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(failed).toBe(false);
    settle();
    expect(await read).toMatchObject({ message: said });
  });

  it("fails a call the hold refuses, unsent", async () => {
    const client = setup(both(() => Promise.reject(new Error("refused"))));
    await expect(client.GET("/v1/channels")).rejects.toThrow("refused");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ends a wait that outlasts the call's own limit as a timeout", async () => {
    vi.useFakeTimers();
    const client = setup(both(() => new Promise(() => undefined)));
    const read = client.GET("/v1/channels").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS.read);
    expect(isRequestTimeout(await read)).toBe(true);
  });
});
