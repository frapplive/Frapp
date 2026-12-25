"use client";

import { useEffect, useRef, useState } from "react";
import {
  albumLength,
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type CoverFocus,
  type PhotoAlbum,
} from "@repo/hooks";
import { statusOf } from "@repo/api-sdk";
import { COVER_MIDDLE, wholeFocus } from "@repo/hooks/album-look";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  removeAlbumPhotoConfirm,
} from "@repo/validation";
import { downloadPhotos } from "../chat/message-menu";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmptyPlace } from "../ui/empty-place";
import { FOCUS_CLASS } from "../ui/focus";
import { canCopyImages, copyImage } from "../ui/copy-image";
import type { MenuEntry } from "../ui/menu";
import { PaneBody } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonWords } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ConfirmDialog } from "./album-dialogs";
import { AlbumGrid } from "./album-grid";
import { AlbumCover, AlbumName, AlbumWords } from "./album-poster";
import { ALBUM_TILE_ATTRIBUTE, AlbumViewer } from "./album-viewer";
import { SquaresSkeleton } from "./add-photos";
import { CoverDrag } from "./cover-drag";
import { PHOTO_CORNER_CLASS, PhotoSquare } from "./photo-square";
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
 * Change cover's two steps: a photo is picked, then dragged into place. A
 * photo's own Make cover starts at the second.
 */
type CoverStep =
  | { step: "pick" }
  | { step: "place"; photo: AlbumPhoto; focus: CoverFocus; picked: boolean };

/**
 * One album (`spec/behavior/photos.md` § Screens), in place of the grid with
 * a back crumb to Photos, at `?album=<id>` as today: its cover across the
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
 * Change cover is a pick, as Google Photos' "Set album cover" is: the header
 * says "Pick a photo for the cover.", however far down the photos are, and the
 * next one pressed comes up in the cover's place to be dragged to the part of
 * it to hold in view (`CoverDrag`). Until it is done the header's way out is
 * Cancel, a step back, as Escape is, and Make cover keeps it.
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
  onClose,
}: {
  albumId: string;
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
  const deleted = albumQuery.isError && statusOf(albumQuery.error) === 404;
  const album = deleted ? undefined : albumQuery.data;
  useEffect(() => {
    if (deleted) onGone();
  }, [deleted, onGone]);
  const update = useUpdatePhotoAlbum();
  const remove = useRemoveAlbumPhoto();
  const [viewing, setViewing] = useState<number | null>(null);
  const [cover, setCover] = useState<CoverStep | null>(null);
  const [removing, setRemoving] = useState<AlbumPhoto | null>(null);
  // The photo a write is running on, dimmed in place.
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null);
  const count = album ? albumLength(album) : 0;
  const step = cover?.step ?? null;
  const placing = cover?.step === "place" ? cover : null;

  const pane = useRef<HTMLDivElement | null>(null);
  const cancel = useRef<HTMLButtonElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const coverBox = useRef<HTMLDivElement | null>(null);
  // Where the page was before a cover came up at its top, for going back.
  const pickedFrom = useRef(0);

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

  function placeCover(photo: AlbumPhoto, picked: boolean) {
    pickedFrom.current = scroller.current?.scrollTop ?? 0;
    scroller.current?.scrollTo?.({ top: 0 });
    setCover({
      step: "place",
      photo,
      picked,
      // The cover there is starts where it is held.
      focus:
        (photo.id === album?.cover_photo_id ? album.cover_focus : null) ??
        COVER_MIDDLE,
    });
  }

  function stepBack() {
    if (!placing) return setCover(null);
    setCover(placing.picked ? { step: "pick" } : null);
    scroller.current?.scrollTo?.({ top: pickedFrom.current });
  }

  async function makeCover({
    photo,
    focus,
  }: {
    photo: AlbumPhoto;
    focus: CoverFocus;
  }) {
    try {
      await update.mutateAsync({
        id: albumId,
        cover_photo_id: photo.id,
        cover_focus: wholeFocus(focus),
      });
      setCover(null);
    } catch (error) {
      failed(PHOTOS_WRITE_FAILED.cover, error);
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
        ...(album.photos.length > 0
          ? [
              {
                label: PHOTOS_COPY.changeCover,
                icon: <S.addPhoto aria-hidden="true" />,
                onSelect: () => setCover({ step: "pick" }),
              },
            ]
          : []),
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
          ...(photo.id === album.cover_photo_id
            ? []
            : [
                {
                  label: PHOTOS_COPY.makeCover,
                  icon: <S.addPhoto aria-hidden="true" />,
                  onSelect: () => placeCover(photo, false),
                },
              ]),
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
      <Skeleton label={PHOTOS_COPY.loadingAlbum}>
        <SkeletonWords size="display" width="medium" />
        <SquaresSkeleton />
      </Skeleton>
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
                  key={photo.id}
                  name={name}
                  busy={busyPhoto === photo.id}
                  entries={cover ? [] : photoEntries(photo)}
                  className={roomClass}
                >
                  <button
                    type="button"
                    aria-label={name}
                    {...{ [ALBUM_TILE_ATTRIBUTE]: photo.id }}
                    onClick={() =>
                      cover ? placeCover(photo, true) : setViewing(index)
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
            }}
          </AlbumGrid>
        </div>
        <AlbumViewer
          read={albumQuery}
          count={count}
          index={viewing !== null && viewing < count ? viewing : null}
          albumTitle={album.title}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onReadFailed={readFailed}
        />
      </>
    );
  }

  let action;
  if (cover) {
    action = (
      <>
        <Button ref={cancel} variant="quiet" onClick={stepBack}>
          {CONTROL_WORDS.cancel}
        </Button>
        {placing ? (
          <Button
            variant="main"
            pending={update.isPending}
            onClick={() => void makeCover(placing)}
          >
            {PHOTOS_COPY.makeCover}
          </Button>
        ) : null}
      </>
    );
  } else if (!deleted) {
    action = (
      <Button variant="main" onClick={onAdd}>
        {PHOTOS_COPY.addPhotos}
      </Button>
    );
  }

  return (
    // The cover is the pane's, behind its header and its body.
    <div
      ref={pane}
      tabIndex={-1}
      onKeyDown={cover ? paneEscape(stepBack) : undefined}
      className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:outline-none"
    >
      {album && count > 0 ? (
        <AlbumCover ref={coverBox} album={album}>
          {placing ? (
            <CoverDrag
              key={placing.photo.id}
              photo={placing.photo}
              focus={placing.focus}
              onMoved={(focus) =>
                setCover((now) =>
                  now?.step === "place" ? { ...now, focus } : now,
                )
              }
            />
          ) : null}
        </AlbumCover>
      ) : null}
      <PaneHeader
        {...(step
          ? {
              title:
                step === "pick"
                  ? PHOTOS_COPY.pickCover
                  : PHOTOS_COPY.changeCover,
            }
          : { title: album?.title ?? PHOTOS_COPY.title, back, more, onClose })}
        action={action}
        className="fr:relative fr:z-sticky"
      />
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
          count > 0 && "fr:mask-t-from-95% fr:mask-t-to-100%",
        )}
      >
        {body}
      </PaneBody>
      <ConfirmDialog
        words={
          removing ? removeAlbumPhotoConfirm(removing.source === "chat") : null
        }
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void removePhoto(removing);
        }}
      />
    </div>
  );
}
