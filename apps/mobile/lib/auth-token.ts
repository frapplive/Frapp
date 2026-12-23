import * as Keychain from "./secure-store";
import { getSupabaseClient, readPersistedSession } from "./supabase";

/**
 * The access token `frapp-client.tsx` puts on every request, in memory only:
 * the session it comes from is saved once, by `lib/session-store.ts`.
 *
 * This module is deliberately the *only* thing both the auth session provider
 * and the API client depend on. The provider writes; the client reads. Putting
 * the token in either of those two files instead would make them import each
 * other.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * `undefined` until the provider knows who is signed in. `null` is an explicit
 * sign-out.
 */
let currentToken: string | null | undefined;

/**
 * Notifies token readers within the running app.
 *
 * `useIsApiAuthenticated` cannot poll — before this existed it only re-read the
 * token when the app returned to the foreground, so a sign-in performed while
 * the app was already open left every hook believing the user was signed out
 * until they backgrounded and returned.
 */
export function subscribeToAuthToken(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The token held now. Before the provider's first answer, the saved session's:
 * a request sent that early would otherwise go out with no token.
 */
export async function readAuthToken(): Promise<string | null> {
  if (currentToken !== undefined) return currentToken;
  const supabase = getSupabaseClient();
  const saved = supabase ? await readPersistedSession(supabase) : null;
  // The provider may have answered during the read.
  return currentToken !== undefined
    ? currentToken
    : (saved?.access_token ?? null);
}

/**
 * Set on the same turn as the session, so an in-app account switch can't send
 * `GET /v1/analytics/identity` with the previous member's token.
 */
export function setAuthToken(token: string | null): void {
  currentToken = token;
  // Copy first: a listener that unsubscribes itself would otherwise mutate the
  // set mid-iteration.
  for (const listener of [...listeners]) {
    listener();
  }
}

/**
 * Deletes the second copy of the token that builds before #8738 kept in the
 * keychain. Goes once no phone can still hold one.
 */
export async function deleteOldTokenCopy(): Promise<void> {
  try {
    await Keychain.deleteItemAsync("frapp.mobile.auth-token");
  } catch {
    // Tried again at the next launch. Nothing reads it.
  }
}
