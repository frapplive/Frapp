"use client";

import { AlbumsBars } from "./albums-bars";
import { useSearchParams } from "next/navigation";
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
import { hasCover, type StillAlbum } from "@repo/hooks/kept-lists";
import { useStillAlbums } from "@repo/hooks/still-list";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  DOCKED_PANELS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  WEB_ADDRESS_PARAMS,
  deleteAlbumConfirm,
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
import { FrappLoading } from "../shell/system-pages";
import { useShellAccess } from "../shell/use-shell-access";
import { warmsAddress } from "../shell/warms-address";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { actionFailure, useFailureToast } from "@repo/ui/web/failure-toast";
import { ErrorCard } from "@repo/ui/web/error-card";
import { errorToast } from "@repo/ui/web/toast";
import { AddPhotosPane } from "./add-photos";
import type { AlbumTitleAsk } from "@repo/hooks/use-album-title-form";
import { AlbumTitleDialog, ConfirmDialog } from "./album-dialogs";
import { AlbumPane } from "./album-pane";
import { ALBUM_GRID_CLASS, AlbumTile } from "./album-tile";
import { useRouter } from "@repo/ui/web/page-move";

const A = WEB_ADDRESS_PARAMS.photos;
const ADD_PANEL = DOCKED_PANELS.photos.add;

/**
 * Photos in the new Frapp (3H, #7694; P3HPhotos): under More on web. The
 * chapter's albums as a grid of covers, newest first and largest, each with
 * its title and "12 photos" on it (`AlbumTile`), because a photo is the one
 * thing in Frapp a member finds by looking rather than by reading (Google
 * Photos' Albums, GroupMe's Gallery).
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
 * Every member may make an album, and reads every one but those of the locked
 * channels they aren't in. The album's maker or
 * whoever manages albums (`can_edit`) gets a cover's menu, a right click or
 * its "...": Rename, then Delete album, red and last. A council has no
 * albums: the shell draws no door to it and its gate moves a council on.
 */
export function PhotosPage() {
  // Its own page draws from the kept names while the access check is out
  // (`drawsBeforeCheck`); an album waits.
  const bare = useSearchParams().size === 0;
  return useGateOpen() || bare ? <AlbumsPage /> : <FrappLoading />;
}

function AlbumsPage() {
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

  // Until the albums are in, the names this device kept: a cover and what
  // may be changed come with the read.
  const { still, unread } = useStillAlbums(albumsQuery);
  const albums: StillAlbum[] | undefined =
    albumsQuery.data ?? still ?? undefined;
  useFailureToast(
    unread && openId === null
      ? actionFailure(unread.error, PHOTOS_COPY.loadFailed)
      : null,
    { track: "photos: read failed", retry: unread?.retry },
  );
  const listed = albumsQuery.data?.find((album) => album.id === openId) ?? null;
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

  const albumEntries = (album: PhotoAlbumSummary): MenuEntry[] =>
    album.can_edit
      ? [
          {
            label: PHOTOS_COPY.rename,
            icon: "edit",
            onSelect: () => rename(album),
          },
          "separator",
          {
            label: PHOTOS_COPY.deleteAlbum,
            icon: "delete",
            danger: true,
            onSelect: () => setDeleting({ id: album.id, title: album.title }),
          },
        ]
      : [];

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
    return (
      <>
        <Pane>
          {adding ? (
            <AddPhotosPane
              key={`add-${openId}`}
              albumId={openId}
              albumTitle={listed?.title ?? PHOTOS_COPY.title}
              onBack={closeAdd}
              onDone={closeAdd}
              onClose={onClose}
            />
          ) : (
            <AlbumPane
              key={openId}
              albumId={openId}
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
  if (albumsQuery.isPending && !albums) {
    body = <AlbumsBars />;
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
    body = (
      <EmptyPlace place="photos" onAdd={() => setAsking({ kind: "create" })} />
    );
  } else if (shown.length === 0) {
    body = <NothingFound query={typed} onClear={() => setQuery("")} />;
  } else {
    body = (
      <div className="fr:@container">
        <ul role="list" className={ALBUM_GRID_CLASS}>
          {shown.map((album, index) => (
            <AlbumTile
              key={album.id}
              album={album}
              // An album nobody has filled is no bigger than the rest.
              lead={index === 0 && hasCover(album)}
              busy={busyId === album.id}
              entries={albumEntries(album)}
              warm={warmsAddress(
                `${PLACE_PATHS.photos}?${A.album}=${encodeURIComponent(album.id)}`,
              )}
              onClick={() => openAlbum(album.id)}
            />
          ))}
        </ul>
      </div>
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
