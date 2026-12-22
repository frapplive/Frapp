import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { useChatScope } from "./chat-scope";
import {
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

  const addPhotos = useCallback(
    (picked: NewStagedPhoto[]) => {
      onMutateRef.current?.();
      stagePhotos(scope, picked, era);
    },
    [scope, era],
  );
  const removePhoto = useCallback(
    (key: string) => {
      onMutateRef.current?.();
      if (scope) removeStagedPhotos(scope, [key]);
    },
    [scope],
  );
  const retryPhoto = useCallback(
    (key: string) => {
      if (!scope) return;
      onRetryRef.current?.();
      retryStagedPhoto(scope, key);
    },
    [scope],
  );
  /** Takes photos off the row for a send that carries them. */
  const clearSent = useCallback(
    (keys: readonly string[]) => {
      if (scope) removeStagedPhotos(scope, keys);
    },
    [scope],
  );
  /** Puts back what a send took and couldn't queue. */
  const putBack = useCallback(
    (taken: readonly StagedPhoto[]) => putBackPhotos(scope, taken, era),
    [scope, era],
  );
  /** Takes every photo already in, for a thread's reply. */
  const takeReady = useCallback(
    (): OutboxAttachment[] =>
      scope ? takeReadyPhotos(scope).map(({ attachment }) => attachment) : [],
    [scope],
  );

  return {
    photos,
    addPhotos,
    removePhoto,
    retryPhoto,
    clearSent,
    putBack,
    takeReady,
  };
}
