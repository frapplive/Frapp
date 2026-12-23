import * as SecureStore from "expo-secure-store";

/**
 * The seam the sign-in's SecureStore reads and writes go through.
 *
 * `session-store.ts` and `auth-token.ts` import from here rather than from
 * `expo-secure-store` directly, so that the web build can substitute
 * `secure-store.web.ts` by Metro's platform-extension resolution.
 */
/** What supabase-js names its session and what a sign-in needs on the way. */
const SIGN_IN = "sb-";

export function getItemAsync(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

/**
 * An iPhone lets the sign-in be saved and read while it is locked, once it has
 * been unlocked since it was started (the owner, 2026-12-22, #8771): a long
 * recording refreshes it with the phone locked, and two refreshes that aren't
 * saved sign the member out. Anything else kept here, such as the profile
 * copy, still needs the phone unlocked. Android has no such setting.
 */
export function setItemAsync(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value, {
    keychainAccessible: key.startsWith(SIGN_IN)
      ? SecureStore.AFTER_FIRST_UNLOCK
      : SecureStore.WHEN_UNLOCKED,
  });
}

export function deleteItemAsync(key: string): Promise<void> {
  return SecureStore.deleteItemAsync(key);
}
