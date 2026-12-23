// Shared offline test doubles for the watchdog suites (ci-wake, pr-base-sync).
// One fetch-mock implementation so the mocked ghRequest HTTP contract
// (`ok`/`status`/`text()`) cannot drift between suites.

/**
 * Minimal fetch mock: routes matched by method + path substring in order,
 * calls recorded (method, url, body, and the bearer token that sent it). `body` may be a function of the recorded
 * calls array, for responses that change across attempts (polling sequences).
 */
export function makeFetchMock(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const auth = init.headers?.Authorization ?? "";
    calls.push({
      method,
      url,
      body: init.body ?? null,
      token: auth.startsWith("Bearer ") ? auth.slice(7) : null,
    });
    const route = routes.find(
      (r) => r.method === method && url.includes(r.path),
    );
    const status = route?.status ?? 200;
    const body =
      typeof route?.body === "function" ? route.body(calls) : (route?.body ?? {});
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(body),
    };
  };
  return { fetchImpl, calls };
}

/**
 * Replaces the global `fetch` for one test: the first call answers 503, every
 * later one answers `body`. Use it to prove that code passing no `fetchImpl` of
 * its own retries. The backoff between attempts passes at once. Returns the
 * URLs that were fetched.
 */
export function failsOnceThenAnswers(t, body) {
  const calls = [];
  t.mock.method(globalThis, "setTimeout", (done) => queueMicrotask(done));
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(String(url));
    return calls.length === 1 ? new Response("down", { status: 503 }) : Response.json(body);
  });
  return calls;
}

export const quiet = { log: () => {} };
