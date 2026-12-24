import createClient, { Middleware } from "openapi-fetch";
import { abortReason } from "./abort";
import { codeOf, failureOf } from "./api-error";
import {
  CLIENT_APP_HEADER,
  CLIENT_BUILD_HEADER,
  CLIENT_DEVICE_HEADER,
  CLIENT_HIDDEN_HEADER,
  CLIENT_UPDATE_HEADER,
  CLIENT_VERSION_HEADER,
  CLIENT_VISIT_HEADER,
  READ_METHODS,
  TIME_ZONE_HEADER,
} from "@repo/validation";
import {
  createFirstScreenBatchMiddleware,
  FIRST_SCREEN_BATCH_TIMEOUT_MS,
} from "./first-screen-batch";
import {
  CHANNEL_OPEN_TIMEOUT_MS,
  createChannelOpenMiddleware,
} from "./channel-open-batch";
import { noteApiRequest } from "./read-counter";
import { mintRequestId, REQUEST_ID_HEADER } from "./request-id";

// Re-exported: callers have always imported these from the client.
export { mintRequestId, REQUEST_ID_HEADER } from "./request-id";
import type { paths } from "./types";

export interface FrappClientConfig {
  baseUrl: string;
  getAuthToken?: () => string | null | Promise<string | null>;
  getChapterId?: () => string | null;
  /**
   * The calling build, sent as {@link CLIENT_VERSION_HEADER} on every request
   * (#2526): `<ios|android>/<version>+<build>`. A store binary can't be
   * updated from here, so this header is how the API tells builds apart, and
   * `GET /v1/client-policy` reads it to decide whether a build is still
   * served. Mobile native builds set it; Expo Go leaves it unset. The web app
   * sets `desktop-<mac|windows|linux>/<version>` inside the desktop app
   * (#6611), which the policy doesn't govern, and nothing in a browser.
   */
  clientVersion?: string;
  /**
   * The calling app's id, sent as {@link CLIENT_APP_HEADER} on every request
   * (#6487): `live.frapp.mobile` or `live.frapp.mobile.staging`. Mobile native
   * builds set it; web and Expo Go leave it unset.
   */
  clientApp?: string;
  /**
   * The web app's build, sent as {@link CLIENT_BUILD_HEADER} on every request
   * so the API's speed recorder can tell builds of the dashboard apart
   * (#7512): the first characters of the commit it was built from. The phone
   * and the desktop app name theirs in `clientVersion` instead.
   */
  clientBuild?: string;
  /**
   * The phone's model ("iPhone 17"), sent as {@link CLIENT_DEVICE_HEADER} so
   * Signed-in devices can name this phone (#6564). The phone app sets it;
   * the web and the desktop app leave it unset.
   */
  clientDevice?: string;
  /**
   * What each call says of the visit it was made in, sent as
   * {@link CLIENT_VISIT_HEADER}: the app recorder's `visit`. Asked in the same
   * moment as {@link onCall}, so the app's row of a call and the API's agree.
   */
  clientVisit?: () => string | undefined;
  /**
   * The over-the-air update the phone runs, sent as
   * {@link CLIENT_UPDATE_HEADER}: the app recorder's `update`. The web has none.
   */
  clientUpdate?: string;
  /**
   * Called when the API answers a request that carried a bearer token with a
   * 401: the API no longer accepts this session. The usual cause is an
   * account deleted on another device, whose Supabase access token stays
   * valid until it expires while `SupabaseAuthGuard` refuses every call.
   *
   * The SDK only reports it. The app decides whether the session is really
   * over (it asks Supabase Auth) and signs out, so one place owns that
   * outcome instead of every screen rendering its own failure for it.
   * A 401 for a request sent without a token is not reported: that one is
   * the caller's missing sign-in, not a session the API turned down.
   */
  onUnauthorized?: () => void;
  /**
   * The zone this device's clock reads in, sent as {@link TIME_ZONE_HEADER}.
   * Defaults to the runtime's own (`Intl`), which is right for both the
   * browser and the phone; a test can pin it.
   */
  getTimeZone?: () => string | null;
  /**
   * Answer the reads a screen fires together from `GET /v1/bootstrap`, the
   * shell's and the page's as two calls at once (#4709, #5049): see
   * `createFirstScreenBatchMiddleware`, and a channel screen's from
   * `GET /v1/channels/{id}/open` (#7465, `createChannelOpenMiddleware`).
   * The web dashboard and the phone app turn it on; off by default, so a client that doesn't ask
   * sends every read on its own route as before.
   */
  batchFirstScreenReads?: boolean;
  /**
   * Replaces {@link requestTimeoutMs}'s choice for every request; a test can
   * shorten it. Unset, each request gets its own limit.
   */
  requestTimeoutMs?: number;
  /**
   * Told of every call as it starts, and through what it returns, how it ended:
   * a write when the app makes it, a read once it goes out by itself. A read
   * answered from a batch was never a call; the batch is one, `batch` marks it.
   * The apps record it (`recordCall` in `@repo/observability`). Whatever this
   * throws stays here: recording never breaks a call.
   */
  onCall?: (call: ApiCall) => (ended: ApiCallEnd) => void;
  /**
   * What a call to `route`, filled in with `path`, waits for, asked as it is
   * made: `send` before it goes out, and `answer` once it has answered or
   * failed, before that is handed over (null: nothing). The apps hold
   * everything but the access check's own reads while they draw a saved copy
   * (`access-hold.ts` in `@repo/hooks`, #8691). A call that waits longer than
   * its own limit fails as timed out.
   */
  holdFor?: (
    route: string,
    path?: Readonly<Record<string, unknown>>,
  ) => {
    send: Promise<void> | null;
    answer: () => Promise<void> | null;
  } | null;
}

/** One call, as {@link FrappClientConfig.onCall} hears it. */
export type ApiCall = {
  method: string;
  /** Whether it only reads. */
  read: boolean;
  /** Its path as the contract writes it (`/v1/channels/{id}`), never an id. */
  route: string;
  /** The `x-request-id` it goes with, which the API's own row of it carries. */
  requestId: string;
  chapterId: string | null;
  /** How long it has waited since the app made it: a sign-in, a held screen. */
  waitedMs: number;
  /** What its path was filled with, and its body: to look at, never to keep. */
  path?: Record<string, unknown>;
  body?: unknown;
  /** Whether this is one trip for the reads a screen fired together. */
  batch: boolean;
};

/** How a call ended. */
export type ApiCallEnd = {
  /** `abandoned`: whoever asked cancelled it (a screen left mid-load). */
  outcome: "ok" | "refused" | "failed" | "timed_out" | "abandoned";
  /** The answer's status; null when none came: offline, timed out, cut off. */
  status: number | null;
  /** The API's error code, or what the call failed with. */
  code: string | null;
};

/**
 * How long an API request may wait for its response (#3433;
 * `spec/ui/resilience/api-retry.md` § Per-Endpoint Timeout Configuration has
 * why every one has a limit): 15s for a read, 20s for a write, 10s for what
 * the member is watching (search, a chat send), and 90s for the calls that answer only once
 * slow work is done (a model call, a Google Drive copy, a Discord scan).
 *
 * Nothing else bounds it on Android. React Native's OkHttp client is built
 * with connect, read and write timeouts of 0 ("no timeout"), so a request on a
 * half-open connection (a Wi-Fi to cellular handoff) never fails, its query
 * sits in `isFetching` for good, and it holds one of OkHttp's five
 * connections to the API host. Uploads don't go through this client (they
 * `PUT` to a signed storage URL), so they aren't held to it.
 *
 * It bounds the whole response, body included, except a streamed one (Ask's,
 * whose headers go out before the model starts), which it bounds only up to
 * its headers.
 */
export const REQUEST_TIMEOUT_MS = {
  read: 15_000,
  write: 20_000,
  watched: 10_000,
  model: 90_000,
} as const;

/** The requests whose limit isn't their method's, by `METHOD schemaPath`. */
const TIMEOUT_BY_ROUTE: Readonly<Record<string, number>> = {
  "GET /v1/search": REQUEST_TIMEOUT_MS.watched,
  "GET /v1/members/search": REQUEST_TIMEOUT_MS.watched,
  // Idempotent by `client_message_id`, so a send cut off here and sent again
  // lands once (`spec/ui/resilience/message-delivery.md`).
  "POST /v1/channels/{id}/messages": REQUEST_TIMEOUT_MS.watched,
  // A model call answered in the request, not streamed (Ask streams).
  "POST /v1/ai/act": REQUEST_TIMEOUT_MS.model,
  "POST /v1/ai/act/event-audience": REQUEST_TIMEOUT_MS.model,
  "POST /v1/ai/away-summary": REQUEST_TIMEOUT_MS.model,
  // Copies the whole file out of Google Drive before it answers.
  "POST /v1/google-drive-links": REQUEST_TIMEOUT_MS.model,
};

/** The limit {@link REQUEST_TIMEOUT_MS} sets for one request. */
const requestTimeoutMs = (method: string, schemaPath: string): number =>
  TIMEOUT_BY_ROUTE[`${method.toUpperCase()} ${schemaPath}`] ??
  (method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD"
    ? REQUEST_TIMEOUT_MS.read
    : REQUEST_TIMEOUT_MS.write);

/**
 * What a request that ran out of time fails with: a `TypeError` reading
 * "Network request timed out", the shape React Native's own timeout has. So
 * every reader of a dead request already knows it: `@repo/hooks`' `errorCopy`
 * and `canTryAgain` (the connection copy, with Try again), the Sentry query
 * reporter (`@repo/observability`, one `network` issue rather than an
 * exception per screen), mobile check-in's `instanceof TypeError`, and the
 * retry predicates, which retry a statusless failure.
 */
export class RequestTimeoutError extends TypeError {
  constructor() {
    super("Network request timed out");
  }
}

/**
 * What a call fails with when a 2xx answer's body arrived cut off: a
 * `TypeError` reading "Network request failed", React Native's own dead-fetch
 * shape, for the same readers as {@link RequestTimeoutError}.
 *
 * It is how a connection that drops while a body downloads reaches the app
 * on Android (#4457, read from expo 57.0.13's `NativeResponse.kt`): the
 * native body pump swallows the read's `IOException` and marks the body
 * complete anyway, so `text()` resolves with what had arrived, and
 * openapi-fetch's JSON parse throws a `SyntaxError`, which the Sentry
 * reporter would file as one exception per screen. On iOS the same read never
 * settles, and the request's limit ends it as a {@link RequestTimeoutError}.
 * The API only ever answers JSON in full, so a 2xx body that does not parse
 * is read as cut off; the original error is kept as `cause`.
 */
export class ResponseCutOffError extends TypeError {
  constructor(cause: unknown) {
    super("Network request failed");
    this.cause = cause;
  }
}

/** Whether `error` is a request this client gave up on (#3433). */
export const isRequestTimeout = (error: unknown): boolean =>
  error instanceof RequestTimeoutError;

/** A streamed answer, which runs as long as its body does: Ask's. */
const isStream = (response: Response): boolean =>
  (response.headers.get("Content-Type") ?? "").includes("text/event-stream");

/** Statuses whose response may not carry a body (`new Response` refuses one). */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/**
 * `fetch`, failing with {@link RequestTimeoutError} when `timeoutOf(request)`
 * runs out before the response is in, body included. A streamed response
 * ({@link isStream}) is bounded only up to its headers, since its body runs as
 * long as the answer does; any other body is read here, under the same limit,
 * so a connection that goes half-open after the headers still fails.
 *
 * The caller's own `signal` (TanStack Query's when a query is cancelled,
 * Ask's Stop) aborts the request for as long as it lives, body included: the
 * request goes out on a controller that both abort. The global `fetch` is
 * read per call, so an instrumented one (Sentry's) installed after the client
 * was built is still the one used. The timeout also rejects by itself rather
 * than only aborting, so a `fetch` that ignores its signal still lets go.
 */
const fetchWithTimeout =
  (timeoutOf: (request: Request) => number) =>
  async (request: Request, init?: RequestInit): Promise<Response> => {
    // The click-to-content timer's read count (#7604): one per trip, and
    // answered once it is in or has failed (#8162).
    const answered = noteApiRequest(request.method);
    let ok = false;
    const controller = new AbortController();
    const callerSignal = request.signal as AbortSignal | null | undefined;
    // Never removed: a stream's body outlives this function, and the caller
    // must still be able to stop it. It goes with the caller's signal.
    if (callerSignal?.aborted) controller.abort(abortReason(callerSignal));
    else
      callerSignal?.addEventListener(
        "abort",
        () => controller.abort(abortReason(callerSignal)),
        { once: true },
      );

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new RequestTimeoutError();
        controller.abort(error);
        reject(error);
      }, timeoutOf(request));
    });
    try {
      const response = await Promise.race([
        globalThis.fetch(request, { ...init, signal: controller.signal }),
        timedOut,
      ]);
      if (isStream(response)) {
        ok = response.ok;
        return response;
      }
      const body = NULL_BODY_STATUSES.has(response.status)
        ? null
        : await Promise.race([response.text(), timedOut]);
      ok = response.ok;
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } finally {
      clearTimeout(timer);
      answered(ok);
    }
  };

/** The client's request methods, each wrapped by {@link createFrappClient}. */
const REQUEST_METHODS = [
  "GET",
  "PUT",
  "POST",
  "DELETE",
  "OPTIONS",
  "HEAD",
  "PATCH",
  "TRACE",
  "request",
] as const;

type CallResult = { error?: unknown; response: Response };
type CallInit = {
  params?: { path?: Record<string, unknown> };
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal | null;
  middleware?: Middleware[];
};

const CHANNEL_OPEN_ROUTE = "/v1/channels/{id}/open";

/**
 * Puts the visit on a call's `headers` and tells `onCall` of it; what either
 * throws never reaches the call.
 */
function startCall(
  { clientVisit, onCall }: FrappClientConfig,
  headers: Headers,
  call: ApiCall,
): (end: ApiCallEnd) => void {
  try {
    const visit = clientVisit?.();
    if (visit) headers.set(CLIENT_VISIT_HEADER, visit);
    const ended = onCall?.(call);
    return (end) => {
      try {
        ended?.(end);
      } catch {
        // Recording a call never breaks it.
      }
    };
  } catch {
    return () => undefined;
  }
}

/** How a call that was answered ended. */
const answeredWith = (status: number, code: string | null): ApiCallEnd => ({
  outcome: status < 400 ? "ok" : status < 500 ? "refused" : "failed",
  status,
  code,
});

/**
 * How a call that got no answer ended. One its caller stopped failed for
 * nobody, whatever it threw: a signal's own reason needn't be an `AbortError`.
 */
function endingOf(
  error: unknown,
  signal: AbortSignal | null | undefined,
): ApiCallEnd {
  const name = error instanceof Error ? error.name : null;
  if (isRequestTimeout(error)) {
    return { outcome: "timed_out", status: null, code: "timeout" };
  }
  if (signal?.aborted || name === "AbortError") {
    return { outcome: "abandoned", status: null, code: null };
  }
  const cutOff = error instanceof SyntaxError;
  return {
    outcome: "failed",
    status: null,
    code: cutOff ? "response-cut-off" : name,
  };
}

// The request headers this client sets, defined once in `@repo/validation`,
// which the API reads them from too. Re-exported for the SDK's consumers.
export { CLIENT_APP_HEADER, CLIENT_VERSION_HEADER, TIME_ZONE_HEADER };

/** Whether this browser page is hidden right now, or null off the browser. */
function pageHidden(): boolean | null {
  const page = (globalThis as { document?: { visibilityState?: unknown } })
    .document;
  if (typeof page?.visibilityState !== "string") return null;
  return page.visibilityState === "hidden";
}

/** This runtime's IANA zone, or null where `Intl` cannot say. */
const runtimeTimeZone = (): string | null => {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === "string" && zone.length > 0 ? zone : null;
  } catch {
    return null;
  }
};

/**
 * `headers` with an `x-request-id`, the caller's own where it gave one, and
 * that id.
 */
const withRequestId = (
  given: HeadersInit | undefined,
): { headers: Headers; requestId: string } => {
  const headers = new Headers(given);
  const requestId = headers.get(REQUEST_ID_HEADER) ?? mintRequestId();
  headers.set(REQUEST_ID_HEADER, requestId);
  return { headers, requestId };
};

/**
 * Return a `RequestInit` whose headers include `x-request-id`, for raw `fetch`
 * health probes that cannot go through the OpenAPI client (`/health` is not
 * under `/v1`).
 * Does not copy `sentry-trace` / `baggage`; those stay Sentry's.
 */
export const withRequestIdInit = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: withRequestId(init.headers).headers,
});

/**
 * Normalize an API base URL to the bare origin the generated client expects.
 *
 * `openapi.json` declares no `servers` entry and carries the version in the
 * path (`/v1/...`; only `/health` does not), and `openapi-fetch` concatenates
 * `baseUrl + path` verbatim. So `baseUrl` must NOT end in `/v1` — one that
 * does produces `/v1/v1/...` and 404s every request.
 *
 * The documented convention is therefore the bare origin (see
 * `docs/internal/environment/ENV_REFERENCE.md`). This function exists because
 * the value does not come from the repo: it arrives as deploy-time config in
 * Vercel and EAS, which the repo can neither read nor validate at build time.
 * Normalizing here makes a stale `/v1` left in one of those settings a no-op
 * instead of a total outage.
 *
 * Stripping is also correct for an API genuinely mounted under a prefix:
 * `https://host/api/v1` becomes `https://host/api`, and the generated `/v1`
 * path segment puts it back.
 */
export const normalizeApiBaseUrl = (baseUrl: string): string => {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/v1") ? trimmed.slice(0, -"/v1".length) : trimmed;
};

export const createFrappClient = (config: FrappClientConfig) => {
  // Each request's limit, recorded by the last middleware from its schema
  // path (which `fetch` never sees) for the request object `fetch` gets.
  const timeouts = new WeakMap<Request, number>();
  const timeoutOf = (request: Request): number =>
    config.requestTimeoutMs ??
    timeouts.get(request) ??
    requestTimeoutMs(request.method, "");

  const client = createClient<paths>({
    baseUrl: normalizeApiBaseUrl(config.baseUrl),
    fetch: fetchWithTimeout(timeoutOf),
  });

  // A failed call always reports what it failed with, status included
  // (#3394). openapi-fetch hands back a falsy `error` for a non-2xx with an
  // empty body (an edge's 502), and most hooks end in `if (error) throw
  // error; return data`, which then reads the failure as a success: the
  // mutation's success toast fires for a write that never happened. Settled
  // here, every hook throws it with its status, whatever its body.
  const methods = client as unknown as Record<
    (typeof REQUEST_METHODS)[number],
    (...args: unknown[]) => Promise<CallResult>
  >;
  for (const name of REQUEST_METHODS) {
    const call = methods[name];
    const held = async (route: string, wait: Promise<void>) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new RequestTimeoutError()),
          config.requestTimeoutMs ?? requestTimeoutMs(name, route),
        );
      });
      try {
        await Promise.race([wait, timedOut]);
      } finally {
        clearTimeout(timer);
      }
    };
    methods[name] = async (...args) => {
      const [method, route, given] = (
        name === "request" ? args : [name, ...args]
      ) as [string, string, CallInit | undefined];
      const read = READ_METHODS.has(method.toUpperCase());
      const made = performance.now();
      const { headers, requestId } = withRequestId(given?.headers);
      let ended: ((end: ApiCallEnd) => void) | undefined;
      const started = (sent: Headers) => {
        ended ??= startCall(config, sent, {
          method: method.toUpperCase(),
          read,
          route,
          requestId,
          chapterId:
            headers.get("x-chapter-id") ?? config.getChapterId?.() ?? null,
          waitedMs: performance.now() - made,
          path: given?.params?.path,
          body: given?.body,
          batch: false,
        });
      };
      const init = {
        ...given,
        headers,
        // Runs after every other one, so only for a read no batch answered.
        // One cancelled while it waited for its batch comes by too: no call.
        middleware: [
          ...(given?.middleware ?? []),
          {
            onRequest({ request }) {
              if (!given?.signal?.aborted) started(request.headers);
            },
          } satisfies Middleware,
        ],
      };
      // An open asked for by name goes out at once, through the batch.
      if (!read || route === CHANNEL_OPEN_ROUTE) started(headers);
      let result: CallResult;
      try {
        const hold = config.holdFor?.(route, given?.params?.path);
        if (hold?.send) await held(route, hold.send);
        const passed = async () => {
          const after = hold?.answer();
          if (after) await held(route, after);
        };
        try {
          result = await call(
            ...(name === "request" ? [method] : []),
            route,
            init,
          );
        } catch (error) {
          // Once the check has refused, the caller hears that and not this
          // failure, which it would answer by trying another way.
          await passed();
          throw error;
        }
        await passed();
      } catch (error) {
        const ending = endingOf(error, given?.signal);
        // A read that failed before it could go (no sign-in to send) failed too;
        // one cancelled before it could go was never a call.
        if (ending.outcome !== "abandoned") started(headers);
        ended?.(ending);
        // openapi-fetch parses only a 2xx body without a guard (an error
        // body's parse is caught), so this is an answer that arrived cut off.
        if (error instanceof SyntaxError) throw new ResponseCutOffError(error);
        throw error;
      }
      const { response } = result;
      if (response.ok) {
        ended?.({ outcome: "ok", status: response.status, code: null });
        return result;
      }
      const failure = failureOf(result);
      ended?.(answeredWith(response.status, codeOf(failure)));
      return { ...result, error: failure };
    };
  }

  const authMiddleware: Middleware = {
    async onRequest({ request }) {
      if (config.getAuthToken) {
        const token = await config.getAuthToken();
        if (token) {
          request.headers.set("Authorization", `Bearer ${token}`);
        }
      }

      // A call that names its chapter keeps it: one read can ask another of
      // the caller's chapters (the API serves the header's chapter to a
      // member of it), as the phone's check-in does for a code from another of the
      // member's chapters (#4767). Every other call gets the active one.
      if (config.getChapterId && !request.headers.has("x-chapter-id")) {
        const chapterId = config.getChapterId();
        if (chapterId) {
          request.headers.set("x-chapter-id", chapterId);
        }
      }

      if (config.clientVersion) {
        request.headers.set(CLIENT_VERSION_HEADER, config.clientVersion);
      }

      if (config.clientApp) {
        request.headers.set(CLIENT_APP_HEADER, config.clientApp);
      }

      if (config.clientBuild) {
        request.headers.set(CLIENT_BUILD_HEADER, config.clientBuild);
      }

      if (config.clientDevice) {
        request.headers.set(CLIENT_DEVICE_HEADER, config.clientDevice);
      }

      if (config.clientUpdate) {
        request.headers.set(CLIENT_UPDATE_HEADER, config.clientUpdate);
      }

      // A browser tab says whether it is hidden as it calls, for the speed
      // recorder's "who is calling" (#7512). Sent on every call, `0` or `1`,
      // so the browser's cached CORS preflight always covers it (one only
      // sometimes sent would need a fresh preflight). Nothing off the
      // browser has a `document`, so the phone never sends it.
      const hidden = pageHidden();
      if (hidden !== null) {
        request.headers.set(CLIENT_HIDDEN_HEADER, hidden ? "1" : "0");
      }

      const timeZone = (config.getTimeZone ?? runtimeTimeZone)();
      if (timeZone) {
        request.headers.set(TIME_ZONE_HEADER, timeZone);
      }

      return request;
    },
    onResponse({ request, response, schemaPath }) {
      if (
        response.status === 401 &&
        config.onUnauthorized &&
        request.headers.has("Authorization") &&
        // The app's own records never end a session: a read does, if it is over.
        schemaPath !== "/v1/rows"
      ) {
        config.onUnauthorized();
      }
      return undefined;
    },
  };

  /** Sends a batch's one trip, which is the call the API hears. */
  const trip =
    (route: keyof paths & string, timeoutMs: number) =>
    async (request: Request): Promise<Response> => {
      const ended = startCall(config, request.headers, {
        method: "GET",
        read: true,
        route,
        requestId: request.headers.get(REQUEST_ID_HEADER) ?? "",
        chapterId: request.headers.get("x-chapter-id"),
        waitedMs: 0,
        batch: true,
      });
      try {
        const response = await fetchWithTimeout(() => timeoutMs)(request);
        ended(answeredWith(response.status, null));
        return response;
      } catch (error) {
        ended(endingOf(error, request.signal));
        throw error;
      }
    };

  client.use(authMiddleware);
  // After the auth middleware: a batch is keyed on the headers it sets.
  if (config.batchFirstScreenReads) {
    client.use(
      createFirstScreenBatchMiddleware({
        send: trip("/v1/bootstrap", FIRST_SCREEN_BATCH_TIMEOUT_MS),
      }),
    );
    // A channel screen's reads, from one `GET /v1/channels/{id}/open`
    // (#7465). After the first-screen batch, which never takes these.
    const sendOpen = trip(CHANNEL_OPEN_ROUTE, CHANNEL_OPEN_TIMEOUT_MS);
    client.use(
      createChannelOpenMiddleware({
        // One asked for by name is told already, as the call it is.
        send: (request, byName) =>
          byName
            ? fetchWithTimeout(() => CHANNEL_OPEN_TIMEOUT_MS)(request)
            : sendOpen(request),
      }),
    );
  }
  // Last, so the request it records is the one `fetch` is handed.
  client.use({
    onRequest({ request, schemaPath }) {
      timeouts.set(request, requestTimeoutMs(request.method, schemaPath));
      return undefined;
    },
  });

  return client;
};
