import { useCallback, useEffect, useRef, useState } from "react";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { nextUploadProgress } from "@repo/chat-core/attachments";
import type { AttachmentPickResult, UploadProgress } from "./attachment-upload";

/** How many photo uploads run at once: enough to fill LTE, few enough to finish in order. */
const PHOTO_UPLOAD_CONCURRENCY = 3;

/** A photo just picked, with the upload that turns it into a claim. */
export interface NewStagedPhoto {
  previewUri: string;
  width: number | null;
  height: number | null;
  /**
   * Never rejects (`uploadChatPhoto`); `cancelled` reads as failed. Tells
   * `onProgress` how much has gone up as it goes. `signal` aborts when the
   * photo is removed or the composer moves on, so a link still waiting out
   * the upload limit stops asking (#8530).
   */
  upload: (
    onProgress: UploadProgress,
    signal: AbortSignal,
  ) => Promise<AttachmentPickResult>;
  /** Called once if the photo is removed or abandoned before it is sent. */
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
  upload: NewStagedPhoto["upload"];
  cancel?: NewStagedPhoto["cancel"];
  /** Which attempt this is: a queued attempt whose job was replaced or removed is skipped. */
  token: object;
  /** Stops the running attempt: set once it starts. */
  controller?: AbortController;
}

let photoKeySeq = 0;

/**
 * Staged photo upload queue shared by channel (`useChatChannel`) and thread
 * (`useThreadAttach`) composers. Runs up to three uploads at once, tracks
 * throttled progress for each tile's ring, supports per-photo retry/remove,
 * and drops pending work whenever `resetKey` changes.
 */
export function useStagedPhotos(
  resetKey: string | null,
  options?: {
    onMutate?: () => void;
    onRetry?: () => void;
  },
) {
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [trackedKey, setTrackedKey] = useState(resetKey);
  if (trackedKey !== resetKey) {
    setTrackedKey(resetKey);
    if (photos.length > 0) setPhotos([]);
  }

  const photoJobsRef = useRef(new Map<string, PhotoJob>());
  const photoQueueRef = useRef<(() => void)[]>([]);
  const photoRunningRef = useRef(0);
  const onMutateRef = useRef(options?.onMutate);
  const onRetryRef = useRef(options?.onRetry);
  useEffect(() => {
    onMutateRef.current = options?.onMutate;
    onRetryRef.current = options?.onRetry;
  }, [options?.onMutate, options?.onRetry]);

  // Drops jobs so queued ones never start, and stops in-flight ones, so
  // nothing removed keeps a place in the queue or asks for a link (#8530).
  const dropJobs = useCallback((keys: Iterable<string>) => {
    for (const key of [...keys]) {
      const job = photoJobsRef.current.get(key);
      job?.controller?.abort();
      job?.cancel?.();
      photoJobsRef.current.delete(key);
    }
  }, []);

  // Photos left in a composer are abandoned when switching channel/thread:
  // drop their jobs, so queued ones never start and in-flight ones land nowhere.
  useEffect(() => {
    dropJobs(photoJobsRef.current.keys());
  }, [resetKey, dropJobs]);

  const updatePhoto = useCallback(
    (key: string, patch: Partial<StagedPhoto>) => {
      setPhotos((current) =>
        current.map((photo) =>
          photo.key === key ? { ...photo, ...patch } : photo,
        ),
      );
    },
    [],
  );

  const pumpPhotoQueue = useCallback(() => {
    while (
      photoRunningRef.current < PHOTO_UPLOAD_CONCURRENCY &&
      photoQueueRef.current.length > 0
    ) {
      const next = photoQueueRef.current.shift()!;
      photoRunningRef.current += 1;
      next();
    }
  }, []);

  const startPhotoJob = useCallback(
    (
      key: string,
      upload: NewStagedPhoto["upload"],
      cancel?: NewStagedPhoto["cancel"],
    ) => {
      const token = {};
      photoQueueRef.current.push(() => {
        if (photoJobsRef.current.get(key)?.token !== token) {
          photoRunningRef.current -= 1;
          pumpPhotoQueue();
          return;
        }
        const controller = new AbortController();
        photoJobsRef.current.get(key)!.controller = controller;
        let shown = 0;
        const onProgress: UploadProgress = (sent) => {
          if (photoJobsRef.current.get(key)?.token !== token) return;
          const now = nextUploadProgress(shown, sent);
          if (now === null) return;
          shown = now;
          updatePhoto(key, { progress: now });
        };
        void upload(onProgress, controller.signal)
          .then((result) => {
            if (photoJobsRef.current.get(key)?.token !== token) return;
            if (result.status === "attached") {
              updatePhoto(key, {
                status: "ready",
                progress: 1,
                attachment: result.attachment,
                reason: null,
                retryable: false,
              });
            } else {
              updatePhoto(key, {
                status: "failed",
                reason: result.status === "refused" ? result.reason : null,
                retryable: result.status === "cancelled" || result.retryable,
              });
            }
          })
          .finally(() => {
            photoRunningRef.current -= 1;
            pumpPhotoQueue();
          });
      });
      photoJobsRef.current.set(key, { upload, cancel, token });
      pumpPhotoQueue();
    },
    [pumpPhotoQueue, updatePhoto],
  );

  const addPhotos = useCallback(
    (picked: NewStagedPhoto[]) => {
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
      onMutateRef.current?.();
      setPhotos((current) => [...current, ...staged]);
      staged.forEach((photo, index) =>
        startPhotoJob(photo.key, picked[index]!.upload, picked[index]!.cancel),
      );
    },
    [startPhotoJob],
  );

  const removePhoto = useCallback(
    (key: string) => {
      onMutateRef.current?.();
      dropJobs([key]);
      setPhotos((current) => current.filter((photo) => photo.key !== key));
    },
    [dropJobs],
  );

  const retryPhoto = useCallback(
    (key: string) => {
      const job = photoJobsRef.current.get(key);
      if (!job) return;
      onRetryRef.current?.();
      updatePhoto(key, {
        status: "uploading",
        progress: 0,
        reason: null,
        retryable: false,
      });
      startPhotoJob(key, job.upload, job.cancel);
    },
    [startPhotoJob, updatePhoto],
  );

  const forgetJobs = useCallback(
    (keys: readonly string[]) => dropJobs(keys),
    [dropJobs],
  );

  const takeReady = useCallback((): OutboxAttachment[] => {
    const ready = photos.filter(
      (photo): photo is StagedPhoto & { attachment: OutboxAttachment } =>
        photo.status === "ready" && photo.attachment !== null,
    );
    if (ready.length === 0) return [];
    const takenKeys = new Set(ready.map((photo) => photo.key));
    for (const key of takenKeys) photoJobsRef.current.delete(key);
    setPhotos((current) =>
      current.filter((photo) => !takenKeys.has(photo.key)),
    );
    return ready.map((photo) => photo.attachment);
  }, [photos]);

  return {
    photos,
    setPhotos,
    addPhotos,
    removePhoto,
    retryPhoto,
    forgetJobs,
    takeReady,
  };
}
