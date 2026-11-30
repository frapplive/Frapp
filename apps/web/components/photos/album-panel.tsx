"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import {
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type PhotoAlbum,
} from "@repo/hooks";
import { statusOf } from "@repo/api-sdk";
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import {
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photoCountLabel,
  photosFailure,
  removeAlbumPhotoConfirm,
} from "@repo/validation";
import { ErrorState } from "@/components/shared/async-states";
import {
  confirmWords,
  useConfirmDialog,
} from "@/components/shared/confirm-dialog";
import { InlineNote } from "@/components/shared/inline-note";
import {
  Panel,
  PanelBody,
  PanelContent,
  PanelHeader,
} from "@/components/shared/panel";
import {
  ActionMenuButton,
  ROW_REVEAL,
  RowMenu,
  type RowMenuEntry,
} from "@/components/shared/row-menu";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/components/ui/focus";
import { toast } from "@/lib/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AddPhotosView } from "./add-photos-panel";
import { PhotoSquare } from "./photo-tile";
import { PhotoViewer } from "./photo-viewer";
import {
  ALBUM_COVER_CLASS,
  AlbumBodySkeleton,
  PANEL_BODY_TOP_CLASS,
  PHOTO_GRID_CLASS,
  PHOTO_TILE_RADIUS,
} from "./photos-skeleton";

/** What the page knows of the album before its own read lands. */
export interface AlbumHeading {
  id: string;
  title: string;
}

/**
 * One album (`spec/behavior/photos.md` § Screens), docked in place of the
 * grid with a back arrow to it (rulebook § 2: a record docks, never an
 * overlay card), addressed as `/photos?album=<id>`. The header holds its
 * title, **Add photos** for every member, and for its creator or an officer
 * (`can_edit`) the album's `⋯`: Rename, Change cover, then Delete album, red
 * and last. The body is the cover, the photo count, and the photos in the
 * order they were added, each opening the viewer; for `can_edit` a photo's
 * own menu has Make cover and Remove from album.
 *
 * **Add photos is the same panel turning** (`&panel=add`): its header reads
 * "Add photos" and its back arrow and Escape go back to the album. It is never a second docked
 * panel over the first: a docked panel covers whatever else is in the tool
 * column, so two of them would each hide the other.
 *
 * Change cover is a pick, as Google Photos' "Set album cover" is: the count
 * line becomes "Pick a photo for the cover." with Cancel, and the next photo
 * pressed is the cover.
 *
 * An album whose read answers 404 was deleted elsewhere while the page's list
 * still held it: the body says so (`albumGone`) and `onGone` tells the page,
 * which closes the address the way it closes any dead album id.
 */
export function AlbumPanel({
  heading,
  adding = false,
  onClose,
  onAdd,
  onCloseAdd,
  onRename,
  onDelete,
  onGone,
}: {
  heading: AlbumHeading | null;
  /** The album's Add photos is open (`&panel=add`). */
  adding?: boolean;
  onClose: () => void;
  onAdd: () => void;
  /** Back from Add photos to the album. */
  onCloseAdd: () => void;
  onRename: (album: PhotoAlbum) => void;
  onDelete: (album: PhotoAlbum) => void;
  /** The album's read answered 404: it is gone. */
  onGone?: () => void;
}) {
  const inAdd = adding && heading !== null;
  return (
    <Panel
      open={heading !== null}
      onOpenChange={(next) => {
        if (next) return;
        if (inAdd) onCloseAdd();
        else onClose();
      }}
      docked
      backLabel={inAdd ? `Back to ${heading.title}` : "Back to photos"}
    >
      {heading ? (
        <PanelContent aria-describedby={undefined}>
          {inAdd ? (
            <AddPhotosView
              key={`add-${heading.id}`}
              albumId={heading.id}
              onDone={onCloseAdd}
            />
          ) : (
            <AlbumView
              key={heading.id}
              heading={heading}
              onAdd={onAdd}
              onRename={onRename}
              onDelete={onDelete}
              onGone={onGone}
            />
          )}
        </PanelContent>
      ) : null}
    </Panel>
  );
}

function AlbumView({
  heading,
  onAdd,
  onRename,
  onDelete,
  onGone,
}: {
  heading: AlbumHeading;
  onAdd: () => void;
  onRename: (album: PhotoAlbum) => void;
  onDelete: (album: PhotoAlbum) => void;
  onGone?: () => void;
}) {
  const albumQuery = usePhotoAlbum(heading.id);
  const album = albumQuery.data;
  // Deleted elsewhere: Try again could never succeed, so say it is gone.
  const deleted =
    albumQuery.isError && !album && statusOf(albumQuery.error) === 404;
  useEffect(() => {
    if (deleted) onGone?.();
  }, [deleted, onGone]);
  const update = useUpdatePhotoAlbum();
  const remove = useRemoveAlbumPhoto();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [viewing, setViewing] = useState<number | null>(null);
  const [pickingCover, setPickingCover] = useState(false);
  // The photo a write is running on, dimmed in place (P4.2).
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null);
  const title = album?.title ?? heading.title;

  async function setCover(photo: AlbumPhoto) {
    setPickingCover(false);
    setBusyPhoto(photo.id);
    try {
      await update.mutateAsync({ id: heading.id, cover_photo_id: photo.id });
    } catch (error) {
      toast({
        variant: "destructive",
        title: photosFailure(
          PHOTOS_WRITE_FAILED.cover,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      });
    } finally {
      setBusyPhoto(null);
    }
  }

  async function removePhoto(photo: AlbumPhoto) {
    const ok = await confirm({
      ...confirmWords(removeAlbumPhotoConfirm(photo.source === "chat")),
      tone: "destructive",
    });
    if (!ok) return;
    setBusyPhoto(photo.id);
    try {
      await remove.mutateAsync({ albumId: heading.id, photoId: photo.id });
    } catch (error) {
      toast({
        variant: "destructive",
        title: photosFailure(
          PHOTOS_WRITE_FAILED.remove,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      });
    } finally {
      setBusyPhoto(null);
    }
  }

  const albumEntries: RowMenuEntry[] = album
    ? [
        {
          type: "item",
          key: "rename",
          label: PHOTOS_COPY.rename,
          onSelect: () => onRename(album),
        },
        {
          type: "item",
          key: "cover",
          label: PHOTOS_COPY.changeCover,
          disabled: album.photos.length < 2,
          onSelect: () => setPickingCover(true),
        },
        { type: "separator", key: "sep" },
        {
          type: "item",
          key: "delete",
          label: PHOTOS_COPY.deleteAlbum,
          destructive: true,
          onSelect: () => onDelete(album),
        },
      ]
    : [];

  let body;
  if (albumQuery.isPending) {
    body = <AlbumBodySkeleton />;
  } else if (deleted) {
    body = (
      <p role="status" className="text-sm text-muted-foreground">
        {PHOTOS_COPY.albumGone}
      </p>
    );
  } else if (albumQuery.isError && !album) {
    body = (
      <ErrorState
        title={PHOTOS_COPY.albumLoadFailed}
        description={describeLoadFailure(albumQuery.error)}
        onRetry={() => void albumQuery.refetch()}
      />
    );
  } else if (album) {
    const cover =
      album.photos.find((photo) => photo.id === album.cover_photo_id) ?? null;
    const empty = album.photos.length === 0;
    body = (
      <div className="space-y-4">
        {cover ? (
          // The grid's full width, so the cover and the photos under it
          // share both edges, as the phone's album draws it.
          <PhotoSquare photo={cover} className={ALBUM_COVER_CLASS} />
        ) : null}
        {pickingCover ? (
          <p role="status" className="flex items-center gap-2 text-sm">
            <span className="text-foreground">{PHOTOS_COPY.pickCover}</span>
            <Button
              type="button"
              variant="link"
              className="h-auto px-0"
              onClick={() => setPickingCover(false)}
            >
              Cancel
            </Button>
          </p>
        ) : empty ? (
          // One line for an empty album, not "0 photos" over it as well.
          <InlineNote>{PHOTOS_COPY.emptyAlbum}</InlineNote>
        ) : (
          <p className="text-sm tabular-nums text-muted-foreground">
            {photoCountLabel(album.photos.length)}
          </p>
        )}
        <ul role="list" className={PHOTO_GRID_CLASS}>
          {album.photos.map((photo, index) => (
            <AlbumPhotoCell
              key={photo.id}
              photo={photo}
              index={index}
              total={album.photos.length}
              canEdit={album.can_edit}
              isCover={photo.id === album.cover_photo_id}
              busy={busyPhoto === photo.id}
              picking={pickingCover}
              onOpen={() =>
                pickingCover ? void setCover(photo) : setViewing(index)
              }
              onMakeCover={() => void setCover(photo)}
              onRemove={() => void removePhoto(photo)}
            />
          ))}
        </ul>
        <PhotoViewer
          photos={album.photos}
          index={
            viewing !== null && viewing < album.photos.length ? viewing : null
          }
          albumTitle={album.title}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      </div>
    );
  }

  return (
    <>
      <PanelHeader
        actions={
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="toolbar"
              variant="action"
              className="gap-2"
              onClick={onAdd}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {PHOTOS_COPY.addPhotos}
            </Button>
            {album?.can_edit ? (
              <ActionMenuButton
                entries={albumEntries}
                label={`More for ${title}`}
              />
            ) : null}
          </div>
        }
      >
        {title}
      </PanelHeader>
      <PanelBody className={PANEL_BODY_TOP_CLASS}>{body}</PanelBody>
      {confirmDialog}
    </>
  );
}

function AlbumPhotoCell({
  photo,
  index,
  total,
  canEdit,
  isCover,
  busy,
  picking,
  onOpen,
  onMakeCover,
  onRemove,
}: {
  photo: AlbumPhoto;
  index: number;
  total: number;
  canEdit: boolean;
  isCover: boolean;
  busy: boolean;
  picking: boolean;
  onOpen: () => void;
  onMakeCover: () => void;
  onRemove: () => void;
}) {
  const name = `Photo ${index + 1} of ${total}`;
  const cell = (menuButton: ReactNode) => (
    <li
      className={cn(
        "group relative transition-opacity",
        busy && "pointer-events-none opacity-50",
      )}
      aria-busy={busy || undefined}
    >
      <button
        type="button"
        aria-label={name}
        onClick={onOpen}
        className={cn(
          "block w-full",
          PHOTO_TILE_RADIUS,
          FOCUS_RING,
          picking && "hover:opacity-80",
        )}
      >
        <PhotoSquare photo={photo} className={PHOTO_TILE_RADIUS} />
      </button>
      {menuButton ? (
        <span
          className={cn(
            "absolute right-1 top-1 rounded-md bg-black/55 text-white has-[[data-state=open]]:opacity-100",
            ROW_REVEAL,
          )}
        >
          {menuButton}
        </span>
      ) : null}
    </li>
  );
  if (!canEdit) return cell(null);
  const entries: RowMenuEntry[] = [
    {
      type: "item",
      key: "cover",
      label: PHOTOS_COPY.makeCover,
      disabled: isCover,
      onSelect: onMakeCover,
    },
    { type: "separator", key: "sep" },
    {
      type: "item",
      key: "remove",
      label: PHOTOS_COPY.removeFromAlbum,
      destructive: true,
      onSelect: onRemove,
    },
  ];
  return (
    <RowMenu entries={entries} label={`More for ${name}`}>
      {(menuButton) => cell(menuButton)}
    </RowMenu>
  );
}
