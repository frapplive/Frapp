import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useDeletePhotoAlbum,
  usePhotoAlbums,
  type PhotoAlbum,
  type PhotoAlbumSummary,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { useWarmRecord } from "@repo/hooks/place-reads";
import {
  deleteAlbumConfirm,
  photoCountLabel,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { albumPath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { IconButton } from "../ui/button";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { LongPress, type MenuEntry } from "../ui/menu";
import { Screen } from "../ui/screen";
import { ErrorCard, Skeleton, SkeletonWords } from "../ui/states";
import { errorToast } from "../ui/toast";
import {
  AlbumTitleDialog,
  ConfirmDialog,
  type AlbumTitleAsk,
  type ConfirmAsk,
} from "./album-dialogs";
import { gridRows, PhotoSquare } from "./photo-square";

/** Albums a line on Photos (P3HPhonePhotos), as Google Photos and Apple Photos list them. */
const ALBUM_COLUMNS = 2;

/**
 * Photos on the phone (#7694; `spec/behavior/photos.md` § Screens), from
 * its row on the chapter's page (P3HPhoneChapter): the chapter's albums,
 * newest first, two to a line, each its cover, its title and "12 photos"
 * (P3HPhonePhotos). Web's page (`apps/web/frapp/photos/photos-page.tsx`)
 * has the same albums and words.
 *
 * New album is the header's glass plus, for every member: a title, then the
 * new album opens straight into Add photos (`albumPath(id, { add: true })`),
 * as today. An album its maker or an `albums:manage` holder may edit
 * (`can_edit`) has a long press: Rename, then Delete album, red, last and
 * confirmed. Offline, those rows stay and say why they can't be done.
 *
 * A council has no albums: its chapter's page draws no Photos row, and the
 * gate sends it away from this route (`CHAPTER_ONLY_PATHS`).
 */
export function PhotosScreen() {
  const open = useShellNav();
  const warm = useWarmRecord();
  const { chapter } = useShellAccess();
  const albums = usePhotoAlbums();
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
  if (albums.isError && albums.data === undefined) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.loadFailed}
        error={albums.error}
        retrying={albums.isFetching}
        onRetry={() => void albums.refetch()}
      />
    );
  } else if (albums.data === undefined) {
    body = <AlbumsSkeleton />;
  } else if (albums.data.length === 0) {
    body = (
      <EmptyPlace place="photos" onAdd={() => setAsking({ kind: "create" })} />
    );
  } else {
    body = (
      <View style={styles.grid}>
        {gridRows(albums.data, ALBUM_COLUMNS).map((row) => (
          <View key={row[0]!.id} style={styles.line}>
            {row.map((album) => (
              <AlbumTile
                key={album.id}
                album={album}
                entries={entriesFor(album)}
                onOpen={() => open(albumPath(album.id))}
                onPressIn={() => warm({ kind: "album", id: album.id })}
              />
            ))}
            {row.length < ALBUM_COLUMNS ? <View style={styles.cell} /> : null}
          </View>
        ))}
      </View>
    );
  }

  return (
    <Screen
      refreshable
      keep="photos"
      header={
        <Header
          lead="back"
          backTo={chapter?.name ?? undefined}
          title={PHOTOS_COPY.title}
          action={
            <IconButton
              surface="glass"
              symbol="plus"
              label={PHOTOS_COPY.newAlbum}
              onPress={() => setAsking({ kind: "create" })}
            />
          }
        />
      }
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

/** One album: its cover, its title and its count. A long press opens its menu. */
function AlbumTile({
  album,
  entries,
  onOpen,
  onPressIn,
}: {
  album: PhotoAlbumSummary;
  entries: readonly MenuEntry[];
  onOpen: () => void;
  onPressIn: () => void;
}) {
  const count = photoCountLabel(album.photo_count);
  return (
    <LongPress
      entries={entries}
      onPress={onOpen}
      onPressIn={onPressIn}
      label={`${album.title}, ${count}`}
      head={<Text style={styles.head}>{album.title}</Text>}
      style={styles.cell}
    >
      <PhotoSquare
        image={album.cover}
        cacheId={album.cover_photo_id ?? `cover:${album.id}`}
      />
      <Text numberOfLines={1} style={styles.title}>
        {album.title}
      </Text>
      <Text numberOfLines={1} style={styles.meta}>
        {count}
      </Text>
    </LongPress>
  );
}

/** Photos loading: covers in the grid's own places, so nothing jumps. */
function AlbumsSkeleton() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <View style={styles.grid}>
        {[0, 1].map((line) => (
          <View key={line} style={styles.line}>
            {[0, 1].map((cell) => (
              <View key={cell} style={styles.cell}>
                <View style={styles.square} />
                <View style={styles.titleBar}>
                  <SkeletonWords size="body" width="long" />
                </View>
                <SkeletonWords size="meta" width="short" />
              </View>
            ))}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space[4], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[3] },
  cell: { flex: 1, minWidth: 0, gap: space[1] },
  title: {
    ...text("body", "semibold"),
    color: color.text,
    marginTop: space[1],
  },
  meta: { ...text("meta"), color: color.textMuted },
  head: { ...text("body", "semibold"), color: color.text },
  square: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  titleBar: { marginTop: space[1] },
});
