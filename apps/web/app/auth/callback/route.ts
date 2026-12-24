import { NextResponse } from "next/server";
import {
  AUTH_CALLBACK_INTENT_PARAM,
  LINK_ERROR_PARAM,
  resolveRedirectPath,
} from "@/lib/auth/redirect";
import { memberUrl } from "@/lib/release-ring.js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { reportServerAuthFailure } from "@/lib/sentry/auth-failures";

/**
 * Report a provider return that didn't become a session (#3832), with
 * GoTrue's own error where there is one, so an Auth 5xx arrives at `error`
 * rather than as the fixed `authError` the member is shown. Reported here, not
 * from `/sign-in`, which only sees that fixed code and would count a reload or
 * a hand-typed `?authError=` as another failure.
 */
function reportCallbackFailure(failure: { error?: unknown; code?: string }): void {
  reportServerAuthFailure({ flow: "auth_callback", screen: "/auth/callback", ...failure });
}

/**
 * Send a member who just signed in on to `next`, in this browser.
 *
 * A page that moves on by itself, not a redirect: when the address bar still
 * shows Google's or Apple's site, Safari hands a redirect to one of the
 * app's own addresses (`APP_LINK_PATHS`, `/chat` among them) to the phone app,
 * and the tab the member signed in from is left on the provider's page. WebKit
 * compares the address with the page it is on (`shouldOpenAppLinks` in
 * `WebPageProxy.cpp`), so once a page of this origin has loaded, the next one
 * opens here. Every browser gets the same page: an iPad and a Mac can have the
 * app too, and neither says so.
 *
 * A refresh with no delay takes this page's place in the history, so Back
 * never replays the spent code, and `no-referrer` keeps that code out of what
 * the next page can read. `next` came through `resolveRedirectPath`, and
 * its URL form has no quote or angle bracket left in it; `&` is escaped for
 * HTML all the same.
 */
function landInThisBrowser(next: URL): NextResponse {
  const href = next.href
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Frapp</title><meta name="color-scheme" content="dark"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=${href}"></head><body></body></html>`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * Where every Google and Apple return lands: `?code=…&next=<path>`, from
 * `@supabase/ssr`'s PKCE flow after GoTrue's own hop. Email sign-in never
 * lands here: every Auth email carries a 6-digit code and no link (#6134,
 * #6136), typed where it was asked for.
 *
 * This route is deliberately outside `proxy.ts`'s matcher — the proxy would
 * otherwise see no session and bounce the request to
 * `/sign-in?redirectTo=<path?code=…>`, hiding the secret inside a query
 * parameter where nothing exchanges it.
 *
 * Failure — a provider error (`?error=access_denied`), a stale OAuth state, a
 * code whose verifier cookie is gone, a replay — lands on `/sign-in` with
 * `next` preserved as `redirectTo` and `authError` set so the page can say
 * what happened. Nothing is signed in on failure.
 *
 * A Google or Apple link from Settings → Account (`intent=link`, #2223) is
 * the same `?code=` exchange, for a member who is already signed in, so its
 * failure goes back to `next` with `linkError` set (GoTrue's code, or this
 * route's own) instead of to `/sign-in`: the settings page says what happened.
 *
 * `next` is re-validated with the same open-redirect guard the proxy applies
 * (a same-origin path or `/chat`), so tampering with the return cannot send a
 * freshly signed-in session to another host.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = memberUrl(request.url);
  const next = resolveRedirectPath(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const linkError = url.searchParams.get("error_code") ?? url.searchParams.get("error");

  if (code && !linkError) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return landInThisBrowser(new URL(next, url.origin));
    reportCallbackFailure({ error });
  }

  // A failed exchange was reported above; what is left arrived failed.
  if (!code || linkError) reportCallbackFailure({ code: linkError ?? "missing_code" });
  if (url.searchParams.get(AUTH_CALLBACK_INTENT_PARAM) === "link") {
    const back = new URL(next, url.origin);
    back.searchParams.set(
      LINK_ERROR_PARAM,
      linkError ?? (code ? "exchange_failed" : "missing_code"),
    );
    return NextResponse.redirect(back);
  }
  const signIn = new URL("/sign-in", url.origin);
  signIn.searchParams.set("redirectTo", next);
  signIn.searchParams.set("authError", linkError ?? (code ? "exchange_failed" : "missing_code"));
  return NextResponse.redirect(signIn);
}
