import { useRef, useState } from "react";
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
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";

/** What the title dialog asks: a new album's title, or an album's new one. */
export type AlbumTitleAsk =
  { kind: "create" } | { kind: "rename"; album: { id: string; title: string } };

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
      key={ask.kind === "rename" ? ask.album.id : "create"}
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
  const create = useCreatePhotoAlbum();
  const update = useUpdatePhotoAlbum();
  const [title, setTitle] = useState(
    ask.kind === "rename" ? ask.album.title : "",
  );
  const problem = useFieldFailure();
  // A ref, so a second press in the same frame doesn't send twice.
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const trimmed = title.trim();
  const unchanged = ask.kind === "rename" && trimmed === ask.album.title.trim();

  async function save() {
    if (!trimmed || unchanged || sending.current) return;
    sending.current = true;
    setPending(true);
    problem.clear();
    try {
      if (ask.kind === "create") {
        onCreated(await create.mutateAsync(trimmed));
      } else {
        await update.mutateAsync({ id: ask.album.id, title: trimmed });
        onClose();
      }
    } catch (error) {
      const what = PHOTOS_WRITE_FAILED[ask.kind];
      problem.say(
        error,
        errorCopy(error, what, { serverWritesForMembers: true }),
        what,
      );
    } finally {
      sending.current = false;
      setPending(false);
    }
  }
  useFailureToast(problem.failure, {
    track: "album-dialogs: title not saved",
    retry: () => void save(),
  });

  const words =
    ask.kind === "create" ? PHOTOS_COPY.createAlbum : PHOTOS_COPY.rename;
  return (
    <Dialog
      open
      title={ask.kind === "create" ? PHOTOS_COPY.newAlbum : PHOTOS_COPY.rename}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={words}
            pending={pending}
            unmet={trimmed ? null : PHOTOS_COPY.albumTitle}
            onPress={() => void save()}
          />
        </>
      }
    >
      <Field label={PHOTOS_COPY.albumTitle} error={problem.error}>
        <TextField
          size="base"
          autoFocus
          selectTextOnFocus
          value={title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={
            ask.kind === "create" ? PHOTOS_COPY.titlePlaceholder : undefined
          }
          onChangeText={(next) => {
            problem.clear();
            setTitle(next);
          }}
          onSubmitEditing={() => void save()}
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
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            track="album-dialogs: ask action"
            variant="danger"
            size="base"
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
