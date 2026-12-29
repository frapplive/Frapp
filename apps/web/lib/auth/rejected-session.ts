"use client";

import { isSessionOver } from "@repo/hooks/auth-error-copy";
import {
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  type User,
} from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isOpenPage } from "@/lib/auth/open-pages";
import { signInPath } from "@/lib/auth/redirect";
import { readSession } from "@/lib/auth/request-token";
import { signOutCurrentSession, signingOutHere } from "@/lib/auth/session";
import { goOnTo } from "@/lib/go-on";
import { reportAuthFailure } from "@/lib/sentry/auth-failures";

/**
 * The `/sign-in` query value that says why the member landed there. The
 * sign-in screen shows one notice for it (`sign-in-screen.tsx`).
 */
export const SESSION_ENDED_PARAM = "signedOut";
export const SESSION_ENDED_VALUE = "session_ended";

/**
 * Auth's verdict on a session this browser held when it asked. A session
 * revoked elsewhere (sign out everywhere, a password change) comes back from
 * GoTrue as `session_not_found`, which auth-js turns into
 * `AuthSessionMissingError`, not an `AuthApiError`, and auth-js has already
 * dropped the stored session by the time `getUser()` returns (#4440). Read
 * alone, that error means "never signed in", so it counts as over only when
 * a local session existed before the call. Its report names the code, which
 * the error itself doesn't carry.
 */
function sessionVerdict(
  result: { data: { user: unknown }; error: unknown },
  hadLocalSession: boolean,
): { over: boolean; code?: string } {
  if (hadLocalSession && isAuthSessionMissingError(result.error)) {
    return { over: true, code: REVOKED_SESSION_CODE };
  }
  return { over: isSessionOver(result) };
}

/** GoTrue's code for a revoked session, which `AuthSessionMissingError` drops. */
const REVOKED_SESSION_CODE = "session_not_found";

let checking = false;
/** Set once this tab is on its way to `/sign-in` with the notice. */
let leaving = false;

/**
 * Whether the page in this tab may stay open signed out: sign-in, the pages
 * that open that way, and the two that ask for the sign-in themselves:
 * joining, which draws an invite before any account, and connecting an app,
 * whose request has to come through it (#9416).
 */
function mayStaySignedOut(): boolean {
  const path = window.location.pathname;
  return (
    path === "/sign-in" ||
    path === "/join" ||
    path === "/connect" ||
    isOpenPage(path)
  );
}

/**
 * The session ended outside this tab's own sign-out paths: another tab of the
 * same browser signed out (they share the session cookie, and Supabase tells
 * every tab), so this one is left on a dashboard whose reads carry no token.
 * Go to `/sign-in`, unless this tab is already leaving with the notice, whose
 * URL must not be overwritten, or is on a page that is fine signed out. A tab
 * signing itself out hears the same event before Auth has the request that ends
 * the session, so leaving here would cut that request off; whatever signed out
 * goes on by itself once Auth has answered.
 */
export function leaveWhenSignedOutElsewhere(): void {
  if (leaving || signingOutHere() || mayStaySignedOut()) return;
  window.location.assign("/sign-in");
}

/**
 * A page that opened with no session in the browser. The proxy signs a visit
 * in first, but a page the browser draws from its own cache (a tab it
 * reopens) never asks it, and a session can end between the two. Its reads
 * would carry no token, so it goes to sign-in with its address kept, as the
 * proxy sends it. A refresh that couldn't reach Auth says nothing about the
 * session, so that page stays and shows its own error.
 */
export async function signInFirst(): Promise<void> {
  if (mayStaySignedOut()) return;
  try {
    const { data, error } = await readSession(createSupabaseBrowserClient());
    if (data.session || isAuthRetryableFetchError(error)) return;
  } catch {
    // The read ran out of time: no verdict either.
    return;
  }
  if (leaving || mayStaySignedOut()) return;
  const { pathname, search } = window.location;
  goOnTo(signInPath(`${pathname}${search}`));
}

/**
 * Sign out and land on `/sign-in` once the API has refused this session and
 * Auth agrees it is over. Wired to the SDK's `onUnauthorized`, so every
 * dashboard screen shares this one outcome instead of its own error state.
 *
 * A screen fires several reads at once, so concurrent 401s collapse into one
 * check. The sign-out is local: the server-side revoke needs the very session
 * Auth just refused, and the local session is what keeps the tab signed in.
 * Leaving by full navigation drops every in-memory cache with the page. The
 * persisted chat cache gets the same best-effort wipe as the account menu's
 * sign-out (`frapp-client-provider.tsx`'s identity effect), which may not land
 * before the navigation; keying by account is what keeps it from leaking.
 *
 * A 401 that lands after the local session is already gone (a slow read from
 * the burst) has nothing left to sign out, so it returns before asking Auth,
 * whose "no session" answer would otherwise read as another ended session:
 * past that check, `sessionVerdict` reads "no session" as a revoke (#4440).
 */
export async function handleRejectedSession(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    const supabase = createSupabaseBrowserClient();
    const { data: local } = await supabase.auth.getSession();
    if (!local.session) return;
    const verdict = await supabase.auth.getUser();
    // This tab's own sign-out drops the session too; that isn't a revoke.
    const { over, code } = sessionVerdict(verdict, !signingOutHere());
    if (!over) return;
    // Auth's reason (`user_not_found` for an account deleted elsewhere,
    // `session_not_found` for a revoked one) is the count; a code nobody
    // expects here (`bad_jwt`) is a fault (#3832).
    reportAuthFailure({
      flow: "session_check",
      screen: window.location.pathname,
      error: verdict.error,
      code,
    });
    // Before the sign-out: its `SIGNED_OUT` reaches the identity effect in
    // `frapp-client-provider.tsx`, which must not send this tab to a bare
    // `/sign-in` over the URL that carries the notice.
    leaving = true;
    await signOutCurrentSession();
    const url = new URL("/sign-in", window.location.origin);
    url.searchParams.set(SESSION_ENDED_PARAM, SESSION_ENDED_VALUE);
    window.location.assign(url.toString());
  } catch {
    // Never throw out of a response hook. A failed check leaves the screen's
    // own error state in place, which is what happened before this existed.
    leaving = false;
  } finally {
    // Once leaving, stay latched: the reads still in flight must not start a
    // second sign-out while the page navigates away.
    if (!leaving) checking = false;
  }
}

/**
 * The signed-in user, for a page that sends a signed-out visitor to sign in
 * itself (`/join`, `/check-in`), and for `/sign-in`, which sends a signed-in
 * one on. Each names itself as `screen` for the failure report. Null when there is no live session, and once Auth judges
 * the browser's session over (`sessionVerdict`) the local one is cleared first.
 *
 * Clearing it is the point (#3776). `proxy.ts` decides with `getSession()`,
 * which trusts the cookie, while this asks Auth. With a cookie Auth no longer
 * accepts (an account deleted elsewhere), the page sent the visitor to
 * `/sign-in`, the proxy saw the cookie and sent them straight back to
 * `/join`, and the page sat on its skeleton in that loop for good. A session
 * revoked by a sign-out on another device never looped: auth-js drops the
 * stored session itself on that answer, so this only reports it (#4440).
 *
 * Throws when Auth could not be asked (an outage is not a verdict, as in
 * `isSessionOver`), so the page shows its retryable error instead of signing
 * the visitor out or bouncing them into the same loop.
 */
export async function getLiveSessionUser(
  screen: "/join" | "/check-in" | "/sign-in" = "/join",
): Promise<User | null> {
  const supabase = createSupabaseBrowserClient();
  // Read before asking Auth, never alongside it: a revoked session comes back
  // as "no session" (`sessionVerdict`) and auth-js has dropped the stored one
  // by then, so only this read tells it from a visitor who never had one.
  const { data: local } = await supabase.auth.getSession();
  const result = await supabase.auth.getUser();
  if (result.data.user) return result.data.user;
  const { over, code } = sessionVerdict(
    result,
    Boolean(local.session) && !signingOutHere(),
  );
  // No session in this browser at all: nothing to clear, nothing to report.
  if (!over && isAuthSessionMissingError(result.error)) return null;
  reportAuthFailure({
    flow: "session_check",
    screen,
    error: result.error,
    code,
  });
  if (!over) throw result.error;
  await signOutCurrentSession();
  return null;
}
