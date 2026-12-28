"use client";

import { useState, type FormEvent } from "react";
import {
  useCreatePhotoAlbum,
  useUpdatePhotoAlbum,
  type PhotoAlbum,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import {
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";

/** What the title dialog asks: a new album's title, or an album's new one. */
export type AlbumTitleAsk =
  { kind: "create" } | { kind: "rename"; album: { id: string; title: string } };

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
      title={ask?.kind === "rename" ? PHOTOS_COPY.rename : PHOTOS_COPY.newAlbum}
    >
      {/* Keyed, so each opening starts from the album's own title. */}
      {ask ? (
        <AlbumTitleForm
          key={ask.kind === "rename" ? ask.album.id : "create"}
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
  const create = useCreatePhotoAlbum();
  const update = useUpdatePhotoAlbum();
  const [title, setTitle] = useState(
    ask.kind === "rename" ? ask.album.title : "",
  );
  const problem = useFieldFailure();
  const trimmed = title.trim();
  const pending = create.isPending || update.isPending;
  const unchanged = ask.kind === "rename" && trimmed === ask.album.title.trim();

  async function save() {
    if (!trimmed || unchanged || pending) return;
    problem.clear();
    try {
      if (ask.kind === "create") {
        onCreated(await create.mutateAsync(trimmed));
      } else {
        await update.mutateAsync({ id: ask.album.id, title: trimmed });
        onClose();
      }
    } catch (error) {
      const what =
        PHOTOS_WRITE_FAILED[ask.kind === "create" ? "create" : "rename"];
      problem.say(
        error,
        errorCopy(error, what, { serverWritesForMembers: true }),
        what,
      );
    }
  }

  useFailureToast(problem.failure, {
    track: "album-dialogs: title not saved",
    retry: () => void save(),
  });

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save();
      }}
      className="fr:flex fr:flex-col fr:gap-4.5"
    >
      <Field label={PHOTOS_COPY.albumTitle} error={problem.error}>
        <TextField
          size="base"
          autoFocus
          autoComplete="off"
          value={title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={
            ask.kind === "create" ? PHOTOS_COPY.titlePlaceholder : undefined
          }
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            problem.clear();
            setTitle(event.target.value);
          }}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button label={CONTROL_WORDS.cancel} size="small" onClick={onClose} />
        <Button
          label={
            ask.kind === "create" ? PHOTOS_COPY.createAlbum : PHOTOS_COPY.rename
          }
          size="small"
          variant="main"
          type="submit"
          pending={pending}
          unmet={trimmed ? null : PHOTOS_COPY.albumTitle}
          disabled={unchanged}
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
  pending = false,
  onCancel,
  onConfirm,
}: {
  words: ConfirmWords | null;
  pending?: boolean;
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
            pending={pending}
            onClick={onConfirm}
          />
        </>
      }
    />
  );
}
