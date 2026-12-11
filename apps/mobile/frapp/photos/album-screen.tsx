import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  useDeletePhotoAlbum,
  usePhotoAlbum,
  usePhotoAlbums,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type PhotoAlbum,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MESSAGE_WORDS,
  CONTROL_WORDS,
  deleteAlbumConfirm,
  photoCountLabel,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photosFailure,
  removeAlbumPhotoConfirm,
  type PhotosWrite,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { CAMERA_ROLL_NAME } from "@/lib/save-photos";
import { useSavePhotos, type SaveState } from "@/lib/use-save-photos";
import { color, opacity, radius, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { LongPress, type MenuEntry } from "../ui/menu";
import { PhotoPages, PhotoPagesLead, type PhotoPage } from "../ui/photo-pages";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton } from "../ui/states";
import { toast } from "../ui/toast";
import { AddPhotosSheet } from "./add-photos-sheet";
import {
  AlbumTitleDialog,
  ConfirmDialog,
  type AlbumTitleAsk,
  type ConfirmAsk,
} from "./album-dialogs";
import { albumPhotoCacheKey, gridRows, PhotoSquare } from "./photo-square";

/** Photos a line in an album (P3HPhoneAlbum), as Google Photos and Apple Photos draw them. */
export const PHOTO_COLUMNS = 3;

/** "Photo 3 of 21": a photo's name to a screen reader, the same words as web's. */
function photoName(index: number, total: number): string {
  return MESSAGE_WORDS.showPhoto(index + 1, total);
}

/**
 * One album on the phone (#7694; `spec/behavior/photos.md` § Screens),
 * pushed from Photos as `/x/photo-album?id=<id>` (P3HPhoneAlbum): its
 * photos three to a line in the order they were added, each opening full
 * screen to swipe through (`ui/photo-pages.tsx`, the frame chat's photos
 * open in), and **Add photos** in the floating bar beside the count, for
 * every member.
 *
 * The header's "..." holds Save all photos for every member, then for the
 * album's maker or an `albums:manage` holder (`can_edit`) Rename, Change
 * cover and Delete album, red, last and confirmed. A photo's long press
 * holds Save to Photos, and for `can_edit` Make cover and Remove from album
 * (confirmed, saying whether it stays in chat). Change cover is a pick, as
 * Google Photos' "Set album cover" is: a line says to pick one, with Cancel,
 * and the next photo pressed is the cover. Offline, the edits stay in the
 * menus and say why they can't be done.
 *
 * Photos' New album pushes here with `add=1`: the album opens into Add
 * photos once, and the mark is cleared, so coming back doesn't open it
 * again. An album deleted under the member (404) says so; any other failure
 * is the error card in the shared words.
 */
export function AlbumScreen({
  albumId,
  addOnArrival,
}: {
  albumId: string;
  addOnArrival: boolean;
}) {
  const query = usePhotoAlbum(albumId);
  // The list's title, for the header while the album itself loads.
  const summaries = usePhotoAlbums({ enabled: false });
  const cachedTitle =
    summaries.data?.find((album) => album.id === albumId)?.title ?? undefined;

  // Only a 404 means the album is gone. A 403 is a failure like any other,
  // in its own words: saying "deleted" would be false.
  const gone = query.isError && statusOf(query.error) === 404;

  if (query.data && !gone) {
    return <AlbumPage album={query.data} addOnArrival={addOnArrival} />;
  }
  let body;
  if (gone) {
    body = <EmptyLine line={PHOTOS_COPY.albumGone} />;
  } else if (query.isError) {
    body = (
      <ErrorCard
        title={PHOTOS_COPY.albumLoadFailed}
        error={query.error}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    body = <PhotosSkeleton />;
  }
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={PHOTOS_COPY.title}
          title={cachedTitle}
          thing={cachedTitle ? undefined : PHOTOS_COPY.title}
        />
      }
    >
      {body}
    </Screen>
  );
}

function AlbumPage({
  album,
  addOnArrival,
}: {
  album: PhotoAlbum;
  addOnArrival: boolean;
}) {
  const router = useRouter();
  const update = useUpdatePhotoAlbum();
  const removePhoto = useRemoveAlbumPhoto();
  const deleteAlbum = useDeletePhotoAlbum();
  const { writeBlockedReason } = useConnection();
  const saver = useSavePhotos();
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<AlbumTitleAsk | null>(null);
  const [confirming, setConfirming] = useState<ConfirmAsk | null>(null);
  const [pickingCover, setPickingCover] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  // The photo a write is running on, dimmed in place (P4.2).
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null);

  // A new album arrives with `add=1` and opens into Add photos, once: the
  // mark is cleared as the sheet opens, so coming back doesn't open it again.
  const arrived = useRef(false);
  useEffect(() => {
    if (!addOnArrival || arrived.current) return;
    arrived.current = true;
    setAdding(true);
    router.setParams({ add: undefined });
  }, [addOnArrival, router]);

  const photos = album.photos;
  const editable = album.can_edit;
  const saveAllKey = `album:${album.id}`;
  // One key per photo, so saving one never waits on, or drops, another.
  const saveOneKey = (photo: AlbumPhoto) => `album-photo:${photo.id}`;
  useSaveToasts([
    saver.stateFor(saveAllKey),
    ...photos.map((photo) => saver.stateFor(saveOneKey(photo))),
  ]);

  const failed = (what: PhotosWrite, error: unknown) =>
    toast({
      line: photosFailure(
        PHOTOS_WRITE_FAILED[what],
        errorCopy(error, undefined, { serverWritesForMembers: true }),
      ),
    });

  async function makeCover(photo: AlbumPhoto) {
    setPickingCover(false);
    setBusyPhoto(photo.id);
    try {
      await update.mutateAsync({ id: album.id, cover_photo_id: photo.id });
    } catch (error) {
      failed("cover", error);
    } finally {
      setBusyPhoto(null);
    }
  }

  const askRemove = (photo: AlbumPhoto) =>
    setConfirming({
      ...removeAlbumPhotoConfirm(photo.source === "chat"),
      run: async () => {
        setBusyPhoto(photo.id);
        try {
          await removePhoto.mutateAsync({
            albumId: album.id,
            photoId: photo.id,
          });
        } catch (error) {
          failed("remove", error);
        } finally {
          setBusyPhoto(null);
        }
      },
    });

  const askDelete = () =>
    setConfirming({
      ...deleteAlbumConfirm(album.title),
      run: async () => {
        try {
          await deleteAlbum.mutateAsync(album.id);
          router.back();
        } catch (error) {
          failed("delete", error);
        }
      },
    });

  // An edit offline stays in the menu, greyed, saying why.
  const edit = (
    entry: Exclude<MenuEntry, "separator">,
  ): Exclude<MenuEntry, "separator"> =>
    writeBlockedReason
      ? { ...entry, disabled: true, detail: writeBlockedReason }
      : entry;

  const more: MenuEntry[] = [
    ...(saver.available && photos.length > 0
      ? [
          {
            label: PHOTOS_COPY.saveAll,
            icon: "save" as const,
            onSelect: () => void saver.save(saveAllKey, photos),
          },
        ]
      : []),
    ...(editable
      ? [
          edit({
            label: PHOTOS_COPY.rename,
            icon: "edit",
            onSelect: () =>
              setAsking({
                kind: "rename",
                album: { id: album.id, title: album.title },
              }),
          }),
          ...(photos.length > 1
            ? [
                edit({
                  label: PHOTOS_COPY.changeCover,
                  icon: "photo",
                  onSelect: () => setPickingCover(true),
                }),
              ]
            : []),
          "separator" as const,
          edit({
            label: PHOTOS_COPY.deleteAlbum,
            icon: "delete",
            danger: true,
            onSelect: askDelete,
          }),
        ]
      : []),
  ];

  const photoEntries = (photo: AlbumPhoto): MenuEntry[] => {
    if (pickingCover) return [];
    const save: MenuEntry[] = saver.available
      ? [
          {
            label: `Save to ${CAMERA_ROLL_NAME}`,
            icon: "save",
            onSelect: () => void saver.save(saveOneKey(photo), [photo]),
          },
        ]
      : [];
    if (!editable) return save;
    return [
      ...save,
      ...(photo.id === album.cover_photo_id
        ? []
        : [
            edit({
              label: PHOTOS_COPY.makeCover,
              icon: "photo",
              onSelect: () => void makeCover(photo),
            }),
          ]),
      "separator",
      edit({
        label: PHOTOS_COPY.removeFromAlbum,
        icon: "delete",
        danger: true,
        onSelect: () => askRemove(photo),
      }),
    ];
  };

  // The pager adds "Photo 2 of 3" itself: the album's name goes first.
  const pages: PhotoPage[] = photos.map((photo) => ({
    id: photo.id,
    label: album.title,
    original: {
      uri: photo.url,
      cacheKey: albumPhotoCacheKey(photo.id, "original"),
    },
    preview: photo.preview_url
      ? {
          uri: photo.preview_url,
          cacheKey: albumPhotoCacheKey(photo.id, "preview"),
        }
      : null,
  }));
  const shown = viewing ? photos.find((photo) => photo.id === viewing) : null;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={PHOTOS_COPY.title}
          title={album.title}
          more={more}
        />
      }
      bar={
        <ActionBar
          summary={
            photos.length > 0
              ? { title: photoCountLabel(photos.length) }
              : undefined
          }
          main={{
            label: PHOTOS_COPY.addPhotos,
            symbol: "plus",
            onPress: () => setAdding(true),
          }}
        />
      }
    >
      {pickingCover ? (
        <View style={styles.pickLine} accessibilityLiveRegion="polite">
          <Text style={styles.pickWords}>{PHOTOS_COPY.pickCover}</Text>
          <LinkButton
            label={CONTROL_WORDS.cancel}
            onPress={() => setPickingCover(false)}
          />
        </View>
      ) : null}
      {photos.length === 0 ? (
        // One line where the photos go; the bar's Add photos is the way in.
        <EmptyLine line={PHOTOS_COPY.emptyAlbum} />
      ) : (
        <View style={styles.grid}>
          {gridRows(photos, PHOTO_COLUMNS).map((row, line) => (
            <View key={row[0]!.id} style={styles.line}>
              {row.map((photo, place) => {
                const index = line * PHOTO_COLUMNS + place;
                return (
                  <LongPress
                    key={photo.id}
                    entries={photoEntries(photo)}
                    label={photoName(index, photos.length)}
                    head={
                      <Text style={styles.head}>
                        {photoName(index, photos.length)}
                      </Text>
                    }
                    onPress={() =>
                      pickingCover
                        ? void makeCover(photo)
                        : setViewing(photo.id)
                    }
                    style={[styles.cell, busyPhoto === photo.id && styles.busy]}
                  >
                    <PhotoSquare image={photo} cacheId={photo.id} />
                  </LongPress>
                );
              })}
              {Array.from({ length: PHOTO_COLUMNS - row.length }, (_, at) => (
                <View key={`blank-${at}`} style={styles.cell} />
              ))}
            </View>
          ))}
        </View>
      )}
      <PhotoPages
        pages={pages}
        openId={viewing}
        onShow={setViewing}
        onClose={() => setViewing(null)}
        lead={<PhotoPagesLead title={album.title} />}
        actions={
          saver.available && shown ? (
            <IconButton
              symbol="save"
              label={`Save to ${CAMERA_ROLL_NAME}`}
              held={saver.stateFor(shown.id)?.status === "saving"}
              onPress={() => void saver.save(shown.id, [shown])}
            />
          ) : null
        }
        note={<SaveLine state={shown ? saver.stateFor(shown.id) : null} />}
      />
      <AddPhotosSheet
        open={adding}
        albumId={album.id}
        onClose={() => setAdding(false)}
      />
      <AlbumTitleDialog
        ask={asking}
        onClose={() => setAsking(null)}
        onCreated={() => setAsking(null)}
      />
      <ConfirmDialog ask={confirming} onClose={() => setConfirming(null)} />
    </Screen>
  );
}

/**
 * How a save from the grid went, said once per save as a toast: "Saved 12
 * photos to Photos", or why it didn't (`saveMessage`). A save that starts
 * again under the same key is said again when it ends, even in the same
 * words.
 */
function useSaveToasts(states: readonly (SaveState | null)[]) {
  // What was last said for each key; a key that is saving again is cleared.
  const said = useRef(new Map<string, string>());
  const entries = states
    .filter((state): state is SaveState => state !== null)
    .map((state) => `${state.key}\n${state.message ?? ""}`);
  const key = entries.join("\u0000");
  useEffect(() => {
    for (const entry of key ? key.split("\u0000") : []) {
      const at = entry.indexOf("\n");
      const saveKey = entry.slice(0, at);
      const message = entry.slice(at + 1);
      if (!message) {
        said.current.delete(saveKey);
        continue;
      }
      if (said.current.get(saveKey) === message) continue;
      said.current.set(saveKey, message);
      toast({ line: message });
    }
  }, [key]);
}

/** Under the viewer's top bar: how saving the photo shown went. */
function SaveLine({ state }: { state: SaveState | null }) {
  if (!state?.message) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.saveLine, state.status === "failed" && styles.saveFailed]}
    >
      {state.message}
    </Text>
  );
}

/** An album loading: three lines of grey squares in the grid's own places. */
function PhotosSkeleton() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbum}>
      <View style={styles.grid}>
        {[0, 1, 2].map((line) => (
          <View key={line} style={styles.line}>
            {[0, 1, 2].map((cell) => (
              <View key={cell} style={[styles.cell, styles.square]} />
            ))}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space[1], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[1] },
  cell: { flex: 1, minWidth: 0 },
  busy: { opacity: opacity.inFlight },
  square: {
    aspectRatio: 1,
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  head: { ...text("body", "semibold"), color: color.text },
  pickLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: space[2],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  pickWords: { ...text("label"), color: color.text },
  saveLine: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  saveFailed: { color: color.bad },
});
