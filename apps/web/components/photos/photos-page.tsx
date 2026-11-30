"use client";

import { Suspense, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import {
  useDeletePhotoAlbum,
  usePhotoAlbums,
  type PhotoAlbum,
  type PhotoAlbumSummary,
} from "@repo/hooks";
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import {
  DOCKED_PANELS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  WEB_ADDRESS_PARAMS,
  deleteAlbumConfirm,
  photoCountLabel,
  photosFailure,
} from "@repo/validation";
import { PhotosGlyph } from "@/components/layout/nav-glyphs";
import { PageActions } from "@/components/layout/page-actions";
import { ErrorState } from "@/components/shared/async-states";
import {
  confirmWords,
  useConfirmDialog,
} from "@/components/shared/confirm-dialog";
import { InlineNote } from "@/components/shared/inline-note";
import {
  ROW_REVEAL,
  RowMenu,
  type RowMenuEntry,
} from "@/components/shared/row-menu";
import { FOCUS_RING } from "@/components/ui/focus";
import { NewButton } from "@/components/ui/new-button";
import {
  useAddressParams,
  useDeadAddressParam,
  useGoneAfterRecheck,
} from "@/lib/address/use-address-params";
import { useTenantKind } from "@/lib/hooks/use-tenant-kind";
import { toast } from "@/lib/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AddPhotosPanel } from "./add-photos-panel";
import { AlbumPanel } from "./album-panel";
import { AlbumTitleDialog, type AlbumTitleAsk } from "./album-title-dialog";
import { PhotoSquare } from "./photo-tile";
import {
  ALBUM_GRID_CLASS,
  AlbumsSectionSkeleton,
  PhotosPageSkeleton,
} from "./photos-skeleton";

const A = WEB_ADDRESS_PARAMS.photos;
const ADD_PANEL = DOCKED_PANELS.photos.add;

/**
 * Photos (#6263, `spec/behavior/photos.md` § Screens): the chapter's albums
 * as a grid of covers, newest first, each with its title and photo count,
 * the way Google Photos' Albums and GroupMe's albums lay them out. **New
 * album** sits in the header; an album opens docked in place of the grid
 * (`/photos?album=<id>`), and its Add photos docks over it (`&panel=add`), so
 * Back walks out of each.
 *
 * Every member reads every album and may make one; the creator or an officer
 * (`can_edit`) gets a cover's menu, right-click or its `⋯`: Rename, then
 * Delete album, red and last.
 */
export function PhotosPage() {
  // The open album is read from the address, and `useSearchParams` needs a
  // boundary of its own.
  return (
    <Suspense fallback={<PhotosPageSkeleton />}>
      <AddressedPhotosPage />
    </Suspense>
  );
}

function AddressedPhotosPage() {
  // A council has no albums; its route gate moves it on, so nothing is read.
  const albumsQuery = usePhotoAlbums({
    enabled: useTenantKind() !== "council",
  });
  const deleteAlbum = useDeletePhotoAlbum();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [asking, setAsking] = useState<AlbumTitleAsk | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  /*
    The address (spec § Addresses): `album=<id>` is the album open in place
    of the grid, pushed, its back arrow closing by the address's rule;
    `panel=add` is its Add photos, pushed over it.
  */
  const address = useAddressParams([A.album, A.panel]);
  const openId = address.values[A.album];
  const adding = openId !== null && address.values[A.panel] === ADD_PANEL;
  const openAlbum = (id: string) =>
    address.open({ [A.album]: id, [A.panel]: null });
  const closeAlbum = () => address.close([A.album, A.panel]);

  const albums = albumsQuery.data;
  const opened = albums?.find((album) => album.id === openId) ?? null;
  const gone = useGoneAfterRecheck(openId, albumsQuery, (data, id) =>
    data.some((album) => album.id === id),
  );
  const deadAlbum = useDeadAddressParam(A.album, openId, gone);

  async function removeAlbum(album: { id: string; title: string }) {
    const ok = await confirm({
      ...confirmWords(deleteAlbumConfirm(album.title)),
      tone: "destructive",
    });
    if (!ok) return;
    setBusyId(album.id);
    try {
      await deleteAlbum.mutateAsync(album.id);
      if (openId === album.id) closeAlbum();
    } catch (error) {
      toast({
        variant: "destructive",
        title: photosFailure(
          PHOTOS_WRITE_FAILED.delete,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      });
    } finally {
      setBusyId(null);
    }
  }

  function created(album: PhotoAlbum) {
    setAsking(null);
    // Straight into the new album and its Add photos, the spec's New album
    // flow ("a title, then Add photos"); Back steps out of each.
    address.open({ [A.album]: album.id, [A.panel]: null });
    address.open({ [A.panel]: ADD_PANEL });
  }

  const startNew = () => setAsking({ kind: "create" });

  let body: ReactNode;
  if (albumsQuery.isPending) {
    body = <AlbumsSectionSkeleton />;
  } else if (albumsQuery.isError && !albums) {
    body = (
      <ErrorState
        title={PHOTOS_COPY.loadFailed}
        description={describeLoadFailure(albumsQuery.error)}
        onRetry={() => void albumsQuery.refetch()}
      />
    );
  } else {
    const list = albums ?? [];
    body = (
      <div className="space-y-3">
        {list.length === 0 ? (
          <InlineNote>{PHOTOS_COPY.emptyChapter}</InlineNote>
        ) : null}
        <ul role="list" className={ALBUM_GRID_CLASS}>
          {list.length === 0 ? (
            // Where the first album would be (rulebook § 5).
            <li>
              <NewAlbumTile onClick={startNew} />
            </li>
          ) : null}
          {list.map((album) => (
            <AlbumTile
              key={album.id}
              album={album}
              busy={busyId === album.id}
              onOpen={() => openAlbum(album.id)}
              onRename={() =>
                setAsking({
                  kind: "rename",
                  album: { id: album.id, title: album.title },
                })
              }
              onDelete={() => void removeAlbum(album)}
            />
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageActions>
        <NewButton type="button" thing="album" onClick={startNew} />
      </PageActions>
      {deadAlbum !== null ? (
        // An album the address names that isn't here (§ Addresses).
        <p role="status" className="text-sm text-muted-foreground">
          {PHOTOS_COPY.albumGone}
        </p>
      ) : null}
      {body}
      <AlbumPanel
        heading={
          openId === null
            ? null
            : { id: openId, title: opened?.title ?? PHOTOS_COPY.title }
        }
        onClose={closeAlbum}
        onAdd={() => address.open({ [A.panel]: ADD_PANEL })}
        onRename={(album) =>
          setAsking({
            kind: "rename",
            album: { id: album.id, title: album.title },
          })
        }
        onDelete={(album) => void removeAlbum(album)}
      />
      <AddPhotosPanel
        album={
          openId === null
            ? null
            : { id: openId, title: opened?.title ?? PHOTOS_COPY.title }
        }
        open={adding}
        onClose={() => address.close([A.panel])}
      />
      <AlbumTitleDialog
        ask={asking}
        onClose={() => setAsking(null)}
        onCreated={created}
      />
      {confirmDialog}
    </div>
  );
}

/** The empty chapter's first tile: New album where the first cover would be. */
function NewAlbumTile({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("group block w-full space-y-2 text-left", FOCUS_RING)}
    >
      <span className="flex aspect-square w-full items-center justify-center rounded-md border border-dashed border-control-edge text-muted-foreground transition-colors group-hover:bg-card-hover group-hover:text-foreground">
        <Plus className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="block text-sm font-semibold text-muted-foreground group-hover:text-foreground">
        {PHOTOS_COPY.newAlbum}
      </span>
    </button>
  );
}

/**
 * One album: its cover cropped square, its title, and "12 photos" under it.
 * An album with nothing to show draws the photos glyph on the neutral step.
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
  const tile = (menuButton: ReactNode) => (
    <li
      className={cn(
        "group relative min-w-0 transition-opacity",
        busy && "pointer-events-none opacity-50",
      )}
      aria-busy={busy || undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "block w-full space-y-2 rounded-md text-left",
          FOCUS_RING,
        )}
      >
        {album.cover ? (
          <PhotoSquare
            photo={album.cover}
            className="transition-opacity group-hover:opacity-90"
          />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center rounded-md bg-surface-1 text-muted-foreground">
            <PhotosGlyph className="h-6 w-6" />
          </span>
        )}
        <span className="block min-w-0">
          <span className="block truncate text-sm font-semibold text-foreground">
            {album.title}
          </span>
          <span className="block text-caption tabular-nums text-muted-foreground">
            {photoCountLabel(album.photo_count)}
          </span>
        </span>
      </button>
      {menuButton ? (
        <span
          className={cn(
            "absolute right-1.5 top-1.5 rounded-md bg-black/55 text-white has-[[data-state=open]]:opacity-100",
            ROW_REVEAL,
          )}
        >
          {menuButton}
        </span>
      ) : null}
    </li>
  );
  if (!album.can_edit) return tile(null);
  const entries: RowMenuEntry[] = [
    {
      type: "item",
      key: "rename",
      label: PHOTOS_COPY.rename,
      onSelect: onRename,
    },
    { type: "separator", key: "sep" },
    {
      type: "item",
      key: "delete",
      label: PHOTOS_COPY.deleteAlbum,
      destructive: true,
      onSelect: onDelete,
    },
  ];
  return (
    <RowMenu entries={entries} label={`More for ${album.title}`}>
      {(menuButton) => tile(menuButton)}
    </RowMenu>
  );
}
