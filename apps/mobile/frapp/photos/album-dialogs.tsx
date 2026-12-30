import { useRef, useState } from "react";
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
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * New album and Rename (P3HPhonePhotos, P3HPhoneAlbum): one field in a
 * short dialog, as Resources asks New folder and Rename on the phone
 * (`resources/resource-dialogs.tsx`) and web asks both
 * (`apps/web/frapp/photos/album-dialogs.tsx`). The button waits for a
 * title, the field stops at the API's 80 characters, and a title the API
 * refuses is said under the field. A new album opens once it is made (`onCreated`), the way
 * Google Photos goes straight into a new album to add to it.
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
  if (!ask) return null;
  return (
    <AlbumTitleForm
      key={albumTitleKey(ask)}
      ask={ask}
      onClose={onClose}
      onCreated={onCreated}
    />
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
  useFailureToast(form.failure, {
    track: "album-dialogs: title not saved",
    retry: form.save,
  });

  return (
    <Dialog
      open
      title={words.title}
      track={words.title}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            label={words.commit}
            track={words.commit}
            pending={form.pending}
            unmet={form.unmet}
            onPress={form.save}
          />
        </>
      }
    >
      <Field label={PHOTOS_COPY.albumTitle} error={form.error}>
        <TextField
          autoFocus
          selectTextOnFocus
          value={form.title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={words.placeholder}
          onChangeText={form.setTitle}
          onSubmitEditing={form.save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}

/** A confirm before something is destroyed: the words come from `@repo/validation`. */
export type ConfirmAsk = {
  title: string;
  body: string;
  action: string;
  run: () => Promise<void>;
};

/**
 * Delete album and Remove from album ask first (R4Menus: the red row, last,
 * "confirmed by a dialog"), as Resources' Delete does on the phone. The red
 * button dims while the write runs; the screen says a failure.
 */
export function ConfirmDialog({
  ask,
  onClose,
}: {
  ask: ConfirmAsk | null;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  return (
    <Dialog
      track="album-dialogs: ask title"
      open={ask !== null}
      title={ask?.title ?? ""}
      line={ask?.body}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            track="album-dialogs: ask action"
            variant="danger"
            label={ask?.action ?? ""}
            pending={pending}
            onPress={() => {
              if (!ask || running.current) return;
              running.current = true;
              setPending(true);
              void ask.run().finally(() => {
                running.current = false;
                setPending(false);
                onClose();
              });
            }}
          />
        </>
      }
    />
  );
}
