import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  useDeletePhotoAlbum,
  usePhotoAlbums,
  type PhotoAlbum,
  type PhotoAlbumSummary,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { hasCover, type StillAlbum } from "@repo/hooks/kept-lists";
import { useStillAlbums } from "@repo/hooks/still-list";
import { useWarmRecord } from "@repo/hooks/place-reads";
import {
  deleteAlbumConfirm,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { albumPath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { size, space } from "@repo/theme/phone";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Screen } from "../ui/screen";
import { actionFailure, useFailureToast } from "@repo/ui/phone/failure-toast";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import type { AlbumTitleAsk } from "@repo/hooks/use-album-title-form";
import {
  AlbumTitleDialog,
  ConfirmDialog,
  type ConfirmAsk,
} from "./album-dialogs";
import { AlbumTile, AlbumTileBar } from "@repo/ui/phone/album-tile";
import { AlbumImage, gridRows } from "./album-image";

/** Albums a line under the newest, as Google Photos and Apple Photos list them. */
const ALBUM_COLUMNS = 2;

/**
 * Photos on the phone (#7694; `spec/behavior/photos.md` § Screens), from
 * its tile on the Chapter tab: the chapter's albums, newest first, each its
 * cover with its title and "12 photos" on it (`AlbumTile`). The newest is
 * across the page and the rest two to a line. Web's page
 * (`apps/web/frapp/photos/photos-page.tsx`) has the same albums and words.
 *
 * New album is the bar's button, for every member: a title, then the
 * new album opens straight into Add photos (`albumPath(id, { add: true })`),
 * as today. An album its maker or an `albums:manage` holder may edit
 * (`can_edit`) has a long press: Rename, then Delete album, red, last and
 * confirmed. Offline, those rows stay and say why they can't be done.
 *
 * A council has no albums: its tab has no Photos tile, and the
 * gate sends it away from this route (`CHAPTER_ONLY_PATHS`).
 */
export function PhotosScreen() {
  const open = useShellNav();
  const warm = useWarmRecord();
  const { chapter } = useShellAccess();
  const albums = usePhotoAlbums();
  // Until the albums are in, the names this phone kept: a cover and what may
  // be changed come with the read.
  const { still, unread } = useStillAlbums(albums);
  const shown: StillAlbum[] | undefined = albums.data ?? still ?? undefined;
  useFailureToast(
    unread ? actionFailure(unread.error, PHOTOS_COPY.loadFailed) : null,
    { track: "photos: read failed", retry: unread?.retry },
  );
  const remove = useDeletePhotoAlbum();
  const { writeBlockedReason } = useConnection();
  const [asking, setAsking] = useState<AlbumTitleAsk | null>(null);
  const [confirming, setConfirming] = useState<ConfirmAsk | null>(null);

  const askDelete = (album: PhotoAlbumSummary) => {
    const words = deleteAlbumConfirm(album.title);
    setConfirming({
      ...words,
      run: async () => {
        try {
          await remove.mutateAsync(album.id);
        } catch (error) {
          errorToast({
            line: failureLine(error, PHOTOS_WRITE_FAILED.delete, {
              serverWritesForMembers: true,
            }),
            track: "photos-screen: photos failure",
          });
        }
      },
    });
  };

  const entriesFor = (album: PhotoAlbumSummary): MenuEntry[] =>
    album.can_edit
      ? [
          {
            label: PHOTOS_COPY.rename,
            icon: "edit",
            detail: writeBlockedReason ?? undefined,
            disabled: Boolean(writeBlockedReason),
            onSelect: () =>
              setAsking({
                kind: "rename",
                album: { id: album.id, title: album.title },
              }),
          },
          "separator",
          {
            label: PHOTOS_COPY.deleteAlbum,
            icon: "delete",
            danger: true,
            detail: writeBlockedReason ?? undefined,
            disabled: Boolean(writeBlockedReason),
            onSelect: () => askDelete(album),
          },
        ]
      : [];

  const created = (album: PhotoAlbum) => {
    setAsking(null);
    open(albumPath(album.id, { add: true }));
  };

  let body;
  if (albums.isError && shown === undefined) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.loadFailed}
        error={albums.error}
        retrying={albums.isFetching}
        onRetry={() => void albums.refetch()}
      />
    );
  } else if (shown === undefined) {
    body = <AlbumsSkeleton />;
  } else if (shown.length === 0) {
    body = (
      <EmptyPlace place="photos" onAdd={() => setAsking({ kind: "create" })} />
    );
  } else {
    const tile = (album: StillAlbum, lead = false) => (
      <AlbumTile
        key={album.id}
        title={album.title}
        photos={album.photo_count}
        limitedTo={album.limited_to?.name}
        lead={lead}
        cover={
          album.cover ? (
            <AlbumImage
              image={album.cover}
              cacheId={album.cover_photo_id ?? `cover:${album.id}`}
              focus={album.cover_focus}
            />
          ) : hasCover(album) ? (
            // On its way: the tile's own fill, under the same words.
            <></>
          ) : null
        }
        entries={entriesFor(album)}
        onPress={() => open(albumPath(album.id))}
        onPressIn={() => warm({ kind: "album", id: album.id })}
      />
    );
    // An album nobody has filled is no bigger than the rest.
    const lead = shown[0] && hasCover(shown[0]) ? shown[0] : null;
    const rest = lead ? shown.slice(1) : shown;
    body = (
      <View style={styles.grid}>
        {lead ? tile(lead, true) : null}
        {gridRows(rest, ALBUM_COLUMNS).map((row) => (
          <View key={row[0]!.id} style={styles.line}>
            {row.map((album) => tile(album))}
            {row.length < ALBUM_COLUMNS ? <View style={styles.blank} /> : null}
          </View>
        ))}
      </View>
    );
  }

  return (
    <Screen
      bar={{
        backTo: chapter?.name ?? undefined,
        main: {
          label: PHOTOS_COPY.newAlbum,
          symbol: "plus",
          onPress: () => setAsking({ kind: "create" }),
        },
      }}
      refreshable
      keep="photos"
      header={<Header title={PHOTOS_COPY.title} picture="camera" />}
    >
      {body}
      <AlbumTitleDialog
        ask={asking}
        onClose={() => setAsking(null)}
        onCreated={created}
      />
      <ConfirmDialog ask={confirming} onClose={() => setConfirming(null)} />
    </Screen>
  );
}

/** Photos loading: covers in the grid's own places, so nothing jumps. */
function AlbumsSkeleton() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <View style={styles.grid}>
        <AlbumTileBar lead />
        <View style={styles.line}>
          <AlbumTileBar />
          <AlbumTileBar />
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space[3], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[3] },
  blank: { flex: 1 },
});
