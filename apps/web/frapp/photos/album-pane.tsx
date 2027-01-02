"use client";

import { useEffect, useRef, useState } from "react";
import {
  albumLength,
  useListedAlbum,
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  type AlbumPhoto,
  type PhotoAlbum,
} from "@repo/hooks";
import { statusOf } from "@repo/api-sdk";
import { failureLine } from "@repo/hooks/error-copy";
import { useChangeCover } from "@repo/hooks/use-change-cover";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  removeAlbumPhotoConfirm,
  toastLine,
} from "@repo/validation";
import { downloadPhotos } from "../chat/message-menu";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { canCopyImages, copyImage } from "../ui/copy-image";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneFrameContext, useEscapeOut, usePaneFrame } from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { ConfirmDialog } from "./album-dialogs";
import { AlbumGrid } from "./album-grid";
import {
  AlbumCover,
  AlbumName,
  AlbumWords,
  AlbumWordsSkeleton,
} from "./album-poster";
import {
  ALBUM_TILE_ATTRIBUTE,
  AlbumViewer,
  useOpenPhoto,
} from "./album-viewer";
import { SquaresSkeleton } from "./add-photos";
import { CoverDrag } from "./cover-drag";
import { PhotoSquare } from "@repo/ui/web/photo-square";
import { AlbumImage, PHOTO_CORNER_CLASS } from "./album-image";
import { TileMenu } from "./tile-menu";

const failed = (what: string, error: unknown) =>
  errorToast({
    line: toastLine(
      failureLine(error, what, { serverWritesForMembers: true }),
      null,
    ),
    track: "album-pane: toast line",
  });

const readFailed = (error: unknown) => {
  // An album that is gone is said in its place.
  if (statusOf(error) !== 404) failed(PHOTOS_COPY.morePhotosFailed, error);
};

/**
 * One album (`spec/behavior/photos.md` § Screens): its cover across the
 * pane's top with its name, "84 photos", when they are from and who added
 * them on its foot, and its photos under it, a large one every few lines
 * (`AlbumGrid`), each opening the viewer. An album with nothing in it has its
 * name in the pane's body. **Add photos** is the one main action, for every
 * member, and each photo's own menu holds Copy Image and Download for
 * everyone (#8634), as the phone's press and hold does. For the album's maker
 * or whoever manages albums (`can_edit`), "..." holds Rename, Change cover
 * and Delete album (red, last), and a photo's menu adds Make cover and Remove
 * from album.
 *
 * While the cover is changed (`useChangeCover`) the header says "Pick a photo
 * for the cover.", however far down the photos are, and the next one pressed
 * comes up in the cover's place to be dragged (`CoverDrag`). Until it is done
 * the header's way out is Cancel, a step back, as Escape is.
 *
 * An album whose read answers 404 was deleted elsewhere, or is no longer
 * theirs to see, while the page's list still held it: the body says so and
 * `onGone` tells the page.
 */
export function AlbumPane({
  albumId,
  back,
  onAdd,
  onRename,
  onDelete,
  onGone,
}: {
  albumId: string;
  /** Back to the albums; left out over another page, whose arrow it has. */
  back?: { to: string; onBack: () => void };
  onAdd: () => void;
  onRename: (album: PhotoAlbum) => void;
  onDelete: (album: PhotoAlbum) => void;
  /** The album's read answered 404: it is gone. */
  onGone: () => void;
}) {
  const albumQuery = usePhotoAlbum(albumId);
  const deleted = albumQuery.isError && statusOf(albumQuery.error) === 404;
  const album = deleted ? undefined : albumQuery.data;
  // Its name stands when its own read fails.
  const listed = useListedAlbum(albumId);
  const title = (album ?? (deleted ? undefined : listed))?.title;
  useEffect(() => {
    if (deleted) onGone();
  }, [deleted, onGone]);
  const remove = useRemoveAlbumPhoto();
  const viewing = useOpenPhoto(album?.photos);
  const [removing, setRemoving] = useState<AlbumPhoto | null>(null);
  // The photo a write is running on, dimmed in place.
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null);
  const count = album ? albumLength(album) : 0;
  // An album opens on its cover, and one being read has the cover's place.
  const onCover = album ? count > 0 : albumQuery.isPending;

  const frame = usePaneFrame();
  const pane = useRef<HTMLDivElement | null>(null);
  const cancel = useRef<HTMLButtonElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const coverBox = useRef<HTMLDivElement | null>(null);
  const cover = useChangeCover({
    album,
    scroll: {
      at: () => scroller.current?.scrollTop ?? 0,
      to: (top) => scroller.current?.scrollTo?.({ top }),
    },
    onFailed: (error) => failed(PHOTOS_WRITE_FAILED.cover, error),
  });
  const { step, placing } = cover;
  // The header has no way out of its own meanwhile, for Escape to take.
  useEscapeOut(step && frame?.top ? cover.back : null);

  // Each step takes away what was pressed to reach it, and the focus with it.
  const lastStep = useRef(step);
  useEffect(() => {
    if (step === lastStep.current) return;
    lastStep.current = step;
    const at = document.activeElement;
    const kept = pane.current?.contains(at) && !scroller.current?.contains(at);
    if (kept) return;
    (step ? cancel : pane).current?.focus({ preventScroll: true });
  }, [step]);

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
          icon: "edit",
          onSelect: () => onRename(album),
        },
        ...(album.photos.length > 0
          ? [
              {
                label: PHOTOS_COPY.changeCover,
                icon: "addPhoto" as const,
                onSelect: cover.pick,
              },
            ]
          : []),
        "separator",
        {
          label: PHOTOS_COPY.deleteAlbum,
          icon: "delete",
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
            icon: "copy" as const,
            onSelect: () => void copyImage(photo.url),
          },
        ]
      : []),
    {
      label: PHOTOS_COPY.download,
      icon: "download",
      // The link's own `Content-Disposition` names the file.
      onSelect: () => downloadPhotos([{ url: photo.url, filename: "" }], null),
    },
    ...(album?.can_edit
      ? [
          ...(photo.id === album.cover_photo_id
            ? []
            : [
                {
                  label: PHOTOS_COPY.makeCover,
                  icon: "addPhoto" as const,
                  onSelect: () => cover.place(photo),
                },
              ]),
          "separator" as const,
          {
            label: PHOTOS_COPY.removeFromAlbum,
            icon: "delete" as const,
            danger: true,
            onSelect: () => setRemoving(photo),
          },
        ]
      : []),
  ];

  let body;
  if (albumQuery.isPending) {
    body = (
      <Skeleton label={PHOTOS_COPY.loadingAlbum}>
        <AlbumWordsSkeleton />
        <SquaresSkeleton />
      </Skeleton>
    );
  } else if (deleted) {
    body = <EmptyLine line={PHOTOS_COPY.albumGone} />;
  } else if (!album) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.albumLoadFailed}
        error={albumQuery.error}
        retrying={albumQuery.isFetching}
        onRetry={() => void albumQuery.refetch()}
      />
    );
  } else if (count === 0) {
    body = (
      <>
        <AlbumName album={album} />
        <EmptyPlace place="album" onAdd={onAdd} />
      </>
    );
  } else {
    body = (
      <>
        <AlbumWords album={album} count={count} placing={placing !== null} />
        <div className={cn(placing && "fr:opacity-framed-rest")}>
          <AlbumGrid
            scroller={scroller}
            read={albumQuery}
            count={count}
            onReadFailed={readFailed}
          >
            {(photo, index, roomClass) => {
              const name = MESSAGE_WORDS.showPhoto(index + 1, count);
              return (
                <TileMenu
                  name={name}
                  busy={busyPhoto === photo.id}
                  entries={step ? [] : photoEntries(photo)}
                  className={roomClass}
                >
                  <button
                    type="button"
                    aria-label={name}
                    {...{ [ALBUM_TILE_ATTRIBUTE]: photo.id }}
                    onClick={() =>
                      step ? cover.place(photo) : viewing.show(index)
                    }
                    className={cn(
                      "fr:block fr:w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0",
                      PHOTO_CORNER_CLASS,
                      FOCUS_CLASS,
                    )}
                  >
                    <PhotoSquare picture={<AlbumImage photo={photo} />} />
                  </button>
                </TileMenu>
              );
            }}
          </AlbumGrid>
        </div>
        <AlbumViewer
          read={albumQuery}
          count={count}
          index={
            viewing.index !== null && viewing.index < count
              ? viewing.index
              : null
          }
          albumTitle={album.title}
          onIndex={viewing.show}
          onClose={viewing.close}
          onReadFailed={readFailed}
        />
      </>
    );
  }

  let action;
  if (step) {
    action = (
      <>
        <Button
          label={CONTROL_WORDS.cancel}
          ref={cancel}
          variant="quiet"
          onClick={cover.back}
        />
        {placing ? (
          <Button
            label={PHOTOS_COPY.makeCover}
            variant="main"
            pending={cover.saving}
            onClick={() => void cover.save()}
          />
        ) : null}
      </>
    );
  } else if (!deleted) {
    action = (
      <Button label={PHOTOS_COPY.addPhotos} variant="main" onClick={onAdd} />
    );
  }

  return (
    <Pane>
      {/* The cover is the pane's, behind its header and its body. */}
      <div
        ref={pane}
        tabIndex={-1}
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:outline-none"
      >
        {onCover ? (
          <AlbumCover ref={coverBox} album={album}>
            {placing ? (
              <CoverDrag
                key={placing.photo.id}
                photo={placing.photo}
                focus={placing.focus}
                onMoved={cover.move}
              />
            ) : null}
          </AlbumCover>
        ) : null}
        {/* While the cover is changed, Cancel is the one way out. */}
        <PaneFrameContext value={step && !frame?.aside ? null : frame}>
          <PaneHeader
            {...(step
              ? {
                  title:
                    step === "pick"
                      ? PHOTOS_COPY.pickCover
                      : PHOTOS_COPY.changeCover,
                }
              : {
                  title: title ?? PHOTOS_COPY.title,
                  // Large over the photos, so it is said once.
                  titleHidden: album !== undefined || albumQuery.isPending,
                  back,
                  more,
                })}
            action={action}
            className="fr:relative fr:z-sticky"
          />
        </PaneFrameContext>
        <PaneBody
          ref={scroller}
          keep={`photos:${albumId}`}
          // A cover being dragged is under it, and takes the pointer.
          inert={placing !== null}
          onScroll={({ currentTarget: { scrollTop } }) => {
            if (coverBox.current)
              coverBox.current.style.transform = `translateY(${-scrollTop}px)`;
          }}
          // What scrolls up over the cover goes as it nears the header.
          className={cn(
            "fr:relative",
            onCover && "fr:mask-t-from-95% fr:mask-t-to-100%",
          )}
        >
          {body}
        </PaneBody>
        <ConfirmDialog
          words={
            removing
              ? removeAlbumPhotoConfirm(removing.source === "chat")
              : null
          }
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            if (removing) void removePhoto(removing);
          }}
        />
      </div>
    </Pane>
  );
}
