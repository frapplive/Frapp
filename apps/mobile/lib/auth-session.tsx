"use client";

import {
  isAuthRetryableFetchError,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import { signInWithNativeApple } from "./apple-auth";
import { signInWithNativeGoogle } from "./google-auth";
import { onlineManager } from "@tanstack/react-query";
import { MemberFacingError } from "@repo/hooks/error-copy";
import { describeEmailCodeError } from "@repo/hooks/auth-error-copy";
import {
  describeAuthReturnError,
  describeOAuthKickoffError,
  FINISH_FAILED_COPY,
  START_FAILED_COPY,
  type OAuthProvider,
} from "./auth-providers";
import { clearAuthToken, writeAuthToken } from "./auth-token";
import { accessTokenPayload } from "./fresh-auth-token";
import { resetObservabilityOnLogout } from "./observability/reset";
import { reportAuthFailure } from "./sentry/auth-failures";
import {
  clearProductQueryCache,
  noteRefreshedSignInToken,
} from "./query-client";
import {
  getSupabaseClient,
  isSupabaseConfigured,
  readPersistedSession,
} from "./supabase";

WebBrowser.maybeCompleteAuthSession();

/**
 * The claim `custom_access_token_hook` stamps into every issued access token.
 * Mirrors `ACTIVE_CHAPTER_CLAIM` in
 * `apps/api/src/interface/types/request-context.types.ts` — kept as a literal
 * because the mobile app must not import from the API workspace.
 */
const ACTIVE_CHAPTER_CLAIM = "active_chapter_id";

/**
 * How long a launch waits on `getSession()` before the stored session stands
 * in for its answer (#5935). Online, a refresh lands well inside it.
 */
export const STORED_SESSION_GRACE_MS = 800;

/** The token's own chapter claim, read without verifying it. */
function chapterClaimOf(token: string): unknown {
  return accessTokenPayload(token)?.[ACTIVE_CHAPTER_CLAIM];
}

/**
 * The chapter the token names, or `null` when it names none.
 *
 * Decoded on the phone, never verified, and never sent anywhere: it picks
 * which chapter the app renders and which `x-chapter-id` it sends, and the
 * API re-reads the same claim from the verified token on every request
 * (`ChapterGuard`, `spec/behavior/multi-tenancy.md`). Web reads it the same
 * way (`apps/web/lib/auth/active-chapter-claim.ts`).
 *
 * It used to come from `supabase.auth.getClaims()`, which on Hermes (no
 * WebCrypto `subtle`) falls back to `getUser()`: a round trip to Supabase Auth
 * that every launch waited on before the first screen could mount, for up to
 * eight seconds on a bad connection, to learn what the token in hand already
 * said (#5768).
 */
function chapterIdOf(token: string): string | null {
  const claim = chapterClaimOf(token);
  return typeof claim === "string" && claim.length > 0 ? claim : null;
}

export type AuthMethod = "password" | "email_code";

type AuthStatus = "hydrating" | "authenticated" | "unauthenticated";

type AuthSessionContextValue = {
  status: AuthStatus;
  email: string | null;
  /**
   * Supabase auth uid. Changes on the same render as a magic-link account
   * swap — chapter claim already keys on this. Observability identity must
   * too; `useViewerUserId` can still hold the previous `["user","me"]` row.
   */
  userId: string | null;
  /** Resolved from the access token's `active_chapter_id` claim; see below. */
  chapterId: string | null;
  /**
   * True while the member is signed in but no access token is in hand yet, so
   * the chapter claim can't be read.
   *
   * `chapterId` is `null` both before the claim can be read and when the
   * token names no chapter, and a caller that treats those alike will act on
   * a not-yet-known answer. Anything gating on `chapterId === null` MUST wait
   * for this to be false — `lib/auth-gate.ts` is the one place that does, and
   * it is where the consequences are documented.
   *
   * The claim is decoded from the token on the phone, so this never waits on
   * the network (#5768).
   */
  isChapterResolving: boolean;
  /** False when `EXPO_PUBLIC_SUPABASE_*` are missing — sign-in cannot work. */
  isConfigured: boolean;
  /**
   * Why the last email link or provider return failed, if it did. Cleared on
   * retry. Email links are gone since #6134, bar the one production's
   * transition-era template still prints beside the code.
   */
  callbackError: string | null;
  signInWithPassword: (input: {
    email: string;
    password: string;
  }) => Promise<void>;
  /**
   * Emails a 6-digit sign-in code (#6134). A new address gets the Confirm
   * signup email instead, whose code makes the account.
   */
  sendEmailCode: (input: { email: string; screen?: string }) => Promise<void>;
  /**
   * Signs in with the six-digit code from any Auth email (#5625, #6134):
   * GoTrue's `email` type checks a confirmation code and a sign-in code alike,
   * so the same call confirms a new account and signs an old one in.
   * `screen` names the route for the failure report.
   */
  verifyEmailCode: (input: {
    email: string;
    code: string;
    screen?: string;
  }) => Promise<void>;
  /**
   * Sends the sign-up confirmation code again, for a password account that
   * was never confirmed (`email_not_confirmed`, #3833); the member types it
   * on s01.
   */
  resendConfirmation: (input: { email: string }) => Promise<void>;
  /**
   * Google, or Apple. Native SIWA is tried first on iOS; otherwise an Expo
   * auth session opens the provider and the returned URL is exchanged here.
   */
  signInWithOAuthProvider: (provider: OAuthProvider) => Promise<void>;
  /**
   * Links Google or Apple to the account already signed in (Settings →
   * Account, #2223): Supabase's manual identity linking, through the same
   * system auth sheet as the browser sign-in. While it waits, the app's link
   * listener leaves the return to it. Resolves `"linked"`, or `"cancelled"`
   * when the member closed the sheet. Throws GoTrue's error (its `code` says
   * why: `identity_already_exists`, `manual_linking_disabled`) or a
   * `MemberFacingError`.
   */
  linkOAuthProvider: (
    provider: OAuthProvider,
  ) => Promise<"linked" | "cancelled">;
  signOut: () => Promise<void>;
};

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

const NOT_CONFIGURED_MESSAGE =
  "Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.";

/**
 * Pulls auth parameters out of a deep link.
 *
 * Supabase returns implicit-flow tokens in the URL *fragment* and PKCE codes in
 * the query string, so both halves are checked. `Linking.parse` only reads the
 * query string and would silently miss every magic-link callback.
 */
const EMAIL_OTP_TYPES = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
] as const;

type EmailOtpType = (typeof EMAIL_OTP_TYPES)[number];

function isEmailOtpType(value: string): value is EmailOtpType {
  return (EMAIL_OTP_TYPES as readonly string[]).includes(value);
}

function readAuthParams(url: string): {
  accessToken: string | null;
  refreshToken: string | null;
  code: string | null;
  tokenHash: string | null;
  otpType: string | null;
  errorDescription: string | null;
  errorCode: string | null;
  /** The bare `error` identifier (`access_denied`), kept apart from the sentence. */
  error: string | null;
} {
  const hashIndex = url.indexOf("#");
  const queryIndex = url.indexOf("?");

  const fragment = hashIndex >= 0 ? url.slice(hashIndex + 1) : "";
  const query =
    queryIndex >= 0
      ? url.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined)
      : "";

  const fragmentParams = new URLSearchParams(fragment);
  const queryParams = new URLSearchParams(query);
  const read = (name: string) =>
    fragmentParams.get(name) ?? queryParams.get(name);

  return {
    accessToken: read("access_token"),
    refreshToken: read("refresh_token"),
    code: read("code"),
    tokenHash: read("token_hash"),
    otpType: read("type"),
    // URLSearchParams already decodes '+' to a space and %2B to a literal '+',
    // so no extra unescaping here — doing it again would turn an encoded plus
    // sign in the provider's message into a space.
    errorDescription: read("error_description") ?? read("error"),
    errorCode: read("error_code"),
    error: read("error"),
  };
}

/**
 * Where a provider return sends the member back into the app, and the link
 * production's transition-era templates still print beside the code
 * (#6134): those append `&token_hash=…&type=magiclink` onto
 * `{{ .RedirectTo }}`, so this URL must carry `?` or the `&` produces
 * `frapp:///&token_hash=`. Once production's templates are code-only, email
 * sends need no redirect at all, and #6136, which deletes the link
 * handling here, drops it from them.
 */
function appRedirectTo(): string {
  const redirectTo = Linking.createURL("/");
  return redirectTo.includes("?") ? redirectTo : `${redirectTo}?`;
}

/** Settings → Account's own address, where a link returns (#2223). */
const ACCOUNT_SETTINGS_RETURN_PATH = "preferences?page=account";

/**
 * Finishes a link's return (#2223). The phone's client runs Supabase's
 * implicit flow, so a link GoTrue made comes back with the session's new
 * tokens in the fragment, as a sign-in does (`createSessionFromUrl`); a `code`
 * is taken too, should the client move to PKCE. A refusal comes back as
 * `error_code` and is thrown as `{ code }` for the caller's words.
 */
async function finishLinkReturn(
  supabase: SupabaseClient,
  url: string,
): Promise<void> {
  const { accessToken, refreshToken, code, errorCode, error } =
    readAuthParams(url);
  if (errorCode || error) throw { code: errorCode ?? error };
  if (accessToken && refreshToken) {
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionError) throw sessionError;
    return;
  }
  if (code) {
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) throw exchangeError;
    return;
  }
  throw new MemberFacingError(FINISH_FAILED_COPY);
}

/**
 * Exchanges a magic-link callback for a session.
 *
 * Returns a message when the link itself was rejected. Magic links are
 * single-use and expire, so a dead link is routine — reporting nothing would
 * drop the member back on the sign-in screen with no way to tell a broken link
 * from a link they never tapped.
 */
async function createSessionFromUrl(
  supabase: SupabaseClient,
  url: string,
): Promise<string | null> {
  const {
    accessToken,
    refreshToken,
    code,
    tokenHash,
    otpType,
    errorDescription,
    errorCode,
    error: errorIdentifier,
  } = readAuthParams(url);
  // A link or provider return that didn't become a session (#3832). Only the
  // code is read, never the URL, which holds the code or token itself.
  const reportCallback = (error: unknown, linkCode?: string) =>
    reportAuthFailure({
      flow: "auth_callback",
      screen: "/sign-in",
      error,
      code: linkCode,
    });

  if (errorDescription || errorCode) {
    // `error_code` is GoTrue's, `error` the provider's identifier
    // (`access_denied`); `error_description` is a sentence and never sent.
    reportCallback(undefined, errorCode ?? errorIdentifier ?? undefined);
    return describeAuthReturnError({
      message: errorDescription ?? errorCode ?? undefined,
      code: errorCode ?? undefined,
    });
  }
  if (!accessToken && !refreshToken && !code && !tokenHash) return null;

  try {
    if (accessToken && refreshToken) {
      // The implicit flow's return, and the one a new address's link takes
      // today: the hosted Confirm signup template still links
      // `ConfirmationURL` (#1925), which lands tokens in the fragment.
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) reportCallback(error);
      return error ? describeAuthReturnError(error) : null;
    }
    if (tokenHash) {
      if (!otpType || !isEmailOtpType(otpType)) {
        reportCallback(undefined, "verify_failed");
        return FINISH_FAILED_COPY;
      }
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) reportCallback(error);
      return error ? describeAuthReturnError(error) : null;
    }
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) reportCallback(error);
      return error ? describeAuthReturnError(error) : null;
    }
    return null;
  } catch (error) {
    reportCallback(error);
    return describeAuthReturnError(error);
  }
}

export function AuthSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const configured = isSupabaseConfigured();

  const [status, setStatus] = useState<AuthStatus>(
    supabase ? "hydrating" : "unauthenticated",
  );
  const [session, setSession] = useState<Session | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  /**
   * Last auth uid observed in `applySession`.
   *
   * A magic-link swap stays `authenticated` and can keep the same chapter, so
   * the chapter-keyed `FrappProvider` clear is not the product-cache owner.
   * Comparing uid here — after the in-process Bearer write, before
   * `setSession` — drops `["user","me"]` / `["settings"]` before the next
   * session is treated as settled, while observers that refetch on the clear
   * already see User B's token. Token refresh keeps the same uid and must not
   * clear. A first uid (`null` → A) is a sign-in, not a swap.
   */
  const previousAuthUserIdRef = useRef<string | null>(null);
  const previousAccessTokenRef = useRef<string | null>(null);
  /**
   * Last deep-link URL we already exchanged. OAuth `openAuthSessionAsync`
   * returns the same URL that `Linking.useURL` then delivers; exchanging a
   * single-use `code` twice would set callbackError on the winner.
   */
  const lastHandledCallbackUrl = useRef<string | null>(null);
  /** A Settings → Account link is waiting on its return (#2223). */
  const linkInFlight = useRef(false);
  /** A return the link listener saw while a link was in flight. */
  const pendingLinkUrl = useRef<string | null>(null);

  const url = Linking.useURL();
  const accessToken = session?.access_token ?? null;
  const userId = session?.user?.id ?? null;
  /**
   * Derived from the token on every render, so a magic-link account swap or a
   * chapter switch's refreshed token changes the chapter on the same render as
   * the session, with no read to wait on and nothing of the previous member's
   * to retain.
   */
  const chapterId = accessToken ? chapterIdOf(accessToken) : null;

  // Hydrate from persisted storage, then follow every subsequent change.
  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    const applySession = (
      nextSession: Session | null,
      opts: { clearCallbackError: boolean },
    ) => {
      if (cancelled) return;
      // Memory-token update is synchronous inside write/clear so identity
      // GET cannot go out with the previous member's Bearer. Child effects
      // run before the token-mirror effect below.
      if (nextSession?.access_token) {
        void writeAuthToken(nextSession.access_token);
      } else {
        void clearAuthToken();
      }
      // Product cache next, still on this turn: observers that refetch on
      // `queryClient.clear()` must already see User B's Bearer. Clearing
      // before the write would refill `["user","me"]` with User A's token.
      const nextUserId = nextSession?.user?.id ?? null;
      const previousUserId = previousAuthUserIdRef.current;
      if (previousUserId && previousUserId !== nextUserId) {
        clearProductQueryCache();
      }
      previousAuthUserIdRef.current = nextUserId;
      // A refreshed token for the same member in the same chapter: retry what
      // the API refused while the old one was lapsing (`noteRefreshedSignInToken`).
      // A chapter switch also refreshes the token, but its refetch has to wait
      // for the new chapter id to commit (`lib/frapp-client.tsx`), and the
      // chapter change's cache clear does it.
      const nextToken = nextSession?.access_token ?? null;
      const previousToken = previousAccessTokenRef.current;
      previousAccessTokenRef.current = nextToken;
      if (
        nextToken &&
        previousToken &&
        nextToken !== previousToken &&
        previousUserId === nextUserId &&
        chapterClaimOf(nextToken) === chapterClaimOf(previousToken)
      ) {
        noteRefreshedSignInToken();
      }
      setSession(nextSession ?? null);
      setStatus(nextSession ? "authenticated" : "unauthenticated");
      if (opts.clearCallbackError && nextSession) setCallbackError(null);
    };

    // Hydration answers "who is signed in" once, here. A cold start offline
    // with an expired access token can't refresh it: `getSession()` retries
    // for about 25 seconds, then returns no session with a retryable fetch
    // error, though the session is still in storage (#5935). That is "Auth
    // can't be reached", not "signed out": keep the stored session and let
    // auto-refresh emit `TOKEN_REFRESHED` once the network is back. Until
    // then `lib/fresh-auth-token.ts` holds back any request that would carry
    // the expired token. Only a definite answer (no stored session, or a
    // refresh token Auth refused, which also removes it from storage) signs
    // the member out.
    //
    // And the launch doesn't wait out those 25 seconds on the logo
    // (`spec/ui/mobile/navigation.md` § The launch logo): if `getSession()`
    // hasn't answered by `STORED_SESSION_GRACE_MS`, the stored session stands
    // in until it does.
    /** An auth event other than `INITIAL_SESSION` has arrived. */
    let authEventSeen = false;
    /** `getSession()` has answered. */
    let settled = false;
    const readStoredSession = async () => {
      const stored = await readPersistedSession(supabase);
      // A refresh or sign-in that landed during the read is newer.
      return cancelled || authEventSeen ? undefined : stored;
    };

    const provisional = setTimeout(() => {
      void readStoredSession().then((stored) => {
        if (stored === undefined || settled || !stored) return;
        applySession(stored, { clearCallbackError: false });
      });
    }, STORED_SESSION_GRACE_MS);

    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        settled = true;
        clearTimeout(provisional);
        if (cancelled) return;
        let hydrated = data.session ?? null;
        if (!hydrated && error && isAuthRetryableFetchError(error)) {
          const stored = await readStoredSession();
          if (stored === undefined) return;
          hydrated = stored;
        }
        applySession(hydrated, { clearCallbackError: false });
      })
      .catch(() => {
        settled = true;
        clearTimeout(provisional);
        if (!cancelled) setStatus("unauthenticated");
      });

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (cancelled) return;
      // `INITIAL_SESSION` repeats the hydration read above, but auth-js turns
      // any error in it into `null`, so offline it would sign the member out
      // over the session hydration kept (#5935). Hydration owns it.
      if (event === "INITIAL_SESSION") return;
      authEventSeen = true;
      applySession(nextSession ?? null, { clearCallbackError: true });
    });

    return () => {
      cancelled = true;
      clearTimeout(provisional);
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  // Mirror the access token into SecureStore under the key the API SDK already
  // reads (`AUTH_TOKEN_STORAGE_KEY`). This is the whole seam: the SDK client
  // stays unaware of Supabase, and every refreshed token propagates for free.
  // Skip hydrating: first paint has no session yet and must not `clearAuthToken`
  // (that would poison the in-process token before `getSession` resolves).
  useEffect(() => {
    if (status === "hydrating") return;
    if (accessToken) {
      void writeAuthToken(accessToken);
    } else {
      void clearAuthToken();
    }
  }, [accessToken, status]);

  // Chapter context comes from the token claim, never from a local pick
  // (`chapterId` above). Reading the claim and sending it as `x-chapter-id`
  // makes the two agree by construction. (Until ADR-27, #5918, the API
  // rejected a disagreeing header with 403 `chapter.context.mismatch`; it now
  // serves the header's chapter, and mobile moves to the route's tenant in
  // step 3.) `null` is
  // a safe resolution, not a failure: the API resolves a sole membership
  // server-side when no claim is present (`lib/auth-gate.ts`). Selecting a
  // chapter goes through `lib/select-chapter.ts`, which activates server-side
  // and refreshes the session; the new token's claim is the new chapter.

  // supabase-js refreshes tokens on a timer, and the OS suspends timers in the
  // background. Restart the loop whenever the app is foregrounded, or a session
  // idle past its expiry never recovers without a cold start.
  useEffect(() => {
    if (!supabase) return;

    if (AppState.currentState === "active") {
      void supabase.auth.startAutoRefresh();
    }

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void supabase.auth.startAutoRefresh();
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    });

    return () => {
      subscription.remove();
      void supabase.auth.stopAutoRefresh();
    };
  }, [supabase]);

  // Magic-link and OAuth callbacks: the link opens the app with tokens attached.
  useEffect(() => {
    if (!supabase || !url) return;
    if (lastHandledCallbackUrl.current === url) return;
    // A Settings link (#2223) owns its return: handled here it would read as
    // a sign-in, its error shown only on the sign-in screen. Kept for the
    // link in case the auth sheet reports a dismiss while the URL came here.
    if (linkInFlight.current) {
      pendingLinkUrl.current = url;
      return;
    }

    let cancelled = false;
    lastHandledCallbackUrl.current = url;
    void createSessionFromUrl(supabase, url).then((message) => {
      if (!cancelled && message) setCallbackError(message);
    });

    return () => {
      cancelled = true;
    };
  }, [supabase, url]);

  const signInWithPassword = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE);
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        reportAuthFailure({
          flow: "password_sign_in",
          screen: "/sign-in",
          error,
        });
        throw error;
      }
    },
    [supabase],
  );

  const sendEmailCode = useCallback(
    async ({
      email,
      screen = "/sign-in",
    }: {
      email: string;
      screen?: string;
    }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE);
      // A fresh request supersedes whatever the last dead link reported.
      setCallbackError(null);
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: appRedirectTo() },
      });
      if (error) {
        // Named for the magic link this email carried until #6134, so one
        // series spans the builds still installed.
        reportAuthFailure({
          flow: "magic_link_send",
          screen,
          error,
        });
        throw error;
      }
    },
    [supabase],
  );

  const verifyEmailCode = useCallback(
    async ({
      email,
      code,
      screen = "/join",
    }: {
      email: string;
      code: string;
      screen?: string;
    }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE);
      setCallbackError(null);
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: "email",
      });
      if (error) {
        // A mistyped code is the member's, not a failure to report.
        if (!describeEmailCodeError(error).wrongCode) {
          reportAuthFailure({
            flow: "email_code_verify",
            screen,
            error,
          });
        }
        throw error;
      }
    },
    [supabase],
  );

  const resendConfirmation = useCallback(
    async ({ email }: { email: string }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE);
      setCallbackError(null);
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: appRedirectTo() },
      });
      if (error) {
        reportAuthFailure({
          flow: "confirmation_resend",
          screen: "/sign-in",
          error,
        });
        throw error;
      }
    },
    [supabase],
  );

  const signInWithOAuthProvider = useCallback(
    async (provider: OAuthProvider) => {
      // Each failure below is reported once, here, as `oauth_start` with the
      // error it came from (#3832). A native token Supabase refused for setup
      // reasons, and a native sheet that gave out (#6881), are reported too,
      // before the browser fallback, so one attempt
      // can send two reports, or one for a sign-in that then worked. A return that reached the app but didn't
      // become a session was already reported by `createSessionFromUrl` as
      // `auth_callback`, so its rethrow is not reported again. A cancel is
      // not a failure.
      const startFailed = (error: unknown): unknown => {
        reportAuthFailure({
          flow: "oauth_start",
          screen: "/sign-in",
          provider,
          error,
        });
        return error;
      };
      // Supabase refused the native token for setup reasons and the member
      // goes on to the browser flow. They never see it, but only a dashboard
      // change fixes it, so it is reported at error (FRAPP-MOBILE-16).
      const nativeRefused = (error: unknown) => {
        reportAuthFailure({
          flow: "oauth_start",
          screen: "/sign-in",
          provider,
          code: "native_token_refused",
          error,
        });
      };
      // The native sheet gave out with no reason (Apple's
      // `ERR_REQUEST_UNKNOWN`, Google's `-1` or `8`) and the member goes on to
      // the browser flow (#6881). Reported under the app's own code, with the
      // SDK's code on `auth_native_code`, so it is counted even when the
      // browser then signs them in.
      let nativeSheetFailed = false;
      const nativeFailed = (error: unknown) => {
        nativeSheetFailed = true;
        reportAuthFailure({
          flow: "oauth_start",
          screen: "/sign-in",
          provider,
          code: "native_sheet_failed",
          error,
        });
      };
      if (!supabase) throw startFailed(new Error(NOT_CONFIGURED_MESSAGE));
      setCallbackError(null);

      let native: "completed" | "cancelled" | "unavailable" = "unavailable";
      try {
        if (provider === "apple") {
          native = await signInWithNativeApple(
            supabase,
            nativeRefused,
            nativeFailed,
          );
        } else if (provider === "google") {
          native = await signInWithNativeGoogle(
            supabase,
            nativeRefused,
            nativeFailed,
          );
        }
      } catch (error) {
        throw startFailed(error);
      }
      if (native === "cancelled") return;
      if (native === "completed") {
        return;
      }
      // An offline phone's sheet can give out the same way, and the browser
      // would only open on a dead page: keep the retry copy. The reporter
      // drops the report above for the same reason.
      if (nativeSheetFailed && !onlineManager.isOnline()) {
        throw new MemberFacingError(FINISH_FAILED_COPY);
      }

      const redirectTo = appRedirectTo();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams:
            provider === "google" ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) {
        startFailed(error);
        throw Object.assign(
          new MemberFacingError(describeOAuthKickoffError(error)),
          { code: error.code },
        );
      }
      if (!data.url) {
        throw startFailed(new MemberFacingError(START_FAILED_COPY));
      }

      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectTo,
      );
      if (result.type === "cancel" || result.type === "dismiss") return;
      if (result.type !== "success") {
        throw startFailed(new MemberFacingError(FINISH_FAILED_COPY));
      }

      // `openAuthSessionAsync` returning success and `Linking.useURL`
      // delivering the same URL are the same event on iOS. Claim the URL
      // synchronously before any await so the Linking effect cannot start a
      // second exchange of a single-use `code`. If Linking already claimed it,
      // the session (or callbackError) is already in flight — do not throw a
      // stale "invalid code" over a sign-in that succeeded.
      if (lastHandledCallbackUrl.current === result.url) {
        return;
      }
      lastHandledCallbackUrl.current = result.url;
      const message = await createSessionFromUrl(supabase, result.url);
      if (message) {
        throw new MemberFacingError(message);
      }
    },
    [supabase],
  );

  const linkOAuthProvider = useCallback(
    async (provider: OAuthProvider) => {
      if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE);
      // The browser flow for both providers, never the native sheets: one path,
      // and it doesn't match addresses, so a Hide My Email Apple ID links too.
      // It comes back to Settings → Account, where it started, so a return
      // Android hands the router lands on the page, not Chat home (#6032).
      const redirectTo = Linking.createURL(ACCOUNT_SETTINGS_RETURN_PATH);
      const { data, error } = await supabase.auth.linkIdentity({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams:
            provider === "google" ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) throw error;
      if (!data.url) throw new MemberFacingError(START_FAILED_COPY);

      linkInFlight.current = true;
      pendingLinkUrl.current = null;
      let returned: string | null;
      try {
        const result = await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectTo,
        );
        returned =
          result.type === "success" ? result.url : pendingLinkUrl.current;
      } finally {
        linkInFlight.current = false;
        pendingLinkUrl.current = null;
      }
      if (!returned) return "cancelled";
      // Claimed before any await, so the listener never handles it after us.
      lastHandledCallbackUrl.current = returned;
      await finishLinkReturn(supabase, returned);
      return "linked";
    },
    [supabase],
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      let ended = false;
      try {
        const { error } = await supabase.auth.signOut();
        ended = !error;
      } catch {
        // Never propagate. Callers navigate away on return (Settings →
        // Account, `components/settings/personal/account-page.tsx`), so a
        // thrown network error would strand the member on an authenticated
        // screen while the local session below is already gone.
      }
      // A global sign-out that can't reach Auth (offline, or a refresh it
      // couldn't make) leaves the session in supabase-js storage, refresh
      // token and all, and the next launch would restore it (#5935). End it
      // on this device anyway; only the server revoke is lost.
      if (!ended) {
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch {
          // As above: sign-out never appears to fail.
        }
      }
    }

    // Always clear locally, even when the remote revoke failed — a token left
    // in SecureStore would keep the SDK sending a Bearer header for a session
    // the member believes they ended.
    await clearAuthToken();
    // Drop every cached query on the way out, for every sign-out path.
    //
    // Mobile's `QueryClient` is a module singleton, and the rest of this
    // function clears only SecureStore and React state — so without this the
    // next member to sign in on the same device is served the previous one's
    // rows until each entry goes stale. Several keys are not account-scoped at
    // all (`["settings"]`, `["user","me"]`), so they would never re-key their
    // way out of it.
    //
    // This lives here rather than in the screens because every screen that
    // signs out calls this `signOut`, and when each had to remember the clear
    // for itself the picker's landed only after the leak was noticed a second
    // time. Owning it at this single funnel is what stops the next screen that
    // signs out from reintroducing it. An in-place uid swap uses the same
    // helper from `applySession` so it cannot forget the drop either.
    clearProductQueryCache();
    previousAuthUserIdRef.current = null;
    setSession(null);
    setStatus("unauthenticated");
    resetObservabilityOnLogout();
  }, [supabase]);

  // Signed in with no token yet: the claim can't be read. Decoding is
  // synchronous, so this is false on the same render the session arrives.
  const isChapterResolving = status === "authenticated" && !accessToken;

  const value = useMemo<AuthSessionContextValue>(
    () => ({
      status,
      email: session?.user?.email ?? null,
      userId,
      chapterId,
      isChapterResolving,
      isConfigured: configured,
      callbackError,
      signInWithPassword,
      sendEmailCode,
      verifyEmailCode,
      resendConfirmation,
      signInWithOAuthProvider,
      linkOAuthProvider,
      signOut,
    }),
    [
      callbackError,
      chapterId,
      configured,
      isChapterResolving,
      resendConfirmation,
      sendEmailCode,
      session?.user?.email,
      signInWithPassword,
      signInWithOAuthProvider,
      linkOAuthProvider,
      signOut,
      status,
      userId,
      verifyEmailCode,
    ],
  );

  return (
    <AuthSessionContext.Provider value={value}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionContextValue {
  const context = useContext(AuthSessionContext);

  if (!context) {
    throw new Error("useAuthSession must be used within AuthSessionProvider.");
  }

  return context;
}
