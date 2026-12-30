"use client";

import type { FormEvent } from "react";
import {
  useCreatePhotoAlbum,
  useUpdatePhotoAlbum,
  type PhotoAlbum,
} from "@repo/hooks";
import {
  albumTitleKey,
  albumTitleWords,
  useAlbumTitleForm,
  type AlbumTitleAsk,
} from "@repo/hooks/use-album-title-form";
import {
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel, useDialogBusy } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { errorToast } from "@repo/ui/web/toast";

/**
 * New album and Rename (P3HPhotos, P3HAlbum): one field in a short dialog,
 * as Google Photos and Apple Photos ask for an album's name. The commit waits
 * until there is a title, and the field stops at the API's 80 characters. A
 * refusal is said under the field. A new album opens once it is made
 * (`onCreated`), straight into Add photos, the way Google Photos goes into a
 * new album to fill it.
 */
export function AlbumTitleDialog({
  ask,
  onClose,
  onCreated,
}: {
  ask: AlbumTitleAsk | null;
  onClose: () => void;
  onCreated: (album: PhotoAlbum) => void;
}) {
  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={albumTitleWords(ask).title}
      track={albumTitleWords(ask).title}
    >
      {/* Keyed, so each opening starts from the album's own title. */}
      {ask ? (
        <AlbumTitleForm
          key={albumTitleKey(ask)}
          ask={ask}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}
    </Dialog>
  );
}

function AlbumTitleForm({
  ask,
  onClose,
  onCreated,
}: {
  ask: AlbumTitleAsk;
  onClose: () => void;
  onCreated: (album: PhotoAlbum) => void;
}) {
  const form = useAlbumTitleForm({
    ask,
    onClose,
    onCreated,
    create: useCreatePhotoAlbum(),
    update: useUpdatePhotoAlbum(),
    errorToast,
  });
  const words = albumTitleWords(ask);
  useDialogBusy(form.pending);
  useFailureToast(form.failure, {
    track: "album-dialogs: title not saved",
    retry: form.save,
  });

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        form.save();
      }}
      className="fr:flex fr:flex-col fr:gap-4.5"
    >
      <Field label={PHOTOS_COPY.albumTitle} error={form.error}>
        <TextField
          size="base"
          autoFocus
          autoComplete="off"
          value={form.title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={words.placeholder}
          onFocus={(event) => event.target.select()}
          onChange={(event) => form.setTitle(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <DialogCancel size="small" disabled={form.pending} />
        <Button
          label={words.commit}
          track={words.commit}
          size="small"
          variant="main"
          type="submit"
          pending={form.pending}
          unmet={form.unmet}
        />
      </div>
    </form>
  );
}

/** What a confirm says: the question, what goes, and its red press. */
export type ConfirmWords = { title: string; body: string; action: string };

/**
 * Delete album and Remove from album ask first (R4Menus: the red row, last,
 * "confirmed by a dialog"), in the words today's Photos uses
 * (`deleteAlbumConfirm`, `removeAlbumPhotoConfirm`).
 */
export function ConfirmDialog({
  words,
  onCancel,
  onConfirm,
}: {
  words: ConfirmWords | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      track="album-dialogs: words title"
      open={words !== null}
      onOpenChange={(open) => (open ? undefined : onCancel())}
      title={words?.title ?? ""}
      line={words?.body}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            size="small"
            onClick={onCancel}
          />
          <Button
            label={words?.action ?? ""}
            track="album-dialogs: words action"
            size="small"
            variant="danger"
            onClick={onConfirm}
          />
        </>
      }
    />
  );
}
