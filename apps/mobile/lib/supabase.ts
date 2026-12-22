import {
  createClient,
  type Session,
  type SupabaseClient,
  type SupportedStorage,
} from "@supabase/supabase-js";
import * as SecureStore from "./secure-store";
import { logAuthClientDebug } from "./sentry/auth-failures";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * SecureStore rejects values over 2048 bytes on Android, and a Supabase session
 * — access token carrying `custom_access_token_hook` claims, refresh token, and
 * the full user record — routinely exceeds that. Chunk at 600 JS characters so
 * even an all-multi-byte value stays under the limit (3 bytes/char worst case
 * = 1800 bytes).
 */
const CHUNK_SIZE = 600;

function chunkKey(key: string, index: number): string {
  return `${key}.${index}`;
}

async function readChunkCount(key: string): Promise<number> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (raw === null) return 0;
    const count = Number.parseInt(raw, 10);
    return Number.isInteger(count) && count > 0 ? count : 0;
  } catch {
    return 0;
  }
}

async function readStoredChunks(key: string): Promise<string | null> {
  try {
    const count = await readChunkCount(key);
    if (count === 0) return null;

    const chunks: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const chunk = await SecureStore.getItemAsync(chunkKey(key, index));
      // A missing chunk means the write was interrupted. Treat the whole
      // value as absent rather than returning a truncated JSON blob.
      if (chunk === null) return null;
      chunks.push(chunk);
    }
    return chunks.join("");
  } catch {
    return null;
  }
}

/**
 * The session as last written in this process, which answers reads from the
 * moment a write starts. supabase-js holds no lock, so a phone reopening with
 * an expired token has its refresh saving the new session while its screen
 * asks for one. Read from the chunks, a save in progress looks like "no
 * session", and those requests went out with no token: the likely cause of
 * FRAPP-API-E on 2026-12-22 (#8725). A key not written yet reads from storage.
 */
const latest = new Map<string, string | null>();

/**
 * Session storage for supabase-js.
 *
 * The base key holds the chunk *count*, not the value; the value lives in
 * `${key}.0 … ${key}.n-1`. There is no atomic multi-key write available, so the
 * count is zeroed before the chunks are rewritten: a crash mid-write then reads
 * back as "no session" (forcing a re-auth) rather than as a torn session that
 * would be parsed as real.
 */
export const sessionStorageAdapter: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    if (!latest.has(key)) {
      const stored = await readStoredChunks(key);
      // Asked again, so a write that began during the read wins.
      if (!latest.has(key)) return stored;
    }
    return latest.get(key) ?? null;
  },

  async setItem(key: string, value: string): Promise<void> {
    latest.set(key, value);
    const previousCount = await readChunkCount(key);

    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }
    // An empty string still needs one chunk, or the count would read as "absent".
    if (chunks.length === 0) chunks.push("");

    // Swallowing a write failure costs the member a re-login on next launch.
    // Letting it throw costs them the app: supabase-js awaits this inside
    // `_saveSession` without a catch, so the rejection surfaces out of
    // `signInWithPassword` and every retry fails identically. A poisoned
    // Android keystore (lock-screen change, app-data restore) does exactly that.
    try {
      await SecureStore.setItemAsync(key, "0");
      for (let index = 0; index < chunks.length; index += 1) {
        await SecureStore.setItemAsync(chunkKey(key, index), chunks[index]);
      }
      await SecureStore.setItemAsync(key, String(chunks.length));

      // Drop chunks left over from a longer previous value.
      for (let index = chunks.length; index < previousCount; index += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, index));
      }
    } catch {
      // Leave the count at whatever landed; getItem treats a short read as absent.
    }
  },

  async removeItem(key: string): Promise<void> {
    latest.set(key, null);
    const count = await readChunkCount(key);
    try {
      await SecureStore.deleteItemAsync(key);
      for (let index = 0; index < count; index += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, index));
      }
    } catch {
      // Same rationale as setItem — `_saveSession` calls removeItem first, so a
      // throw here would break sign-in rather than just leaving a stale entry.
    }
  },
};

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
      storage: sessionStorageAdapter,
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
 * For one case only: a cold start whose `getSession()` failed because the
 * expired access token couldn't be refreshed with no network (#5935). Auth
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
  const raw = await sessionStorageAdapter.getItem(storageKey);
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
