import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { nextUploadProgress } from "@repo/chat-core/attachments";
import type { AttachmentPickResult, UploadProgress } from "./attachment-upload";

/**
 * How many photo uploads run at once: enough to fill LTE, few enough to
 * finish in order. In each conversation, not across them: uploads stalled in
 * one the member left can't hold up the one now open.
 */
const PHOTO_UPLOAD_CONCURRENCY = 3;

/** A photo just picked, with the upload that turns it into a claim. */
export interface NewStagedPhoto {
  previewUri: string;
  width: number | null;
  height: number | null;
  /**
   * Never rejects (`uploadChatPhoto`); `cancelled` reads as failed. Tells
   * `onProgress` how much has gone up as it goes. `signal` aborts when the
   * photo is removed or everything waiting is dropped, so a link still
   * waiting out the upload limit stops asking (#8530).
   */
  upload: (
    onProgress: UploadProgress,
    signal: AbortSignal,
  ) => Promise<AttachmentPickResult>;
  /** Called if the photo is dropped before it is in. */
  cancel?: () => void;
}

/**
 * A photo waiting in the composer for the next send (#8179). It goes up as
 * soon as it is picked, and Send waits until every one is `ready`: a
 * message never leaves before its photos.
 */
export interface StagedPhoto {
  key: string;
  previewUri: string;
  width: number | null;
  height: number | null;
  status: "uploading" | "ready" | "failed";
  /** How much has gone up, from 0 to 1: the ring over the photo. */
  progress: number;
  attachment: OutboxAttachment | null;
  /** Why it failed, in a sentence, while it is `failed`. */
  reason: string | null;
  /** It failed, and trying again can work; false when it was refused (#8544). */
  retryable: boolean;
}

interface PhotoJob {
  scope: string;
  upload: NewStagedPhoto["upload"];
  cancel?: NewStagedPhoto["cancel"];
  /** Stops the running attempt and gives its slot back: set once it starts. */
  stop?: () => void;
}

/*
 * What waits, per member and conversation, for as long as the app runs
 * (#8182). Held outside React, as web's `staged-files.ts` is, because leaving
 * a conversation unmounts its screen: its photos are still there on the way
 * back, beside the draft, and an upload still on its way lands where it was
 * started.
 *
 * - The key carries the member (`stagedPhotosScope`), as a draft's does, so
 *   one member's photos can't be reached by another on the same phone.
 * - Signing out, changing account and changing chapter drop everything and
 *   stop its uploads (`dropAllStagedPhotos`, from `FrappProvider`, beside the
 *   kept form drafts): the API refuses a link asked for under another
 *   sign-in or chapter. A file already on its way finishes and lands nowhere.
 * - A photo is held as its file's address and, once in, its claim; never its
 *   bytes. Its upload is let go as soon as it is in.
 */
const NONE: StagedPhoto[] = [];
const waiting = new Map<string, StagedPhoto[]>();
/** The uploads not yet in: going up, waiting for a slot, or failed. */
const jobs = new Map<string, PhotoJob>();
/** Attempts waiting for a slot in their conversation, in the order picked. */
const queue = new Map<string, (() => void)[]>();
const running = new Map<string, number>();
/** Conversations whose picked photos are still on their way to the box. */
const picking = new Map<string, object>();
let photoKeySeq = 0;
/** Bumped by a drop of everything, so a pick opened before it can't land after. */
let era = 0;

/** Hears which conversation's photos changed; `null` when all were dropped. */
type Listener = (scope: string | null) => void;
const listeners = new Set<Listener>();

function emit(scope: string | null): void {
  for (const listener of [...listeners]) listener(scope);
}

export function subscribeStagedPhotos(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Where a conversation's (or a thread's) photos wait for one member. */
export function stagedPhotosScope(
  userId: string,
  conversation: string,
): string {
  return `${userId}|${conversation}`;
}

export function stagedPhotosIn(scope: string | null): StagedPhoto[] {
  return (scope && waiting.get(scope)) || NONE;
}

/** Every photo waiting anywhere, of every conversation. */
export function allStagedPhotos(): StagedPhoto[] {
  return [...waiting.values()].flat();
}

/** Whether a pick's photos are still on their way to this conversation. */
export function isPickingPhotos(scope: string | null): boolean {
  return scope !== null && picking.has(scope);
}

/**
 * Holds a place for a pick's photos until the answer is called. Here, not in
 * the screen, so a member who leaves while the library is still copying and
 * comes back finds Send still waiting for them.
 */
export function beginPhotoPick(scope: string | null): () => void {
  if (!scope) return () => {};
  const pick = {};
  picking.set(scope, pick);
  emit(scope);
  return () => {
    if (picking.get(scope) !== pick) return;
    picking.delete(scope);
    emit(scope);
  };
}

export function stagedPhotosEra(): number {
  return era;
}

function change(
  scope: string,
  next: (photos: StagedPhoto[]) => StagedPhoto[],
): void {
  const photos = next(stagedPhotosIn(scope));
  if (photos.length === 0) waiting.delete(scope);
  else waiting.set(scope, photos);
  emit(scope);
}

function patch(scope: string, key: string, now: Partial<StagedPhoto>): void {
  change(scope, (photos) =>
    photos.map((photo) => (photo.key === key ? { ...photo, ...now } : photo)),
  );
}

function pump(scope: string): void {
  const next = queue.get(scope) ?? [];
  while (
    (running.get(scope) ?? 0) < PHOTO_UPLOAD_CONCURRENCY &&
    next.length > 0
  ) {
    next.shift()!();
  }
  if (next.length === 0) queue.delete(scope);
}

/** Takes one of the conversation's slots; the answer gives it back, once. */
function takeSlot(scope: string): () => void {
  let held = true;
  running.set(scope, (running.get(scope) ?? 0) + 1);
  return () => {
    if (!held) return;
    held = false;
    const left = (running.get(scope) ?? 1) - 1;
    if (left > 0) running.set(scope, left);
    else running.delete(scope);
    pump(scope);
  };
}

/** Queues one attempt. A job replaced or dropped meanwhile is skipped. */
function start(key: string, job: PhotoJob): void {
  jobs.set(key, job);
  const { scope } = job;
  const current = () => jobs.get(key) === job;
  const attempt = () => {
    if (!current()) return;
    const freeSlot = takeSlot(scope);
    const controller = new AbortController();
    job.stop = () => {
      controller.abort();
      freeSlot();
    };
    let shown = 0;
    void job
      .upload((sent) => {
        if (!current()) return;
        const now = nextUploadProgress(shown, sent);
        if (now === null) return;
        shown = now;
        patch(scope, key, { progress: now });
      }, controller.signal)
      .then((result) => {
        if (!current()) return;
        if (result.status === "attached") {
          jobs.delete(key);
          patch(scope, key, {
            status: "ready",
            progress: 1,
            attachment: result.attachment,
            reason: null,
            retryable: false,
          });
        } else {
          patch(scope, key, {
            status: "failed",
            reason: result.status === "refused" ? result.reason : null,
            retryable: result.status === "cancelled" || result.retryable,
          });
        }
      })
      .finally(freeSlot);
  };
  queue.set(scope, [...(queue.get(scope) ?? []), attempt]);
  pump(scope);
}

/**
 * Drops a job so a queued one never starts, and stops one on its way (#8530).
 * Its slot goes to the next at once: a PUT under way isn't stopped, and one
 * that never answers must not hold the slot for as long as the app runs.
 */
function dropJob(key: string): void {
  const job = jobs.get(key);
  if (!job) return;
  jobs.delete(key);
  job.stop?.();
  job.cancel?.();
}

/**
 * Stages picked photos and starts them going up. `since` is the era the
 * composer drew under: a pick that lands after everything was dropped (its
 * member signed out while the library was still copying) is let go.
 */
export function stagePhotos(
  scope: string | null,
  picked: readonly NewStagedPhoto[],
  since: number,
): void {
  if (!scope || since !== era) {
    for (const photo of picked) photo.cancel?.();
    return;
  }
  const staged = picked.map<StagedPhoto>((photo) => ({
    key: `photo-${++photoKeySeq}`,
    previewUri: photo.previewUri,
    width: photo.width,
    height: photo.height,
    status: "uploading",
    progress: 0,
    attachment: null,
    reason: null,
    retryable: false,
  }));
  change(scope, (photos) => [...photos, ...staged]);
  staged.forEach(({ key }, index) => {
    const { upload, cancel } = picked[index]!;
    start(key, { scope, upload, cancel });
  });
}

export function removeStagedPhotos(keys: readonly string[]): void {
  for (const key of keys) dropJob(key);
  for (const [scope, photos] of [...waiting]) {
    if (!photos.some(({ key }) => keys.includes(key))) continue;
    change(scope, (now) => now.filter(({ key }) => !keys.includes(key)));
  }
}

/** Tries a photo that didn't upload again, wherever the member now is. */
export function retryStagedPhoto(key: string): void {
  const job = jobs.get(key);
  if (!job) return;
  const { scope } = job;
  const photo = stagedPhotosIn(scope).find((one) => one.key === key);
  if (photo?.status !== "failed") return;
  patch(scope, key, {
    status: "uploading",
    progress: 0,
    reason: null,
    retryable: false,
  });
  start(key, { scope, upload: job.upload, cancel: job.cancel });
}

/** Takes the photos already in off the row, for a send that carries them. */
export function takeReadyPhotos(
  scope: string,
): (StagedPhoto & { attachment: OutboxAttachment })[] {
  const ready = stagedPhotosIn(scope).filter(
    (photo): photo is StagedPhoto & { attachment: OutboxAttachment } =>
      photo.status === "ready" && photo.attachment !== null,
  );
  if (ready.length > 0) {
    removeStagedPhotos(ready.map(({ key }) => key));
  }
  return ready;
}

/**
 * Puts back photos a send took and couldn't queue, ahead of any picked since.
 * Not across a drop of everything: the member who sent them may be gone.
 */
export function putBackPhotos(
  scope: string | null,
  taken: readonly StagedPhoto[],
  since: number,
): void {
  if (!scope || since !== era || taken.length === 0) return;
  change(scope, (photos) => [...taken, ...photos]);
}

/** Lets go of everything waiting anywhere, and stops what is going up. */
export function dropAllStagedPhotos(): void {
  era += 1;
  waiting.clear();
  picking.clear();
  // First, so a slot freed below starts nothing.
  queue.clear();
  for (const key of [...jobs.keys()]) dropJob(key);
  emit(null);
}
