import {
  createClient,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { logAuthClientDebug } from "./sentry/auth-failures";
import { sessionStore } from "./session-store";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

let cachedClient: SupabaseClient | null | undefined;

/**
 * True when both `EXPO_PUBLIC_SUPABASE_*` values are present.
 *
 * They are required to sign in but deliberately optional at boot: local
 * checkouts and CI run typecheck/tests without them, and `createClient` throws
 * on an empty URL, so construction is lazy and returns `null` instead.
 */
export function isSupabaseConfigured(): boolean {
  return supabaseUrl.length > 0 && supabaseAnonKey.length > 0;
}

/** The app-wide Supabase client, or `null` when the env vars are absent. */
export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  if (!isSupabaseConfigured()) {
    cachedClient = null;
    return cachedClient;
  }

  cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: sessionStore,
      persistSession: true,
      autoRefreshToken: true,
      // Native apps never carry a session in a page URL. OAuth browser-fallback
      // callbacks arrive as deep links and are exchanged explicitly in AuthSessionProvider.
      detectSessionInUrl: false,
      // Not logging: auth-js's debug log is the only place a refused
      // background refresh shows its error, so it is reported from there
      // (#4438). Every other line is dropped.
      debug: logAuthClientDebug,
    },
  });

  return cachedClient;
}

/**
 * The session supabase-js keeps in storage, read without asking Auth.
 *
 * For a launch that hasn't got Auth's answer: a request sent before it
 * (`lib/auth-token.ts`), and a cold start whose `getSession()` failed because
 * the expired access token couldn't be refreshed with no network (#5935). Auth
 * keeps the session in storage then (a retryable error never removes it), and
 * its auto-refresh brings a fresh one once the phone is back online. Until
 * then this is what the member was signed in as. `null` when nothing usable
 * is stored.
 *
 * `storageKey` is protected in auth-js's typings but is a plain instance
 * field; reading it keeps the default key (`sb-<ref>-auth-token`) owned by
 * supabase-js instead of re-deriving it here.
 */
export async function readPersistedSession(
  client: SupabaseClient,
): Promise<Session | null> {
  const storageKey = (client.auth as unknown as { storageKey?: unknown })
    .storageKey;
  if (typeof storageKey !== "string" || !storageKey) return null;
  const raw = await sessionStore.getItem(storageKey);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Partial<Session>;
    if (
      typeof candidate.access_token !== "string" ||
      !candidate.access_token ||
      typeof candidate.refresh_token !== "string" ||
      !candidate.refresh_token ||
      typeof candidate.user?.id !== "string"
    ) {
      return null;
    }
    return candidate as Session;
  } catch {
    return null;
  }
}
