/**
 * Composer draft persistence for React Native.
 *
 * `OutboxStore.clearDraft` is on the chat-core port because it sits on the send
 * hot path, but the *write* half was never a port method — web keeps it in
 * `apps/web/lib/chat/offline-queue.ts` (`saveDraft` / `loadDraft`, Dexie), and
 * mobile had no equivalent. That left `createAsyncStorageOutboxStore.clearDraft`
 * removing a draft key nothing ever wrote. This is the missing half, and it
 * derives the key from the same {@link draftKey} the clear uses rather than
 * restating the string — if the two ever disagree, a sent message leaves its
 * draft behind and the composer refills with text already sent.
 *
 * Why not the `KeyValueStore` port: its mirror is documented as sound *only*
 * for reads that may miss, like the `chat:lastSeen:` backfill cursor, where a
 * stale read costs a re-read instead of losing data
 * (`spec/ui/mobile/patterns.md` § Chat). A draft read that misses loses typing,
 * so it goes straight to AsyncStorage and awaits, rather than borrowing a
 * synchronous mirror whose invariant it would break.
 *
 * ## One record: the words and the picks in them (#6844)
 *
 * A draft's `@` and `+` picks are stored in the same record as its words, so
 * the two are written, read and removed together. Kept apart (the picks in
 * the composer's memory), a restart brought back `+Book the venue` with no
 * pick behind it, and the send posted it as plain words that link nothing.
 * The record is JSON under `draftKey`; what is stored is only the picks the
 * words still hold (`draftPicksIn`), and a record that can't be read is an
 * empty draft, never an error. A draft from before the change (a bare string
 * under `wordsOnlyDraftKey`) is read once, as words with nothing picked, and
 * removed.
 *
 * Every operation degrades to a no-op on failure. A lost draft is cosmetic; it
 * must never fail the send or the screen that triggered it.
 *
 * ## Scoped to the member who typed it (#2228)
 *
 * The key carries the Supabase auth uid, so a handed-over phone cannot open
 * one member's composer showing another's unsent text. No chapter segment: a
 * channel id is a UUID unique across chapters, so member plus channel isolates
 * a draft completely. (On mobile the *queue* does not carry the chapter either,
 * for a different reason — see `chat-scope.ts`.)
 *
 * An unscoped store is inert rather than throwing: unlike a queued send, a
 * draft that does not persist loses at most the keystrokes since the last save,
 * and the composer keeps its in-memory value either way.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  draftPicksFrom,
  draftPicksIn,
  hasDraftPicks,
  NO_DRAFT_PICKS,
  type DraftPicks,
} from "@repo/validation";

import type { ChatScope } from "./chat-scope";
import { draftKey, wordsOnlyDraftKey } from "./outbox-store";

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem" | "removeItem">;

/** A channel's draft as stored: its words and the picks in them. */
interface StoredDraft {
  body: string;
  picks: DraftPicks;
}

const NO_DRAFT: StoredDraft = { body: "", picks: NO_DRAFT_PICKS };

export interface DraftStore {
  load(channelId: string): Promise<StoredDraft>;
  /** An empty `body` removes the draft, picks and all. */
  save(channelId: string, body: string, picks?: DraftPicks): Promise<void>;
  clear(channelId: string): Promise<void>;
}

/** A stored record read back; anything else reads as no draft. */
function readRecord(raw: string): StoredDraft {
  try {
    const record = JSON.parse(raw) as unknown;
    if (!record || typeof record !== "object") return NO_DRAFT;
    const { body, picks } = record as Record<string, unknown>;
    if (typeof body !== "string" || !body) return NO_DRAFT;
    return { body, picks: draftPicksFrom(picks) };
  } catch {
    return NO_DRAFT;
  }
}

export function createAsyncStorageDraftStore(
  scope: ChatScope | null,
  storage: Storage = AsyncStorage,
): DraftStore {
  const keyFor = (channelId: string) =>
    scope ? draftKey(scope, channelId) : null;

  return {
    async load(channelId) {
      const key = keyFor(channelId);
      if (!key || !scope) return NO_DRAFT;
      try {
        const raw = await storage.getItem(key);
        if (raw !== null) return readRecord(raw);
        // Written before the picks were stored: words alone. Taken once and
        // removed, so a draft sent or erased since can't come back from it.
        const oldKey = wordsOnlyDraftKey(scope, channelId);
        const words = await storage.getItem(oldKey);
        if (!words) return NO_DRAFT;
        await storage.setItem(key, JSON.stringify({ body: words }));
        await storage.removeItem(oldKey);
        return { body: words, picks: NO_DRAFT_PICKS };
      } catch {
        return NO_DRAFT;
      }
    },

    async save(channelId, body, picks = NO_DRAFT_PICKS) {
      const key = keyFor(channelId);
      if (!key || !scope) return;
      try {
        // An empty draft is a removal, not a stored empty string — otherwise
        // clearing the composer leaves a key behind that future migrations
        // have to know to ignore.
        if (body.length === 0) {
          await storage.removeItem(key);
          return;
        }
        const held = draftPicksIn(body, picks);
        await storage.setItem(
          key,
          JSON.stringify(hasDraftPicks(held) ? { body, picks: held } : { body }),
        );
      } catch {
        // Storage full or unavailable — the draft simply does not persist.
      }
    },

    async clear(channelId) {
      const key = keyFor(channelId);
      if (!key || !scope) return;
      try {
        await storage.removeItem(key);
        // And the words-only one, in case this follows a send made before
        // the first `load` here had taken it: it would come back as a draft.
        await storage.removeItem(wordsOnlyDraftKey(scope, channelId));
      } catch {
        // Same degradation as `save`.
      }
    },
  };
}
/**
 * One store per member per process.
 *
 * Drafts have no serialization chain to protect, so this is purely about
 * identity: `use-chat-channel.ts` keys its draft-restore effect on the store,
 * and a fresh object each render would tear that effect down and re-run it —
 * the restore that follows would overwrite whatever was typed inside the
 * 400ms save debounce.
 */
const stores = new Map<string, DraftStore>();

/** Inert rather than throwing: a draft that does not persist loses at most the
 * keystrokes since the last save, and the composer keeps its in-memory value. */
const INERT_DRAFTS: DraftStore = {
  load: () => Promise.resolve(NO_DRAFT),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

export function getDraftStore(scope: ChatScope | null): DraftStore {
  if (!scope) return INERT_DRAFTS;
  let store = stores.get(scope.userId);
  if (!store) {
    store = createAsyncStorageDraftStore(scope);
    stores.set(scope.userId, store);
  }
  return store;
}
