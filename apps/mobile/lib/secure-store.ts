import * as SecureStore from "expo-secure-store";

/**
 * The seam the sign-in's SecureStore reads and writes go through.
 *
 * `session-store.ts` and `auth-token.ts` import from here rather than from
 * `expo-secure-store` directly, so that the web build can substitute
 * `secure-store.web.ts` by Metro's platform-extension resolution. On native
 * this file is a pass-through and adds no behaviour.
 */
export function getItemAsync(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}

export function setItemAsync(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value);
}

export function deleteItemAsync(key: string): Promise<void> {
  return SecureStore.deleteItemAsync(key);
}
