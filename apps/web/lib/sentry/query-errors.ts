import * as Sentry from "@sentry/nextjs";
import {
  isCancelledError,
  MutationCache,
  onlineManager,
  QueryCache,
} from "@tanstack/react-query";
import { createQueryErrorReporter } from "@repo/observability";

/**
 * Web's binding of the shared query-error reporter (#3377): the rules are in
 * `@repo/observability`'s `query-errors.ts`, and
 * `spec/behavior/observability.md` § Error Tracking owns them.
 *
 * Online means both readings agree. TanStack's `onlineManager` starts online
 * and moves only on the window's `online`/`offline` events, so a page that
 * mounted offline reads online to it; `navigator.onLine` covers that case.
 * `NetworkProvider`'s `/health` view can't be read here: `QueryProvider` sits
 * outside it. On the server there is no `navigator`, and a server render has
 * a network.
 */
export function isWebOnline(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }
  return onlineManager.isOnline();
}

/**
 * A `QueryCache` and `MutationCache` that report final failures to Sentry.
 * Each call builds its own reporter, so each `QueryClient` rate-limits on its
 * own.
 */
export function createReportingCaches(): {
  queryCache: QueryCache;
  mutationCache: MutationCache;
} {
  const reporter = createQueryErrorReporter({
    capture: ({ error, level, fingerprint, tags }) => {
      Sentry.captureException(error, { level, fingerprint, tags });
    },
    isOnline: isWebOnline,
    isCancelled: isCancelledError,
  });
  return {
    queryCache: new QueryCache({ onError: reporter.onQueryError }),
    mutationCache: new MutationCache({ onError: reporter.onMutationError }),
  };
}

/**
 * A 429 a caller waited out and then gave up on (#5939). Its mutation marks
 * its 429s as retried (`RETRIES_RATE_LIMIT_META`), so the cache's reporter
 * leaves every one out; the caller reports the last one here instead, under
 * the same `react-query` fingerprint as any 429 of that root plus `gave-up`.
 * Identifiers only, as the reporter's own events.
 */
export function reportRateLimitGaveUp(root: string): void {
  const error = new Error(`mutation "${root}" answered 429 after every wait`);
  error.name = "ApiError";
  Sentry.captureException(error, {
    level: "warning",
    fingerprint: ["react-query", "mutation", root, "429", "gave-up"],
    tags: {
      query_kind: "mutation",
      query_key_root: root,
      query_failure: "http",
      "http.status_code": "429",
      status_class: "4xx",
    },
  });
}
