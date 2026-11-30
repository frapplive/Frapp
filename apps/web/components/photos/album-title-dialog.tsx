"use client";

import { useId, useState, type FormEvent } from "react";
import {
  useCreatePhotoAlbum,
  useUpdatePhotoAlbum,
  type PhotoAlbum,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { ALBUM_TITLE_MAX_LENGTH, PHOTOS_COPY } from "@repo/validation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/shared/short-form";
import { PHOTOS_WEB_COPY } from "./photos-words";

/** What the dialog asks: a new album's title, or an album's new one. */
export type AlbumTitleAsk =
  { kind: "create" } | { kind: "rename"; album: { id: string; title: string } };

/**
 * New album and Rename: one short question, so a centred dialog (rulebook
 * § 9, "a short question is a centred dialog with compact buttons on the
 * right"), modelled on Documents' Rename. The title is the one field; the
 * button waits until there is one, and the field stops at the 80-character
 * limit the API enforces. A refusal is said under the field in a member's
 * words. A new album opens once it is made (`onCreated`), the way Google
 * Photos goes straight into a new album to add to it.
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
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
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
  const fieldId = useId();
  const errorId = useId();
  const create = useCreatePhotoAlbum();
  const update = useUpdatePhotoAlbum();
  const [title, setTitle] = useState(
    ask.kind === "rename" ? ask.album.title : "",
  );
  const [problem, setProblem] = useState<string | null>(null);
  const trimmed = title.trim();
  const busy = create.isPending || update.isPending;
  const unchanged = ask.kind === "rename" && trimmed === ask.album.title.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || unchanged || busy) return;
    setProblem(null);
    try {
      if (ask.kind === "create") {
        const album = await create.mutateAsync(trimmed);
        onCreated(album);
      } else {
        await update.mutateAsync({ id: ask.album.id, title: trimmed });
        onClose();
      }
    } catch (error) {
      setProblem(
        errorCopy(
          error,
          ask.kind === "create"
            ? PHOTOS_WEB_COPY.createFailed
            : PHOTOS_WEB_COPY.renameFailed,
          { serverWritesForMembers: true },
        ),
      );
    }
  }

  return (
    <DialogContent className="max-w-md">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <DialogHeader>
          <DialogTitle>
            {ask.kind === "create" ? PHOTOS_COPY.newAlbum : PHOTOS_COPY.rename}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={fieldId}>{PHOTOS_COPY.albumTitle}</Label>
          <Input
            id={fieldId}
            value={title}
            autoFocus
            autoComplete="off"
            maxLength={ALBUM_TITLE_MAX_LENGTH}
            placeholder={
              ask.kind === "create" ? PHOTOS_COPY.titlePlaceholder : undefined
            }
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setProblem(null);
              setTitle(event.target.value);
            }}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? errorId : undefined}
          />
          {problem ? <FieldError id={errorId}>{problem}</FieldError> : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {PHOTOS_WEB_COPY.cancel}
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={busy || !trimmed || unchanged}
          >
            {ask.kind === "create"
              ? PHOTOS_COPY.createAlbum
              : PHOTOS_COPY.rename}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
