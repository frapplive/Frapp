"use client";

import { useEffect, useState } from "react";
import {
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type PhotoAlbum,
} from "@repo/hooks";
import { statusOf } from "@repo/api-sdk";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photoCountLabel,
  photosFailure,
  removeAlbumPhotoConfirm,
} from "@repo/validation";
import { downloadPhotos } from "../chat/message-menu";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { canCopyImages, copyImage } from "../ui/copy-image";
import type { MenuEntry } from "../ui/menu";
import { PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ConfirmDialog } from "./album-dialogs";
import { ALBUM_TILE_ATTRIBUTE, AlbumViewer } from "./album-viewer";
import { SquaresSkeleton } from "./add-photos";
import {
  PHOTO_CORNER_CLASS,
  PHOTO_GRID_CLASS,
  PhotoSquare,
} from "./photo-square";
import { TileMenu } from "./tile-menu";

const failed = (what: string, error: unknown) =>
  toast({
    line: toastLine(
      photosFailure(
        what,
        errorCopy(error, undefined, { serverWritesForMembers: true }),
      ),
      null,
    ),
    track: "album-pane: toast line",
  });

/**
 * One album (P3HAlbum; `spec/behavior/photos.md` § Screens), in place of the
 * grid with a back crumb to Photos, at `?album=<id>` as today. Its name and
 * "84 photos" are the content's first lines; the photos follow in the order
 * they were added, each opening the viewer. **Add photos** is the one main
 * action, for every member, and each photo's own menu holds Copy Image and
 * Download for everyone (#8634), as the phone's press and hold does. For the
 * album's maker or whoever manages albums (`can_edit`), "..." holds Rename,
 * Change cover and Delete album (red, last), and a photo's menu adds Make
 * cover and Remove from album.
 *
 * Change cover is a pick, as Google Photos' "Set album cover" is: the count
 * line becomes "Pick a photo for the cover." with Cancel, and the next photo
 * pressed is the cover.
 *
 * An album whose read answers 404 was deleted elsewhere while the page's
 * list still held it: the body says so and `onGone` tells the page.
 */
export function AlbumPane({
  albumId,
  knownTitle,
  back,
  onAdd,
  onRename,
  onDelete,
  onGone,
  onClose,
}: {
  albumId: string;
  /** The album's title from the list, until its own read lands. */
  knownTitle: string | null;
  /** Back to the albums, or to the page the album was opened from. */
  back: { to: string; onBack: () => void };
  onAdd: () => void;
  onRename: (album: PhotoAlbum) => void;
  onDelete: (album: PhotoAlbum) => void;
  /** The album's read answered 404: it is gone. */
  onGone: () => void;
  onClose?: () => void;
}) {
  const albumQuery = usePhotoAlbum(albumId);
  const album = albumQuery.data;
  const deleted =
    albumQuery.isError && !album && statusOf(albumQuery.error) === 404;
  useEffect(() => {
    if (deleted) onGone();
  }, [deleted, onGone]);
  const update = useUpdatePhotoAlbum();
  const remove = useRemoveAlbumPhoto();
  const [viewing, setViewing] = useState<number | null>(null);
  const [pickingCover, setPickingCover] = useState(false);
  const [removing, setRemoving] = useState<AlbumPhoto | null>(null);
  // The photo a write is running on, dimmed in place (P4.2).
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null);
  const title = album?.title ?? knownTitle ?? PHOTOS_COPY.title;

  async function setCover(photo: AlbumPhoto) {
    setPickingCover(false);
    setBusyPhoto(photo.id);
    try {
      await update.mutateAsync({ id: albumId, cover_photo_id: photo.id });
    } catch (error) {
      failed(PHOTOS_WRITE_FAILED.cover, error);
    } finally {
      setBusyPhoto(null);
    }
  }

  async function removePhoto(photo: AlbumPhoto) {
    setRemoving(null);
    setBusyPhoto(photo.id);
    try {
      await remove.mutateAsync({ albumId, photoId: photo.id });
    } catch (error) {
      failed(PHOTOS_WRITE_FAILED.remove, error);
    } finally {
      setBusyPhoto(null);
    }
  }

  const more: MenuEntry[] = album?.can_edit
    ? [
        {
          label: PHOTOS_COPY.rename,
          icon: <S.edit aria-hidden="true" />,
          onSelect: () => onRename(album),
        },
        {
          label: PHOTOS_COPY.changeCover,
          icon: <S.addPhoto aria-hidden="true" />,
          disabled: album.photos.length < 2,
          onSelect: () => setPickingCover(true),
        },
        "separator",
        {
          label: PHOTOS_COPY.deleteAlbum,
          icon: <S.delete aria-hidden="true" />,
          danger: true,
          onSelect: () => onDelete(album),
        },
      ]
    : [];

  const photoEntries = (photo: AlbumPhoto): MenuEntry[] => [
    ...(canCopyImages()
      ? [
          {
            label: PHOTOS_COPY.copyImage,
            icon: <S.copy aria-hidden="true" />,
            onSelect: () => void copyImage(photo.url),
          },
        ]
      : []),
    {
      label: PHOTOS_COPY.download,
      icon: <S.download aria-hidden="true" />,
      // The link's own `Content-Disposition` names the file.
      onSelect: () => downloadPhotos([{ url: photo.url, filename: "" }], null),
    },
    ...(album?.can_edit
      ? [
          {
            label: PHOTOS_COPY.makeCover,
            icon: <S.addPhoto aria-hidden="true" />,
            disabled: photo.id === album.cover_photo_id,
            onSelect: () => void setCover(photo),
          },
          "separator" as const,
          {
            label: PHOTOS_COPY.removeFromAlbum,
            icon: <S.delete aria-hidden="true" />,
            danger: true,
            onSelect: () => setRemoving(photo),
          },
        ]
      : []),
  ];

  let body;
  if (albumQuery.isPending) {
    body = (
      <>
        <Skeleton label={PHOTOS_COPY.loadingAlbum}>
          <SkeletonLine size="title" width="medium" />
          <SkeletonLine size="meta" width="short" />
        </Skeleton>
        <SquaresSkeleton />
      </>
    );
  } else if (deleted) {
    body = <EmptyLine>{PHOTOS_COPY.albumGone}</EmptyLine>;
  } else if (!album) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.albumLoadFailed}
        error={albumQuery.error}
        retrying={albumQuery.isFetching}
        onRetry={() => void albumQuery.refetch()}
      />
    );
  } else {
    const total = album.photos.length;
    body = (
      <>
        <div className="fr:flex fr:flex-col fr:gap-1">
          {/* The header names the page for a screen reader (its `back`). */}
          <p
            aria-hidden="true"
            className="fr:m-0 fr:truncate fr:text-display fr:text-text"
          >
            {album.title}
          </p>
          {pickingCover ? (
            <p
              role="status"
              className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text"
            >
              {PHOTOS_COPY.pickCover}
              <LinkButton onClick={() => setPickingCover(false)}>
                {CONTROL_WORDS.cancel}
              </LinkButton>
            </p>
          ) : total > 0 ? (
            <p className="fr:m-0 fr:text-label fr:text-text-muted fr:tabular-nums">
              {photoCountLabel(total)}
            </p>
          ) : null}
        </div>
        {total === 0 ? (
          // One line for an empty album, not "0 photos" over it as well.
          <EmptyLine>{PHOTOS_COPY.emptyAlbum}</EmptyLine>
        ) : (
          <ul role="list" className={PHOTO_GRID_CLASS}>
            {album.photos.map((photo, index) => {
              const name = MESSAGE_WORDS.showPhoto(index + 1, total);
              return (
                <TileMenu
                  key={photo.id}
                  name={name}
                  busy={busyPhoto === photo.id}
                  entries={pickingCover ? [] : photoEntries(photo)}
                >
                  <button
                    type="button"
                    aria-label={name}
                    {...{ [ALBUM_TILE_ATTRIBUTE]: photo.id }}
                    onClick={() =>
                      pickingCover ? void setCover(photo) : setViewing(index)
                    }
                    className={cn(
                      "fr:block fr:w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0",
                      PHOTO_CORNER_CLASS,
                      FOCUS_CLASS,
                    )}
                  >
                    <PhotoSquare photo={photo} />
                  </button>
                </TileMenu>
              );
            })}
          </ul>
        )}
        <AlbumViewer
          photos={album.photos}
          index={viewing !== null && viewing < total ? viewing : null}
          albumTitle={album.title}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      </>
    );
  }

  return (
    <>
      <PaneHeader
        title={title}
        back={back}
        action={
          deleted ? undefined : (
            <Button variant="main" onClick={onAdd}>
              {PHOTOS_COPY.addPhotos}
            </Button>
          )
        }
        more={more}
        onClose={onClose}
      />
      <PaneBody keep={`photos:${albumId}`}>{body}</PaneBody>
      <ConfirmDialog
        words={
          removing ? removeAlbumPhotoConfirm(removing.source === "chat") : null
        }
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void removePhoto(removing);
        }}
      />
    </>
  );
}
