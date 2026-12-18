import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAppleAuth } from "./apple-auth-module";
import type { AppleAuthModule } from "./apple-auth-types";
import { createIsolatedModule } from "./isolated-module";
import {
  isProviderConfigRejection,
  type OnNativeSheetFailed,
  type OnProviderRejected,
} from "./native-id-token";

/**
 * Isolation module for `expo-apple-authentication`.
 *
 * Expo Go on iOS may ship the module (it is in SDK 57's bundled natives), but
 * an unguarded static import still kills `expo export --platform web` the
 * same way Stripe does. Native SIWA is reached only through this file.
 * Browser OAuth (`signInWithOAuth`) is the fallback on Android, web, and when
 * the module is missing.
 */

const appleAuth = createIsolatedModule<AppleAuthModule>({
  packageName: "expo-apple-authentication",
  whenUnavailable: "using browser Sign in with Apple.",
  load: requireAppleAuth,
  // Native SIWA is iOS-only; everywhere else the browser OAuth fallback is the
  // intended path, not a degradation.
  isUnavailable: () => Platform.OS !== "ios",
});

export const setAppleAuthLoaderForTests = appleAuth.setLoaderForTests;

const loadAppleAuth = appleAuth.load;

export async function isNativeAppleAuthAvailable(): Promise<boolean> {
  const apple = loadAppleAuth();
  if (!apple) return false;
  try {
    return await apple.isAvailableAsync();
  } catch {
    return false;
  }
}

export type NativeAppleResult = "completed" | "cancelled" | "unavailable";

/**
 * Native Sign in with Apple → Supabase `signInWithIdToken`.
 *
 * A missing identity token, or Supabase refusing the token because the Apple
 * provider isn't set up for this build (`lib/native-id-token.ts`), is treated
 * as unavailable so the caller can fall through to the browser OAuth session
 * rather than stranding the member. So is the system sheet giving out with no
 * reason of the member's ({@link isAppleSheetFailure}): before #6881 that
 * threw, and Apple was a dead end on a phone whose sheet would not open
 * (FRAPP-MOBILE-1S).
 */
export async function signInWithNativeApple(
  supabase: Pick<SupabaseClient, "auth">,
  onProviderRejected?: OnProviderRejected,
  onSheetFailed?: OnNativeSheetFailed,
): Promise<NativeAppleResult> {
  const apple = loadAppleAuth();
  if (!apple) return "unavailable";

  let available = false;
  try {
    available = await apple.isAvailableAsync();
  } catch {
    return "unavailable";
  }
  if (!available) return "unavailable";

  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
  );

  let credential: Awaited<ReturnType<AppleAuthModule["signInAsync"]>>;
  try {
    credential = await apple.signInAsync({
      requestedScopes: [
        apple.AppleAuthenticationScope.FULL_NAME,
        apple.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (error) {
    if (isAppleCancel(error)) return "cancelled";
    if (isAppleSheetFailure(error)) {
      console.warn(
        "Native Sign in with Apple gave out; using browser Sign in with Apple.",
        error,
      );
      onSheetFailed?.(error);
      return "unavailable";
    }
    throw error;
  }

  if (!credential.identityToken) return "unavailable";

  const { error } = await supabase.auth.signInWithIdToken({
    provider: "apple",
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) {
    // A build whose bundle ID is missing from the Apple provider's Client
    // IDs: the browser flow signs in with the Services ID instead.
    if (isProviderConfigRejection("apple", error)) {
      onProviderRejected?.(error);
      return "unavailable";
    }
    throw error;
  }

  const fullName = formatAppleFullName(credential.fullName);
  if (fullName) {
    try {
      // The two parts as Apple sent them, beside the joined name: the API
      // stores them as the member's first and last name (#8209), so a
      // two-word last name ("Van Buren") isn't split on its last word.
      const { error: metaError } = await supabase.auth.updateUser({
        data: {
          full_name: fullName,
          given_name: credential.fullName?.givenName?.trim() || null,
          family_name: credential.fullName?.familyName?.trim() || null,
        },
      });
      if (metaError) {
        console.warn(
          "Signed in with Apple but could not store the display name.",
          metaError,
        );
      }
    } catch (metaError) {
      // Session is already established; AuthSync will fall back to email.
      console.warn(
        "Signed in with Apple but could not store the display name.",
        metaError,
      );
    }
  }
  return "completed";
}

function isAppleCancel(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? error.code : undefined;
  return code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED";
}

/**
 * The codes `expo-apple-authentication` rejects `signInAsync` with when the
 * system sheet gave out, each named after its exception class in the module's
 * `ios/AppleAuthenticationExceptions.swift` (57.0.2), which maps them from
 * `ASAuthorizationError`:
 *
 * - `ERR_REQUEST_UNKNOWN`: `.unknown`, and any code the module doesn't know.
 *   What iOS answers when the binary lacks the Sign in with Apple entitlement,
 *   and when the phone has no Apple Account signed in.
 * - `ERR_REQUEST_FAILED`: `.failed`; the module's JS also throws it for a
 *   credential missing a field.
 * - `ERR_REQUEST_NOT_HANDLED`: `.notHandled`.
 * - `ERR_INVALID_RESPONSE`: `.invalidResponse`.
 * - `ERR_REQUEST_NOT_INTERACTIVE`: `.notInteractive`.
 *
 * None is the member's doing, and the browser flow needs neither the
 * entitlement nor the system sheet. A cancel is {@link isAppleCancel}; an
 * unlisted code (a bad scope, which is a bug here) still throws.
 */
const APPLE_SHEET_FAILURE_CODES: ReadonlySet<string> = new Set([
  "ERR_REQUEST_UNKNOWN",
  "ERR_REQUEST_FAILED",
  "ERR_REQUEST_NOT_HANDLED",
  "ERR_INVALID_RESPONSE",
  "ERR_REQUEST_NOT_INTERACTIVE",
]);

function isAppleSheetFailure(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return (
    typeof error.code === "string" && APPLE_SHEET_FAILURE_CODES.has(error.code)
  );
}

function formatAppleFullName(
  fullName:
    | {
        givenName: string | null;
        familyName: string | null;
      }
    | null
    | undefined,
): string | null {
  if (!fullName) return null;
  const combined = [fullName.givenName, fullName.familyName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ")
    .trim();
  return combined.length > 0 ? combined : null;
}
