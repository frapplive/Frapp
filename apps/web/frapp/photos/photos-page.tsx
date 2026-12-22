"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  useDeletePhotoAlbum,
  usePhotoAlbums,
  type PhotoAlbum,
  type PhotoAlbumSummary,
} from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { failureLine } from "@repo/hooks/error-copy";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  DOCKED_PANELS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  WEB_ADDRESS_PARAMS,
  deleteAlbumConfirm,
  nothingForLine,
  photoCountLabel,
  searchAlbumsLabel,
} from "@repo/validation";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { toastLine } from "../root/toast-bridge";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useRecordBack } from "../shell/place-address";
import { useShellAccess } from "../shell/use-shell-access";
import { warmsAddress } from "../shell/warms-address";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { AddPhotosPane } from "./add-photos";
import {
  AlbumTitleDialog,
  ConfirmDialog,
  type AlbumTitleAsk,
} from "./album-dialogs";
import { AlbumPane } from "./album-pane";
import {
  ALBUM_GRID_CLASS,
  PHOTO_CORNER_CLASS,
  PhotoSquare,
} from "./photo-square";
import { TileMenu } from "./tile-menu";

const A = WEB_ADDRESS_PARAMS.photos;
const ADD_PANEL = DOCKED_PANELS.photos.add;

/**
 * Photos in the new Frapp (3H, #7694; P3HPhotos): under More on web. The
 * chapter's albums as a grid of covers, newest first, each with its title and
 * "12 photos", because a photo is the one thing in Frapp a member finds by
 * looking rather than by reading (Google Photos' Albums, GroupMe's Gallery).
 * The header holds search over the titles and **New album**, which asks for a
 * title and goes straight into the new album's Add photos, as today.
 *
 * An album opens in place of the grid at `?album=<id>` (`AlbumPane`), and its
 * Add photos turns that pane to the add flow at `&panel=add`
 * (`AddPhotosPane`): today's addresses (`spec/ui/web-dashboard/README.md`
 * § Addresses), so a link, a chat's album offer and Back all keep working.
 * Opening pushes the address and the back crumb goes Back over it
 * (`@/lib/address/address`). An address the read in hand doesn't hold is read
 * again once before it is called gone (`useGoneAfterRecheck`); a gone album
 * says so in one line where the covers are.
 *
 * Every member reads every album and may make one. The album's maker or
 * whoever manages albums (`can_edit`) gets a cover's menu, a right click or
 * its "...": Rename, then Delete album, red and last. A council has no
 * albums: the shell draws no door to it and its gate moves a council on.
 */
export function PhotosPage() {
  const router = useRouter();
  const page = shellPage(PLACE_PATHS.photos);
  const onClose = page.closes ? () => router.push(CHAT_PATH) : undefined;
  const { access } = useShellAccess();
  const albumsQuery = usePhotoAlbums({ enabled: access.kind !== "council" });
  const deleteAlbum = useDeletePhotoAlbum();
  const [asking, setAsking] = useState<AlbumTitleAsk | null>(null);
  const [deleting, setDeleting] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useKeptView("photos:search", "");

  const params = useSearchParams();
  const openId = params.get(A.album);
  const adding = openId !== null && params.get(A.panel) === ADD_PANEL;
  // Opening pushes the address and closing goes Back over it, so Back never
  // reopens what was closed (`@/lib/address/address`).
  const openAlbum = (id: string) =>
    pushAddress({ [A.album]: id, [A.panel]: null });
  const albumBack = useRecordBack({
    to: PHOTOS_COPY.title,
    onBack: () => closeAddress([A.album, A.panel]),
  });
  const openAdd = () => pushAddress({ [A.panel]: ADD_PANEL });
  const closeAdd = () => closeAddress([A.panel]);

  const albums = albumsQuery.data;
  const listed = albums?.find((album) => album.id === openId) ?? null;
  const gone = useGoneAfterRecheck(openId, albumsQuery, (data, id) =>
    data.some((album) => album.id === id),
  );
  // An album whose own read answered 404 (deleted elsewhere while this list
  // still held it) is as dead as one the list doesn't hold.
  const [readGoneId, setReadGoneId] = useState<string | null>(null);
  const dead = openId !== null && (gone || readGoneId === openId);
  // A dead album leaves the address, and the page says so in one line until
  // another album opens (`spec/ui/web-dashboard/README.md` § Addresses).
  const [deadAlbum, setDeadAlbum] = useState<string | null>(null);
  if (dead && deadAlbum !== openId) setDeadAlbum(openId);
  if (openId !== null && !dead && deadAlbum !== null) setDeadAlbum(null);
  useEffect(() => {
    if (dead) replaceAddress({ [A.album]: null, [A.panel]: null });
  }, [dead]);
  const refetchAlbums = albumsQuery.refetch;
  const albumReadGone = useCallback(() => {
    setReadGoneId(openId);
    // The list still has it; read it again so its cover goes too.
    void refetchAlbums();
  }, [openId, refetchAlbums]);

  async function removeAlbum(album: { id: string; title: string }) {
    setDeleting(null);
    setBusyId(album.id);
    try {
      await deleteAlbum.mutateAsync(album.id);
      if (openId === album.id) albumBack.onBack();
    } catch (error) {
      errorToast({
        line: toastLine(
          failureLine(error, PHOTOS_WRITE_FAILED.delete, {
            serverWritesForMembers: true,
          }),
          null,
        ),
        track: "photos-page: toast line",
      });
    } finally {
      setBusyId(null);
    }
  }

  function created(album: PhotoAlbum) {
    setAsking(null);
    // Straight into the new album and its Add photos ("a title, then Add
    // photos"); Back steps out of each.
    openAlbum(album.id);
    openAdd();
  }

  const rename = (album: { id: string; title: string }) =>
    setAsking({ kind: "rename", album: { id: album.id, title: album.title } });

  const dialogs = (
    <>
      <AlbumTitleDialog
        ask={asking}
        onClose={() => setAsking(null)}
        onCreated={created}
      />
      <ConfirmDialog
        words={deleting ? deleteAlbumConfirm(deleting.title) : null}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void removeAlbum(deleting);
        }}
      />
    </>
  );

  // An album open: it takes the page, with a crumb back to Photos.
  if (openId !== null && !dead) {
    const knownTitle = listed?.title ?? null;
    return (
      <>
        <Pane>
          {adding ? (
            <AddPhotosPane
              key={`add-${openId}`}
              albumId={openId}
              albumTitle={knownTitle ?? PHOTOS_COPY.title}
              onBack={closeAdd}
              onDone={closeAdd}
              onClose={onClose}
            />
          ) : (
            <AlbumPane
              key={openId}
              albumId={openId}
              knownTitle={knownTitle}
              back={albumBack}
              onAdd={openAdd}
              onRename={rename}
              onDelete={(album) =>
                setDeleting({ id: album.id, title: album.title })
              }
              onGone={albumReadGone}
              onClose={onClose}
            />
          )}
        </Pane>
        {dialogs}
      </>
    );
  }

  const typed = query.trim();
  const shown = typed
    ? (albums ?? []).filter((album) => matchesWordStarts(album.title, typed))
    : (albums ?? []);

  let body;
  if (albumsQuery.isPending) {
    body = <AlbumsSkeleton />;
  } else if (!albums) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.loadFailed}
        error={albumsQuery.error}
        retrying={albumsQuery.isFetching}
        onRetry={() => void albumsQuery.refetch()}
      />
    );
  } else if (albums.length === 0) {
    // One line where the covers go; the header's New album is the way in.
    body = <EmptyLine>{PHOTOS_COPY.emptyChapter}</EmptyLine>;
  } else if (shown.length === 0) {
    body = <EmptyLine>{nothingForLine(typed)}</EmptyLine>;
  } else {
    body = (
      <ul role="list" className={ALBUM_GRID_CLASS}>
        {shown.map((album) => (
          <AlbumTile
            key={album.id}
            album={album}
            busy={busyId === album.id}
            onOpen={() => openAlbum(album.id)}
            onRename={() => rename(album)}
            onDelete={() => setDeleting({ id: album.id, title: album.title })}
          />
        ))}
      </ul>
    );
  }

  return (
    <>
      <Pane>
        <PaneHeader
          title={page.title}
          search={
            albums && albums.length > 0
              ? {
                  value: query,
                  onChange: setQuery,
                  placeholder: searchAlbumsLabel(albums.length),
                }
              : undefined
          }
          action={
            <NewButton
              thing="album"
              onClick={() => setAsking({ kind: "create" })}
            />
          }
          onClose={onClose}
        />
        <PaneBody keep="photos">
          {deadAlbum !== null ? (
            // An album the address names that isn't here (web README § Addresses).
            <p
              role="status"
              className="fr:m-0 fr:text-label fr:text-text-muted"
            >
              {PHOTOS_COPY.albumGone}
            </p>
          ) : null}
          {body}
        </PaneBody>
      </Pane>
      {dialogs}
    </>
  );
}

/**
 * One album: its cover cropped square, its title, and "12 photos" under it.
 * An album with no photos draws the photo symbol on the neutral step.
 */
function AlbumTile({
  album,
  busy,
  onOpen,
  onRename,
  onDelete,
}: {
  album: PhotoAlbumSummary;
  busy: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <TileMenu
      name={album.title}
      busy={busy}
      entries={
        album.can_edit
          ? [
              {
                label: PHOTOS_COPY.rename,
                icon: <S.edit aria-hidden="true" />,
                onSelect: onRename,
              },
              "separator",
              {
                label: PHOTOS_COPY.deleteAlbum,
                icon: <S.delete aria-hidden="true" />,
                danger: true,
                onSelect: onDelete,
              },
            ]
          : []
      }
    >
      <button
        type="button"
        {...warmsAddress(
          `${PLACE_PATHS.photos}?${A.album}=${encodeURIComponent(album.id)}`,
        )}
        onClick={onOpen}
        className={cn(
          "fr:flex fr:w-full fr:min-w-0 fr:cursor-pointer fr:flex-col fr:gap-2 fr:border-0 fr:bg-transparent fr:p-0 fr:text-left",
          PHOTO_CORNER_CLASS,
          FOCUS_CLASS,
        )}
      >
        <PhotoSquare photo={album.cover ?? null} />
        <span className="fr:min-w-0">
          <span className="fr:block fr:truncate fr:text-body fr:font-semibold fr:text-text">
            {album.title}
          </span>
          <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted fr:tabular-nums">
            {photoCountLabel(album.photo_count)}
          </span>
        </span>
      </button>
    </TileMenu>
  );
}

/** Covers standing in for albums while the list loads. */
function AlbumsSkeleton() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <ul role="list" className={ALBUM_GRID_CLASS}>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="fr:flex fr:flex-col fr:gap-2">
            <span
              className={cn(
                "fr:block fr:aspect-square fr:w-full fr:bg-fill-active",
                PHOTO_CORNER_CLASS,
              )}
            />
            <SkeletonLine width="long" />
            <SkeletonLine size="meta" width="short" />
          </li>
        ))}
      </ul>
    </Skeleton>
  );
}
