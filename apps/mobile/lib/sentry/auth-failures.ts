import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import {
  createAuthFailureReporter,
  createRefreshRefusalLogger,
  type AuthFailureInput,
} from "@repo/observability";

/**
 * Mobile's binding of the shared signed-out auth failure reporter (#3832).
 * The rules are in `@repo/observability`'s `auth-failures.ts`, and
 * `spec/behavior/observability.md` § Signed-out auth failures owns them.
 *
 * Online is TanStack's `onlineManager`, as for `query-errors.ts`: a sign-in
 * that dies while the connection monitor reads offline is the member's
 * network, not a fault, and is not reported.
 */
const report = createAuthFailureReporter({
  capture: ({ error, level, fingerprint, tags }) => {
    Sentry.captureException(error, { level, fingerprint, tags });
  },
  isOnline: () => onlineManager.isOnline(),
});

/** Report a signed-out auth failure. Never throws. */
export function reportAuthFailure(input: AuthFailureInput): void {
  report(input);
}

/**
 * The auth client's `debug` logger: reports a background token refresh Auth
 * refused, which signed the phone out (#4438), and drops every other debug
 * line. Set once in `lib/supabase.ts`. It names no screen: most refreshes run
 * on a timer or on return to the foreground, not from one.
 */
export const logAuthClientDebug = createRefreshRefusalLogger({ report });
