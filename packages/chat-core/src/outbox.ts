/**
 * The outbox both apps send through: what a queued message goes through, over
 * the device's own storage ({@link OutboxDisk}: IndexedDB on web, AsyncStorage
 * on the phone).
 *
 * ## When the device can't save
 *
 * A full phone or browser refuses every write. What it refused is held here in
 * memory, over whatever older copy the device still has, and each later use of
 * the outbox tries to save it again. It is lost when the app closes, so
 * `enqueue` says when a message has no copy on the device at all, and
 * `sendMessage` never lets such a message wait without a word.
 *
 * ## When the files go with the page
 *
 * A browser can't save a picked file, so a tab closed on a message whose files
 * were going up leaves its words alone ({@link OutboxDisk.filesHere}). Those
 * come back as a message that failed for good, to copy out or discard. One
 * another tab is still sending is that tab's, and isn't listed here.
 */
import type {
  EnqueuedRow,
  NewOutboxRow,
  OutboxDisk,
  OutboxRow,
  OutboxStore,
} from "./adapters";

/** What a message reads once the tab that had its files has closed. */
export const OUTBOX_FILES_GONE_COPY =
  "Not sent. Frapp closed before its files were up.";

/**
 * What the device wouldn't save: a message it has no copy of, a change to one
 * it has, or the removal of one, which it then still has.
 */
type UnsavedChange = "new" | "update" | "removal";

export interface OutboxOptions {
  now?: () => number;
  /** Told when a message's change is first refused, not at each later try. */
  onUnsaved?: (change: UnsavedChange) => void;
}

interface Held {
  /** The message as it now is, or `null` once it is gone. */
  row: OutboxRow | null;
  /** Whether the device has an older copy, which a restart would bring back. */
  copy: boolean;
}

export function createOutbox(
  disk: OutboxDisk,
  { now = Date.now, onUnsaved }: OutboxOptions = {},
): OutboxStore {
  const held = new Map<string, Held>();
  let last: Promise<unknown> = Promise.resolve();
  const { filesHere } = disk;
  /** The messages whose files this page has. */
  const ours = new Set<string>();
  const holdFiles = (row: OutboxRow): void => {
    if (!row.files || ours.has(row.clientId)) return;
    ours.add(row.clientId);
    filesHere?.hold(row.clientId);
  };
  const letFilesGo = (clientId: string): void => {
    if (ours.delete(clientId)) filesHere?.letGo(clientId);
  };
  /** A saved message as this page can use it: see the file's header. */
  const asFound = async (row: OutboxRow): Promise<OutboxRow | undefined> => {
    if (!filesHere || !row.files || ours.has(row.clientId)) return row;
    if (await filesHere.elsewhere(row.clientId)) return undefined;
    return {
      ...row,
      status: "failed",
      final: true,
      lastError: OUTBOX_FILES_GONE_COPY,
    };
  };

  async function saveHeld(): Promise<void> {
    for (const [clientId, { row }] of held) {
      try {
        await (row ? disk.put(row) : disk.remove(clientId));
        held.delete(clientId);
      } catch {
        // Still held, for the next use to try.
      }
    }
  }

  /**
   * One use of the outbox after another. A change is a read and then a write,
   * and the flush and a member's own send can overlap.
   */
  function inTurn<T>(use: () => Promise<T>): Promise<T> {
    const turn = last.then(saveHeld).then(use);
    last = turn.catch(() => undefined);
    return turn;
  }

  /** Answers why the device has no copy of the message, if it has none. */
  async function save(row: OutboxRow): Promise<{ saveError?: unknown }> {
    const before = held.get(row.clientId);
    try {
      await disk.put(row);
      held.delete(row.clientId);
      return {};
    } catch (saveError) {
      const copy = before
        ? before.copy
        : (await disk.get(row.clientId).catch(() => undefined)) !== undefined;
      held.set(row.clientId, { row, copy });
      if (!before) onUnsaved?.(copy ? "update" : "new");
      return copy ? {} : { saveError };
    }
  }

  /** Does nothing to a message that is gone, or that can't be read. */
  function change(
    clientId: string,
    changed: (row: OutboxRow) => OutboxRow,
  ): Promise<void> {
    return inTurn(async () => {
      const kept = held.get(clientId);
      const row = kept
        ? kept.row
        : await disk.get(clientId).catch(() => undefined);
      if (row) await save(changed(row));
    });
  }

  /**
   * Oldest first, so a flush sends messages in the order they were written.
   * What is held still counts on a device whose storage can't be read.
   */
  function list(
    read: () => Promise<OutboxRow[]>,
    wanted: (row: OutboxRow) => boolean,
  ): Promise<OutboxRow[]> {
    return inTurn(async () => {
      const found = (await read().catch(() => [])).filter(
        (row) => !held.has(row.clientId),
      );
      const saved = (await Promise.all(found.map(asFound))).filter(
        (row) => row !== undefined,
      );
      const unsaved = [...held.values()].flatMap(({ row }) =>
        row && wanted(row) ? [row] : [],
      );
      return [...saved, ...unsaved].sort((a, b) => a.queuedAt - b.queuedAt);
    });
  }

  return {
    enqueue: (row: NewOutboxRow): Promise<EnqueuedRow> =>
      inTurn(async () => {
        const full: OutboxRow = {
          ...row,
          // After the spread: the caller may pass any of these as `undefined`.
          attempts: row.attempts ?? 0,
          status: row.status ?? "queued",
          queuedAt: row.queuedAt ?? now(),
        };
        if (full.files) holdFiles(full);
        else letFilesGo(full.clientId);
        return { ...full, ...(await save(full)) };
      }),

    dequeue: (clientId) =>
      inTurn(async () => {
        letFilesGo(clientId);
        const before = held.get(clientId);
        try {
          await disk.remove(clientId);
          held.delete(clientId);
        } catch (error) {
          if (before && !before.copy) {
            held.delete(clientId);
            return;
          }
          held.set(clientId, { row: null, copy: true });
          if (before?.row !== null) onUnsaved?.("removal");
          throw error;
        }
      }),

    requeue: (clientId) =>
      change(clientId, (row) => ({
        ...row,
        status: row.files ? "waiting" : "queued",
        lastError: undefined,
        final: undefined,
      })),

    fileIn: (clientId, index, attachment) =>
      change(clientId, (row) => ({
        ...row,
        files: row.files?.map((file, at) =>
          at === index ? { ...file, attachment } : file,
        ),
      })),

    markFailed: (clientId, error, options) =>
      change(clientId, (row) => ({
        ...row,
        status: "failed",
        attempts: row.attempts + 1,
        lastError: error,
        final: options?.final === true ? true : undefined,
      })),

    bumpAttempt: (clientId, error) =>
      change(clientId, (row) => ({
        ...row,
        attempts: row.attempts + 1,
        lastError: error,
      })),

    get: (clientId) =>
      inTurn(async () => {
        const kept = held.get(clientId);
        if (kept) return kept.row ?? undefined;
        const saved = await disk.get(clientId);
        return saved && asFound(saved);
      }),

    listQueued: () =>
      list(
        () => disk.listQueued(),
        (row) => row.status === "queued",
      ),

    listForChannel: (channelId) =>
      list(
        () => disk.listForChannel(channelId),
        (row) => row.channelId === channelId,
      ),

    letFilesGo: (clientId) => inTurn(async () => letFilesGo(clientId)),

    listWithFiles: () =>
      list(
        () => disk.listWithFiles(),
        (row) => !!row.files,
      ),

    clearDraft: (channelId) => disk.clearDraft(channelId),
  };
}

/**
 * The outbox for when nobody is signed in: it has nothing, and refuses a new
 * message with `refusal` rather than answer as if it had kept it.
 */
export function outboxOfNobody(refusal: () => Error): OutboxStore {
  const nothing = () => Promise.resolve();
  return {
    enqueue: () => Promise.reject(refusal()),
    dequeue: nothing,
    requeue: nothing,
    fileIn: nothing,
    letFilesGo: nothing,
    markFailed: nothing,
    bumpAttempt: nothing,
    get: () => Promise.resolve(undefined),
    listQueued: () => Promise.resolve([]),
    listForChannel: () => Promise.resolve([]),
    listWithFiles: () => Promise.resolve([]),
    clearDraft: nothing,
  };
}

const opened = new Map<string, OutboxStore>();

/**
 * The one outbox over `key` for as long as the app runs. A second one over the
 * same storage would not know what the first holds in memory, nor wait its turn.
 */
export function openOutbox(
  key: string,
  create: () => OutboxStore,
): OutboxStore {
  let outbox = opened.get(key);
  if (!outbox) {
    outbox = create();
    opened.set(key, outbox);
  }
  return outbox;
}

/** Module state outlives a test. */
export function closeOutboxesForTests(): void {
  opened.clear();
}
