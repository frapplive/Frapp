import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useChatScope } from "./chat-scope";
import {
  arePhotosComing,
  beginPhotoPick,
  isPickingPhotos,
  putBackPhotos,
  removeStagedPhotos,
  retryStagedPhoto,
  stagedPhotosEra,
  stagedPhotosIn,
  stagedPhotosScope,
  stagePhotos,
  subscribeStagedPhotos,
  takeReadyPhotos,
  type NewStagedPhoto,
  type StagedPhoto,
} from "./staged-photos";

export type { NewStagedPhoto, StagedPhoto };

/**
 * The photos waiting in one composer, for the member signed in: a channel's
 * (`useChatChannel`) or a thread's (`useThreadAttach`). They live in
 * `staged-photos.ts`, outside the screen, so leaving the conversation keeps
 * them and their uploads (#8182).
 */
export function useStagedPhotos(
  conversation: string | null,
  options?: {
    onMutate?: () => void;
    onRetry?: () => void;
  },
) {
  const userId = useChatScope()?.userId ?? null;
  const scope =
    userId && conversation ? stagedPhotosScope(userId, conversation) : null;
  const photos = useSyncExternalStore(subscribeStagedPhotos, () =>
    stagedPhotosIn(scope),
  );
  const era = useSyncExternalStore(subscribeStagedPhotos, stagedPhotosEra);

  const onMutateRef = useRef(options?.onMutate);
  const onRetryRef = useRef(options?.onRetry);
  useEffect(() => {
    onMutateRef.current = options?.onMutate;
    onRetryRef.current = options?.onRetry;
  }, [options?.onMutate, options?.onRetry]);

  /** Answers the keys of what it took, in order: none when it took nothing. */
  const addPhotos = useCallback(
    (picked: NewStagedPhoto[]): string[] => {
      onMutateRef.current?.();
      return stagePhotos(scope, picked, era);
    },
    [scope, era],
  );
  const removePhoto = useCallback((key: string) => {
    onMutateRef.current?.();
    removeStagedPhotos([key]);
  }, []);
  const retryPhoto = useCallback((key: string) => {
    onRetryRef.current?.();
    retryStagedPhoto(key);
  }, []);
  /** Puts back what a send took and couldn't queue. */
  const putBack = useCallback(
    (taken: readonly StagedPhoto[]) => putBackPhotos(scope, taken, era),
    [scope, era],
  );
  /** Takes every photo already in off the row, for a send that carries them. */
  const takeReady = useCallback(
    () => (scope ? takeReadyPhotos(scope) : []),
    [scope],
  );

  const picking = useSyncExternalStore(subscribeStagedPhotos, () =>
    isPickingPhotos(scope),
  );
  const coming = useSyncExternalStore(subscribeStagedPhotos, () =>
    arePhotosComing(scope),
  );
  const beginPick = useCallback(() => beginPhotoPick(scope), [scope]);
  /** Read at the call, not the render, and after the screen has gone too. */
  const waitingNow = useCallback(() => stagedPhotosIn(scope).length, [scope]);
  const pickingNow = useCallback(() => isPickingPhotos(scope), [scope]);

  return {
    /** Where they wait, for a send that takes them (`sending-photos.ts`). */
    scope,
    photos,
    /** A pick is under way, from its press to its photos in the box. */
    picking,
    /** Its picker has closed, and its photos are still on their way. */
    coming,
    beginPick,
    waitingNow,
    pickingNow,
    addPhotos,
    removePhoto,
    retryPhoto,
    putBack,
    takeReady,
  };
}
