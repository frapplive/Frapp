import type { MentionPick, MentionRolePick } from "@repo/validation";
import type { OutgoingGif } from "./types";

/**
 * The platform ports for `@repo/chat-core`.
 *
 * The chat hot path runs on web today and React Native next (#937), so every
 * place it used to reach for a browser global goes through one of these
 * interfaces instead. Web wiring mostly leans on the browser defaults below;
 * mobile injects its own implementations (AsyncStorage/MMKV behind
 * `KeyValueStore`, NetInfo behind `NetworkState`, a SQLite- or
 * AsyncStorage-backed `OutboxStore`).
 *
 * `OutboxStore` has no default on purpose: persistence is the one port with
 * real platform machinery behind it (Dexie/IndexedDB on web — see
 * `apps/web/lib/chat/offline-queue.ts`), and silently dropping queued sends is
 * exactly the failure it exists to prevent, so constructing a
 * `ChatActionContext` without one is a compile error rather than a no-op.
 */

/** Small synchronous string store — `localStorage`-shaped. */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** Connectivity signal. "Unknown" counts as online. */
export interface NetworkState {
  isOffline(): boolean;
  /**
   * Fires on connectivity flips — `online === true` means the platform came
   * back online. Returns an unsubscribe.
   */
  subscribe(onChange: (online: boolean) => void): () => void;
}

/** `waiting`: some of its files are still to go up, so no flush may send it. */
type OutboxStatus = "waiting" | "queued" | "failed";

/** An uploaded file waiting to be attached to a queued message. */
export interface OutboxAttachment {
  storagePath: string;
  filename: string;
  contentType: string;
  byteSize?: number | null;
  /**
   * A photo's pixel size, ThumbHash and preview copy (2026-11-07): what a
   * reader draws before the photo itself loads. All optional, so an outbox row
   * an older build queued still flushes.
   */
  width?: number | null;
  height?: number | null;
  thumbhash?: string | null;
  previewStoragePath?: string | null;
  /** A video's length in whole seconds (#3478). */
  durationSeconds?: number | null;
}

/**
 * A staged file as `POST /v1/channels/{id}/messages` and
 * `POST /v1/scheduled-messages` take it (`MessageAttachmentDto`): the one
 * shape for a send now and a send later (#4971).
 */
export function attachmentRequestBody(attachment: OutboxAttachment) {
  return {
    storage_path: attachment.storagePath,
    filename: attachment.filename,
    content_type: attachment.contentType,
    byte_size: attachment.byteSize ?? undefined,
    width: attachment.width ?? undefined,
    height: attachment.height ?? undefined,
    thumbhash: attachment.thumbhash ?? undefined,
    preview_storage_path: attachment.previewStoragePath ?? undefined,
    duration_seconds: attachment.durationSeconds ?? undefined,
  };
}

/** One file of a message whose files aren't all up (#9543). */
export interface OutboxFile {
  /** The claim the send carries, once the bucket has the file. */
  attachment: OutboxAttachment | null;
  /**
   * What the app needs to draw it and send it up again after a restart, as
   * JSON. Only the phone has any: a browser can't keep a picked file.
   */
  local?: Record<string, unknown> | null;
}

export interface OutboxRow {
  clientId: string;
  channelId: string;
  /** Plain-text message content sent on the wire. */
  body: string;
  /**
   * Persisted message intent so a flushed retry reconstructs the *full*
   * payload — not just the body. Optional for forward-compat with rows
   * written by older clients.
   */
  kind?: string;
  payload?: Record<string, unknown> | null;
  replyToId?: string | null;
  /**
   * Attachments already uploaded to storage and waiting to be claimed by this
   * message. Part of the persisted intent for the same reason `kind` and
   * `payload` are: the bytes are in the bucket the moment the picker resolves,
   * so a send that flushes from the queue without them would leave an orphaned
   * object and a message that has lost its file.
   */
  attachments?: OutboxAttachment[] | null;
  /**
   * Its files, in order, from Send until every one is in: the message goes
   * then, with `attachments` in their place. Whoever holds the message has to
   * see them up first (`sending-files.ts`), so nothing else may send it.
   */
  files?: OutboxFile[] | null;
  /**
   * The chapter open when it was sent, where the outbox doesn't say (the
   * phone's): a file's upload link is asked for under it. Only with `files`.
   */
  chapterId?: string | null;
  /** The GIF this message is (#4631); optional, for rows older builds queued. */
  gif?: OutgoingGif | null;
  /**
   * The members the `@` picker wrote into `body` (#3835), so a flushed send
   * reads its mentions as the live one would have. Optional, for rows older
   * builds queued, which resolve by name.
   */
  mentionPicks?: MentionPick[] | null;
  /** The roles the `@` picker wrote into `body` (#7614). Optional, as above. */
  rolePicks?: MentionRolePick[] | null;
  attempts: number;
  queuedAt: number;
  status: OutboxStatus;
  lastError?: string;
  /**
   * A failed row the server refused because its module is off (#5448), so a
   * reload restores it with Discard and no Retry.
   */
  final?: boolean;
}

/** `enqueue`'s input: a row minus the bookkeeping fields the store fills in. */
export type NewOutboxRow = Omit<OutboxRow, "attempts" | "status" | "queuedAt"> &
  Partial<Pick<OutboxRow, "attempts" | "status" | "queuedAt">>;

/** A row as `enqueue` took it. */
export interface EnqueuedRow extends OutboxRow {
  /**
   * Why the device has no copy of the message, such as a full phone. The
   * outbox then holds it in memory, and it is lost when the app closes.
   */
  saveError?: unknown;
}

/**
 * Durable queue for messages composed while offline or mid-failure, plus the
 * one draft operation that sits on the send hot path. `createOutbox`
 * (`outbox.ts`) makes one over each app's storage.
 */
export interface OutboxStore {
  /**
   * Rejects, and holds nothing, only when there is nobody to keep the message
   * for. What the device can't save is held all the same (`saveError`).
   */
  enqueue(row: NewOutboxRow): Promise<EnqueuedRow>;
  /**
   * Rejects when the device can't remove its copy. The message is gone until
   * the app closes; after that the copy is back.
   */
  dequeue(clientId: string): Promise<void>;
  /** Back to waiting for its try, or for its files when some aren't up. */
  requeue(clientId: string): Promise<void>;
  /** One of a waiting message's files is in. */
  fileIn(
    clientId: string,
    index: number,
    attachment: OutboxAttachment,
  ): Promise<void>;
  /**
   * This page no longer has a message's files, though it may still be sent:
   * its member signed out, or their chapter isn't the one open.
   */
  letFilesGo(clientId: string): Promise<void>;
  /** `final`: refused because its module is off, so only Discard (#5448). */
  markFailed(
    clientId: string,
    error: string,
    options?: { final?: boolean },
  ): Promise<void>;
  bumpAttempt(clientId: string, error: string): Promise<void>;
  /** One message, for its Retry and Discard. */
  get(clientId: string): Promise<OutboxRow | undefined>;
  /** All queued rows ordered FIFO — drives the in-order flush loop. */
  listQueued(): Promise<OutboxRow[]>;
  /**
   * All outbox rows for a channel (waiting, queued and failed), used on boot
   * to hydrate the cache.
   */
  listForChannel(channelId: string): Promise<OutboxRow[]>;
  /** The messages whose files aren't all up, waiting or failed. */
  listWithFiles(): Promise<OutboxRow[]>;
  /**
   * Clears the composer draft for a channel. A drafts-table op rather than an
   * outbox one, but it sits on the send hot path — `sendMessage` clears the
   * draft once the outbox has the message, which also covers slash-command
   * dispatch — so it rides on this port instead of forcing a second one.
   */
  clearDraft(channelId: string): Promise<void>;
}

/**
 * Where a device keeps its outbox, for `createOutbox`. A write rejects when it
 * isn't saved, and a read answers with what is saved, never with a write that
 * was refused.
 */
export interface OutboxDisk extends Pick<
  OutboxStore,
  "get" | "listQueued" | "listForChannel" | "listWithFiles" | "clearDraft"
> {
  /**
   * Given where a picked file goes with the page that picked it: web, whose
   * tabs also share one outbox. Each says which messages' files it has, so
   * one left by a closed tab is told from one another tab is sending.
   */
  filesHere?: {
    /** This page has the message's files, until `letGo` or it closes. */
    hold(clientId: string): void;
    letGo(clientId: string): void;
    /** Whether another page that is still open has them. */
    elsewhere(clientId: string): Promise<boolean>;
  };
  /** Adds the row, or replaces the one with its `clientId`. */
  put(row: OutboxRow): Promise<void>;
  /**
   * Asked of a row whose `put` was refused too. iOS keeps a refused write in
   * memory and saves it with whatever it saves next (`RNCAsyncStorage.mm`), so
   * only writing the queue again without the row takes it out.
   */
  remove(clientId: string): Promise<void>;
}

/**
 * `KeyValueStore` over `window.localStorage`, degrading silently where it is
 * unavailable (SSR, private mode) — the exact semantics the realtime manager
 * had inline before the extraction.
 */
export const browserKeyValueStore: KeyValueStore = {
  get(key) {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // localStorage unavailable (e.g. private mode) — degrade silently.
    }
  },
  remove(key) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Same degradation as `set`.
    }
  },
};

/** `NetworkState` over `navigator.onLine` and window online/offline events. */
export const browserNetworkState: NetworkState = {
  isOffline() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  },
  subscribe(onChange) {
    if (typeof window === "undefined") return () => {};
    const handleOnline = () => onChange(true);
    const handleOffline = () => onChange(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  },
};
