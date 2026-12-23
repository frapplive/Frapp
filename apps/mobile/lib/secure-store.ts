import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * The seam the sign-in's SecureStore reads and writes go through.
 *
 * `session-store.ts` and `auth-token.ts` import from here rather than from
 * `expo-secure-store` directly, so that the web build can substitute
 * `secure-store.web.ts` by Metro's platform-extension resolution.
 */
export function getItemAsync(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

/**
 * Whether an iPhone lets `key` be saved and read while it is locked, once it
 * has been unlocked since it was started. Only the sign-in, which supabase-js
 * keeps under `sb-` (the owner, 2026-12-22, #8771): a long recording refreshes
 * it with the phone locked, and two refreshes that aren't saved sign the member
 * out. Anything else, such as the profile copy, needs the phone unlocked.
 * Android has no such setting.
 */
export function savesWhileLocked(key: string): boolean {
  return Platform.OS === "ios" && key.startsWith("sb-");
}

export function setItemAsync(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value, {
    keychainAccessible: savesWhileLocked(key)
      ? SecureStore.AFTER_FIRST_UNLOCK
      : SecureStore.WHEN_UNLOCKED,
  });
}

export function deleteItemAsync(key: string): Promise<void> {
  return SecureStore.deleteItemAsync(key);
}
