import { Agent } from 'undici';
import { countedTrip, tripKindOf } from '../observability/request-trips';

/**
 * How long an idle connection to Supabase stays open for the next call.
 *
 * Node's built-in `fetch` closes a connection 4 seconds after its last
 * response (undici's default `keepAliveTimeout`), and Supabase's edge sends no
 * `Keep-Alive: timeout=` header to raise that. The API talks to the database
 * only through Supabase's HTTP API, and a member's requests come in bursts
 * with longer gaps between them, so nearly every burst found no open
 * connection and opened a new TLS connection for each parallel call. One web
 * page load makes 60 or more of those calls at once, on one vCPU.
 *
 * Measured on staging, 2026-11-24 (Sentry trace
 * `0f3a3715108b488190fff5530b69a2cc`, `GET /v1/activity`): the first 14
 * parallel reads each took 420 to 575 ms from the API's side, while Supabase's
 * edge log has every read of that half second answered in 157 ms or less. The
 * reads that followed on the now-open connections took 25 to 90 ms.
 *
 * Two minutes spans the gaps inside one member's session (a tap, a read, the
 * next tap), so the connections a burst opened are still there for the next
 * burst. It does not keep a pool warm across a quiet spell: a connection
 * closes two minutes after its own last use, and the scheduled jobs' calls
 * each minute reuse only as many connections as they run in parallel. The
 * first burst after more than two quiet minutes still opens its connections.
 */
export const SUPABASE_KEEP_ALIVE_MS = 120_000;

/** The options of {@link createSupabaseDispatcher}'s pool. */
export function supabaseDispatcherOptions(
  keepAliveMs: number = SUPABASE_KEEP_ALIVE_MS,
): Agent.Options {
  return { keepAliveTimeout: keepAliveMs };
}

/**
 * The connection pool the Supabase client's HTTP calls go through (PostgREST,
 * Auth and Storage share the project's one origin). Realtime's socket and the
 * throttler's rare JWKS fetch are not on it.
 */
export function createSupabaseDispatcher(keepAliveMs?: number): Agent {
  return new Agent(supabaseDispatcherOptions(keepAliveMs));
}

/**
 * How long one PostgREST or Auth call may take before the client gives up on
 * it (#3771).
 *
 * Without a bound, a call whose answer never comes waits for undici's own
 * 300-second header timeout, past Cloud Run's request deadline. A stall is
 * also shared: a guard lookup joined by the other requests of a resume burst
 * (`InFlightLookups`, #3753) holds every one of them. With the bound, the call
 * fails, each guard answers the 503 a failed lookup already gets
 * (`lookupUnavailable`), and the next request starts a fresh lookup.
 *
 * Set far above request latency: on staging a PostgREST read takes about 30
 * to 50 ms at the median, and the slowest route's whole request (`GET
 * /v1/bootstrap`, several reads) 1.7 s at p95 (#7112, 2026-12-06). The
 * heavier RPCs (`rollover_semester`, `anonymize_user`, `purge_expired_pnms`,
 * the corpus writes) were not measured: each is scoped to one chapter or
 * batched, so 30 s is assumed to cover them, not shown to. Postgres cuts a
 * PostgREST statement off first: PostgREST logs in as `authenticator`, whose
 * role setting `statement_timeout = 8s` still holds after it switches to
 * `service_role`. Such a statement is cancelled and rolled back with
 * 57014, which the caller sees as a failed call (#7719: a channel delete hit
 * it on staging; a local service-role RPC sleeping 10 s was cancelled at
 * 8.0 s, 2026-12-11). So this bound only fires on a stall outside Postgres.
 *
 * The bound is per call. A caller that answers a failed call with a second
 * read (`ChapterGuard`'s `lookupAppUser` after `get_request_context` fails)
 * can wait one bound for each.
 */
export const SUPABASE_CALL_TIMEOUT_MS = 30_000;

/**
 * Which calls {@link SUPABASE_CALL_TIMEOUT_MS} bounds: PostgREST (RPCs
 * included) and Auth. Storage is left out: an upload or a download takes as
 * long as its bytes do, a Drive copy or a report export can be large, and a
 * stalled transfer still ends at undici's 300-second timeouts.
 */
function boundedPath(pathname: string): boolean {
  return pathname.startsWith('/rest/v1/') || pathname.startsWith('/auth/v1/');
}

type PooledInit = RequestInit & { dispatcher: Agent };

function requestUrl(input: Parameters<typeof fetch>[0]): URL | null {
  try {
    if (input instanceof URL) return input;
    if (typeof input === 'string') return new URL(input);
    return new URL(input.url);
  } catch {
    return null;
  }
}

/**
 * Node's own `fetch`, sent through {@link createSupabaseDispatcher}'s pool,
 * with a PostgREST or Auth call bounded by `timeoutMs`
 * ({@link SUPABASE_CALL_TIMEOUT_MS}).
 *
 * The global `fetch` and not the `undici` package's: the package's `fetch`
 * does not recognise the global `FormData` that `storage-js` wraps a `Blob`
 * upload in, and sends it as the text `[object FormData]`. The global one
 * takes the package's `Agent` as its `dispatcher` (checked on Node 22 and 24),
 * and Sentry traces each call as an `http.client` span as before.
 *
 * A caller's own signal (`.abortSignal()` on a query) still applies: the call
 * ends at whichever comes first. The bound runs until the response's headers
 * arrive, then its timer is cleared, so a finished call holds nothing for the
 * rest of the bound. A body that stalls after its headers ends at undici's own
 * `bodyTimeout` (300 s); PostgREST and Auth send small JSON bodies whole.
 *
 * A timed-out call is aborted with an `AbortError`, not the `TimeoutError`
 * `AbortSignal.timeout()` gives. postgrest-js retries a failed `GET` up to
 * three more times (1, 2 and 4 s apart) unless the error is an `AbortError`
 * or the caller's own signal fired, so a `TimeoutError` raised here would
 * stretch one stall to about two minutes. An `AbortError` comes back at once
 * as the query's `error`, and auth-js returns it as an
 * `AuthRetryableFetchError`. The guards answer both with a 503
 * (`lookupUnavailable`, `isAuthOutage`), never a 401 or 403.
 */
export function createSupabaseFetch(
  dispatcher: Agent,
  timeoutMs: number = SUPABASE_CALL_TIMEOUT_MS,
): typeof fetch {
  return (input, init) => {
    const url = requestUrl(input);
    // Each call is one trip of its kind for the request's count (#7606):
    // PostgREST, Auth and Storage apart, so a read's database trips can be
    // told from the Auth and Storage calls Sentry counts beside them.
    return countedTrip(
      tripKindOf(url?.pathname ?? ''),
      () => boundedFetch(url, input, init),
      url?.pathname,
    );
  };

  function boundedFetch(
    url: URL | null,
    input: Parameters<typeof fetch>[0],
    init: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const callerSignal =
      init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (url !== null && boundedPath(url.pathname)) {
      const timeout = new AbortController();
      const timer = setTimeout(() => {
        timeout.abort(
          new DOMException(
            `Supabase call to ${url.pathname} gave up after ${timeoutMs} ms`,
            'AbortError',
          ),
        );
      }, timeoutMs);
      timer.unref();
      const signal = callerSignal
        ? AbortSignal.any([callerSignal, timeout.signal])
        : timeout.signal;
      return fetch(input, {
        ...init,
        signal,
        dispatcher,
      } as PooledInit).finally(() => clearTimeout(timer));
    }
    return fetch(input, { ...init, dispatcher } as PooledInit);
  }
}
