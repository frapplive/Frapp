import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Request-scoped facts that Nest `Logger` records can read without holding
 * the Express request.
 *
 * `spec/behavior/observability.md` § Request Tracing requires the id in
 * **all** log entries. Service loggers (`new Logger(FooService.name)`) never
 * see `req`. Binding the store in `requestIdMiddleware` — still Express
 * middleware, so denials have an id — is what makes that true. The store is
 * request-id only: who a request is about is on its row and its
 * `security_event`, as codes, and on no line that never asked.
 *
 * `x-request-id` is not a Sentry/OTEL trace id. This store must
 * never be filled from `sentry-trace` / `baggage`.
 */
export interface RequestLogStore {
  requestId: string;
}

const storage = new AsyncLocalStorage<RequestLogStore>();

export function runWithRequestLogStore<T>(
  store: RequestLogStore,
  fn: () => T,
): T {
  return storage.run(store, fn);
}

export function getRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}
