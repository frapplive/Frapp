import { useState } from "react";
import {
  COMPOSER_CARD_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { errorCopy, failureLine } from "./error-copy";
import { useFieldFailure, type SaysToasts } from "./use-failure-line";
import { useOneSend } from "./use-one-send";
import type {
  PhotoAlbum,
  useCreatePhotoAlbum,
  useUpdatePhotoAlbum,
} from "./use-photo-albums";

/** What the title dialog asks: a new album's title, or an album's new one. */
export type AlbumTitleAsk =
  { kind: "create" } | { kind: "rename"; album: { id: string; title: string } };

/** A key per ask, so each opening starts from the album's own title. */
export const albumTitleKey = (ask: AlbumTitleAsk): string =>
  ask.kind === "rename" ? ask.album.id : "create";

/** The dialog's title, its button, and what the empty box says. */
export function albumTitleWords(ask: AlbumTitleAsk | null) {
  const renames = ask?.kind === "rename";
  return {
    title: renames ? PHOTOS_COPY.rename : PHOTOS_COPY.newAlbum,
    commit: renames ? PHOTOS_COPY.rename : PHOTOS_COPY.createAlbum,
    placeholder: renames ? undefined : PHOTOS_COPY.titlePlaceholder,
  };
}

/**
 * New album and Rename (`album-dialogs.tsx`, web and the phone): one title,
 * sent once however fast it is pressed. Nothing is sent without a title or
 * for the title it already has, so the button waits for one (`unmet`). A
 * title the API refuses is said under the field, and what trying again can fix
 * is `failure`, for the toast. A new album opens once it is made
 * (`onCreated`), unless the dialog was cancelled meanwhile.
 */
export function useAlbumTitleForm({
  ask,
  onClose,
  onCreated,
  create,
  update,
  errorToast,
}: {
  ask: AlbumTitleAsk;
  onClose: () => void;
  onCreated: (album: PhotoAlbum) => void;
  /** `useCreatePhotoAlbum()`. */
  create: Pick<ReturnType<typeof useCreatePhotoAlbum>, "mutateAsync">;
  /** `useUpdatePhotoAlbum()`. */
  update: Pick<ReturnType<typeof useUpdatePhotoAlbum>, "mutateAsync">;
  errorToast: SaysToasts["errorToast"];
}) {
  const saved = ask.kind === "rename" ? ask.album.title : "";
  const [title, setTitle] = useState(saved);
  const { pending, send } = useOneSend();
  const problem = useFieldFailure();
  const trimmed = title.trim();
  const unmet = !trimmed
    ? PHOTOS_COPY.albumTitle
    : trimmed === saved.trim()
      ? COMPOSER_CARD_WORDS.unchanged
      : null;
  const what = PHOTOS_WRITE_FAILED[ask.kind];
  const refusals = { serverWritesForMembers: true };

  const save = () => {
    if (unmet) return;
    problem.clear();
    void send(
      async () => {
        if (ask.kind === "create") return create.mutateAsync(trimmed);
        await update.mutateAsync({ id: ask.album.id, title: trimmed });
        return null;
      },
      {
        done: (made, open) => {
          if (!open) return;
          if (made) onCreated(made);
          else onClose();
        },
        failed: (error, open) => {
          if (open) problem.say(error, errorCopy(error, what, refusals), what);
          else {
            errorToast({
              line: failureLine(error, what, refusals),
              track: "album-dialogs: title not saved",
            });
          }
        },
      },
    );
  };

  return {
    title,
    /** A new title clears the last refusal. */
    setTitle: (next: string) => {
      problem.clear();
      setTitle(next);
    },
    error: problem.error,
    failure: problem.failure,
    pending,
    /** Why the button waits: no title, or the one it already has. */
    unmet,
    save,
  };
}
