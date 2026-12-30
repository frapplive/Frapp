/**
 * `OutboxStore` for React Native, backed by AsyncStorage.
 *
 * This is the one chat-core port with **no default implementation**, on
 * purpose: "silently dropping queued sends is exactly the failure it exists to
 * prevent" (`packages/chat-core/src/adapters.ts`), so a missing outbox is a
 * compile error rather than a no-op. Web supplies a Dexie/IndexedDB store
 * (`apps/web/lib/chat/offline-queue.ts`); this is the mobile equivalent.
 *
 * The whole queue lives under a single key as a JSON array. That is the right
 * shape here — the outbox holds messages composed while offline, so it is small
 * and read whole by `listQueued`, and one key makes each mutation a single
 * atomic write. Drafts live under their own per-channel keys because
 * `clearDraft` is the only operation that touches them.
 *
 * AsyncStorage offers no compare-and-swap, so two read-modify-write cycles at
 * once would lose an update. `createOutbox` runs one use after another, which
 * holds **per outbox, not per storage key**, so {@link getOutboxStore} opens
 * one for each key.
 *
 * ## A full phone
 *
 * `createOutbox` holds what the phone won't save. This file only has to answer
 * with what was saved, and AsyncStorage doesn't: after a refused write iOS goes
 * on answering with the new value until the app closes, because its copy in
 * memory changes before the file does (`RNCAsyncStorage.mm`). So the queue is
 * read from AsyncStorage once, and from what was last saved after that.
 *
 * ## Every key carries the member who wrote it (#2228)
 *
 * Until #2228 the queue lived at one process-wide `chat:outbox:v1` and drafts
 * at `chat:draft:<channelId>`, neither recording who wrote them, and nothing
 * cleared them at the account boundary. On a shared or handed-over phone that
 * is a cross-account authorship bug: A composes offline and signs out with rows
 * still queued, B signs in, the boot `flushOutbox` reads the same global key,
 * and A's rows POST under B's bearer token. `client_message_id` dedupe does not
 * help — it is the same row being sent for the first time, by the wrong person.
 * B's composer also opened showing A's draft text.
 *
 * The fix mirrors web's #2226: **keying is the security boundary, not the
 * wipe** (`spec/ui/resilience/caching.md`). AsyncStorage has no compound keys,
 * so the scope is spelled into the key string. A store bound to B has no key
 * under which it can read, flush, dequeue, mark-failed or requeue a row A
 * wrote — it is not filtered out, it is unreachable.
 *
 * Deliberately *not* a wipe on identity change: a queued row is a message the
 * member composed and has not sent, so deleting it on sign-out is precisely
 * what `spec/ui/resilience/principles.md` §5 forbids. Scoped keys are what make
 * keeping it safe — A's unsent work waits for A's next sign-in on this device
 * and is unreadable by anyone else meanwhile.
 *
 * The key carries the member and **not** the chapter, unlike web's. `chat-scope.ts`
 * has that argument in full; the short version is that mobile's chapter comes
 * from a claim the rest of the stack treats as optional, so keying on it would
 * turn a missing claim into a total send outage — and it would not buy the
 * cross-chapter protection anyway, because the chapter can move under an
 * in-flight flush.
 *
 * ## Pre-#2228 rows are left alone
 *
 * They are unreachable the moment these keys land, so nothing has to be deleted
 * for the boundary to hold. Deleting them would be the one thing §5 forbids —
 * they are composed-but-unsent messages, and on a *phone* (unlike a shared
 * browser) they were almost certainly written by the member still holding it.
 * So they are simply never read again. The versioned prefixes below
 * (`chat:v2:outbox:`, and the draft's, `chat:v3:draft:` since #6844) are
 * deliberately chosen not to nest under the old `chat:outbox:` / `chat:draft:`
 * namespaces, so a future sweep that wants them can match the old prefixes
 * without any risk of matching a live key. `chat:v2:draft:` is no longer
 * live: it is read once per channel and moved (`draft-store.ts`).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  OutboxDisk,
  OutboxRow,
  OutboxStore,
} from "@repo/chat-core/adapters";
import {
  createOutbox,
  openOutbox,
  type OutboxOptions,
} from "@repo/chat-core/outbox";
import { record } from "@repo/observability/identified-posthog";

import type { ChatScope } from "./chat-scope";

/**
 * Note the shape: `chat:v2:outbox:` rather than `chat:outbox:v2:`.
 *
 * The version segment leads so that neither live namespace is a suffix-extension
 * of a pre-#2228 one. `"chat:outbox:v2:…".startsWith("chat:outbox:")` would have
 * been true, which makes the obvious legacy-cleanup sweep — filter `getAllKeys`
 * by the old prefix — delete every live row instead.
 */
const OUTBOX_PREFIX = "chat:v2:outbox:";
/**
 * `v3` since #6844: a draft is a JSON record of its words and the `@` and `+`
 * picks in them, where `chat:v2:draft:` held the words as a bare string. A
 * new prefix rather than JSON under the old one, because a bare string and a
 * record can't be told apart for certain (a member may type `{"body":…}`),
 * and a build from before the change (an update rolled back) would show the
 * record as the member's draft. `draft-store.ts` reads a `v2` draft once, as
 * words with nothing picked, and removes it.
 */
const DRAFT_PREFIX = "chat:v3:draft:";
const WORDS_ONLY_DRAFT_PREFIX = "chat:v2:draft:";

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem" | "removeItem">;

/** The single key this member's queue lives under. */
export function outboxKey(scope: ChatScope): string {
  return `${OUTBOX_PREFIX}${scope.userId}`;
}

/**
 * The key one channel's draft lives under for this member.
 *
 * Shared with `draft-store.ts`, which writes the key this store's `clearDraft`
 * removes. If the two ever disagree, a sent message leaves its draft behind and
 * the composer refills with text the member already sent — so they derive it
 * from one function rather than two matching string literals.
 */
export function draftKey(scope: ChatScope, channelId: string): string {
  return `${DRAFT_PREFIX}${scope.userId}:${channelId}`;
}

/**
 * Where the same draft lived as words alone, before #6844. Read once by
 * `draft-store.ts` and removed; nothing writes it.
 */
export function wordsOnlyDraftKey(scope: ChatScope, channelId: string): string {
  return `${WORDS_ONLY_DRAFT_PREFIX}${scope.userId}:${channelId}`;
}

/**
 * Thrown by `enqueue` when there is no member to key the row to.
 *
 * The message is member-facing on purpose: `use-chat-channel.ts` renders
 * `error.message` straight into the composer hint, because mobile has no toast.
 * The diagnostic belongs here in the comment rather than in the string — this
 * can only happen when nobody is, or has been, signed in during this process,
 * which for a chat surface means the session went away underneath it.
 *
 * Failing loudly is still the point. Returning a row that was never written
 * reports a queued message to `sendMessage` that does not exist, which is the
 * silent loss the outbox exists to prevent — so this surfaces as a failed send
 * the member can see and retry once signed in again.
 */
export class UnscopedOutboxError extends Error {
  constructor() {
    super("You're signed out. Sign in again to send this message.");
    this.name = "UnscopedOutboxError";
  }
}

/**
 * The store handed out when there is no member.
 *
 * One object stating the unscoped semantics once, so every method in the real
 * factory below may assume a scope is present. Web reached the same shape from
 * the same pressure (`offline-queue.ts`'s `INERT_OUTBOX`): scattering a
 * `if (!scope)` branch through six methods is how the seventh gets forgotten,
 * and a missed guard there builds a key like `chat:v2:outbox:undefined` — one
 * shared bucket every unscoped device reads and writes, which is #2228 exactly.
 */
const INERT_OUTBOX: OutboxStore = {
  enqueue: () => Promise.reject(new UnscopedOutboxError()),
  dequeue: () => Promise.resolve(),
  requeue: () => Promise.resolve(),
  markFailed: () => Promise.resolve(),
  bumpAttempt: () => Promise.resolve(),
  get: () => Promise.resolve(undefined),
  listQueued: () => Promise.resolve([]),
  listForChannel: () => Promise.resolve([]),
  clearDraft: () => Promise.resolve(),
};

function asyncStorageDisk(scope: ChatScope, storage: Storage): OutboxDisk {
  const key = outboxKey(scope);
  let saved: OutboxRow[] | null = null;

  /** Rejects when AsyncStorage can't be read, so nothing is saved over it. */
  async function read(): Promise<OutboxRow[]> {
    if (saved) return saved;
    const raw = await storage.getItem(key);
    let rows: unknown;
    try {
      rows = JSON.parse(raw ?? "[]");
    } catch {
      // A corrupt payload must not wedge the send path permanently. Treating it
      // as empty loses the queue, but the alternative is every send throwing
      // forever with no way back.
    }
    saved = Array.isArray(rows) ? (rows as OutboxRow[]) : [];
    return saved;
  }

  async function save(rows: OutboxRow[]): Promise<void> {
    await storage.setItem(key, JSON.stringify(rows));
    saved = rows;
  }

  /** None, when AsyncStorage can't be read. */
  const list = async (wanted: (row: OutboxRow) => boolean) =>
    (await read().catch(() => [])).filter(wanted);

  return {
    async put(row) {
      const rows = [...(await read())];
      // `client_message_id` is the server's idempotency key, so the same id
      // replaces rather than duplicates.
      const at = rows.findIndex(({ clientId }) => clientId === row.clientId);
      if (at < 0) rows.push(row);
      else rows[at] = row;
      await save(rows);
    },
    async remove(clientId) {
      const rows = await read();
      await save(rows.filter((row) => row.clientId !== clientId));
    },
    async get(clientId) {
      return (await read()).find((row) => row.clientId === clientId);
    },
    listQueued: () => list((row) => row.status === "queued"),
    listForChannel: (channelId) => list((row) => row.channelId === channelId),
    async clearDraft(channelId) {
      try {
        await storage.removeItem(draftKey(scope, channelId));
      } catch {
        // A stale draft is a cosmetic problem; it must not fail the send that
        // triggered the clear.
      }
    },
  };
}

export function createAsyncStorageOutboxStore(
  scope: ChatScope | null,
  storage: Storage = AsyncStorage,
  options?: OutboxOptions,
): OutboxStore {
  return scope
    ? createOutbox(asyncStorageDisk(scope, storage), options)
    : INERT_OUTBOX;
}

/**
 * One outbox per member per process.
 *
 * Two things depend on this rather than on a `useMemo`, which React may drop:
 * the outbox's own guarantees (`openOutbox`), and its *identity*.
 * `ChatActionContext` holds it, and `use-chat-channel.ts` keys effects on that
 * context, so one rebuilt on every render would churn them.
 */
export function getOutboxStore(scope: ChatScope | null): OutboxStore {
  if (!scope) return INERT_OUTBOX;
  return openOutbox(outboxKey(scope), () =>
    createAsyncStorageOutboxStore(scope, AsyncStorage, {
      onUnsaved: (change) => record("message-unsaved", { change }),
    }),
  );
}
