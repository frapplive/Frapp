import { useEffect, useMemo, useRef, useState } from "react";
import { type ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  albumLength,
  everyAlbumPhoto,
  useAlbumReadTo,
  useDeletePhotoAlbum,
  usePhotoAlbum,
  useRemoveAlbumPhoto,
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type AlbumRead,
  type PhotoAlbum,
} from "@repo/hooks";
import { ALBUM_GRIDS, COVER_MIDDLE, wholeFocus } from "@repo/hooks/album-look";
import { failureLine } from "@repo/hooks/error-copy";
import {
  MESSAGE_WORDS,
  OFFLINE_WORD,
  deleteAlbumConfirm,
  photoCountLabel,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  removeAlbumPhotoConfirm,
  type PhotosWrite,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { CAMERA_ROLL_NAME } from "@/lib/save-photos";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import type { BarAsks } from "../ui/bar-asks";
import { copyImage, useCopyImageAction } from "../ui/copy-image";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { LongPress, type MenuEntry } from "../ui/menu";
import { PhotoPages, type PhotoPage } from "../ui/photo-pages";
import { Poster } from "../ui/poster";
import { savePhotoAction, usePhotoSaver } from "../ui/photo-save";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonWords } from "../ui/states";
import { errorToast } from "../ui/toast";
import { AddPhotosSheet } from "./add-photos-sheet";
import {
  AlbumTitleDialog,
  ConfirmDialog,
  type AlbumTitleAsk,
  type ConfirmAsk,
} from "./album-dialogs";
import { AlbumGrid, type AlbumGridHandle } from "./album-grid";
import { AlbumLock, AlbumPoster, type CoverInHand } from "./album-poster";
import { albumPhotoSources, PhotoSquare } from "./photo-square";

/** How many photos before the last one read a member can swipe to, the next are read. */
const READ_AHEAD = 10;

/**
 * Change cover's two steps: a photo is picked, then dragged into place. A
 * photo's own Make cover starts at the second.
 */
type CoverStep =
  { step: "pick" } | ({ step: "place"; picked: boolean } & CoverInHand);

/** "Photo 3 of 21": a photo's name to a screen reader, the same words as web's. */
function photoName(index: number, total: number): string {
  return MESSAGE_WORDS.showPhoto(index + 1, total);
}

/**
 * One album on the phone (#7694; `spec/behavior/photos.md` § Screens),
 * pushed from Photos as `/photo-album?id=<id>`: its cover across the top of
 * the screen with its name on it (`AlbumPoster`), and its photos under it,
 * a large one every few lines (`AlbumGrid`), each opening full screen to
 * swipe through (`ui/photo-pages.tsx`, the frame chat's photos open in).
 * **Add photos** is in the bar beside the count, for every member. An album
 * with nothing in it has its name in a plain header.
 *
 * The "..." beside its name holds Save all photos for every member, then for
 * the album's maker or an `albums:manage` holder (`can_edit`) Rename, Change
 * cover and Delete album, red, last and confirmed. A photo's long press
 * holds Copy Image (#8634) and Save to Photos, and for `can_edit` Make cover
 * and Remove from album (confirmed, saying whether it stays in chat). Change
 * cover is a pick, as Google Photos' "Set album cover" is, and then the photo
 * is dragged to the part of it to hold in view; the bar's Cancel is a step
 * back, and Make cover keeps it. Offline, the edits stay in the menus and say
 * why they can't be done.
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
  // Only a 404 means the album is gone. A 403 is a failure like any other,
  // in its own words: saying "deleted" would be false.
  const gone = query.isError && statusOf(query.error) === 404;

  if (query.data && !gone) {
    return (
      <AlbumPage album={query.data} read={query} addOnArrival={addOnArrival} />
    );
  }
  const failed = gone || query.isError;
  return (
    <Screen
      bar={{ backTo: PHOTOS_COPY.title }}
      refreshable
      bleed={!failed}
      header={failed ? <Header /> : undefined}
    >
      {gone ? (
        <EmptyLine line={PHOTOS_COPY.albumGone} />
      ) : query.isError ? (
        <ErrorCard
          title={PHOTOS_COPY.albumLoadFailed}
          error={query.error}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <AlbumSkeleton />
      )}
    </Screen>
  );
}

function AlbumPage({
  album,
  read,
  addOnArrival,
}: {
  album: PhotoAlbum;
  read: AlbumRead;
  addOnArrival: boolean;
}) {
  const router = useRouter();
  const update = useUpdatePhotoAlbum();
  const removePhoto = useRemoveAlbumPhoto();
  const deleteAlbum = useDeletePhotoAlbum();
  const { writeBlockedReason } = useConnection();
  const saver = usePhotoSaver();
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<AlbumTitleAsk | null>(null);
  const [confirming, setConfirming] = useState<ConfirmAsk | null>(null);
  const [cover, setCover] = useState<CoverStep | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  // The photo a write is running on, dimmed in place.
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
  const count = albumLength(album);
  const editable = album.can_edit;
  const saveAllKey = `album:${album.id}`;
  // One key per photo, so saving one never waits on, or drops, another.
  const saveOneKey = (photo: AlbumPhoto) => `album-photo:${photo.id}`;

  const failed = (what: PhotosWrite, error: unknown) =>
    errorToast({
      line: failureLine(error, PHOTOS_WRITE_FAILED[what], {
        serverWritesForMembers: true,
      }),
      track: "album-screen: photos failure",
    });

  const readFailed = (error: unknown) => {
    // An album that is gone is said in its place.
    if (statusOf(error) === 404) return;
    errorToast({
      line: failureLine(error, PHOTOS_COPY.morePhotosFailed),
      track: "album-screen: photos failure",
    });
  };

  // Where the page was before a cover came up at its top, for Back.
  const scroller = useRef<ScrollView | null>(null);
  const grid = useRef<AlbumGridHandle | null>(null);
  const scrolledTo = useRef(0);
  const pickedFrom = useRef(0);

  function placeCover(photo: AlbumPhoto, picked: boolean) {
    pickedFrom.current = scrolledTo.current;
    scroller.current?.scrollTo({ y: 0, animated: false });
    setCover({
      step: "place",
      picked,
      photo,
      // The cover there is starts where it is held.
      focus:
        (photo.id === album.cover_photo_id ? album.cover_focus : null) ??
        COVER_MIDDLE,
    });
  }

  function stepBack() {
    if (cover?.step !== "place") return setCover(null);
    setCover(cover.picked ? { step: "pick" } : null);
    scroller.current?.scrollTo({ y: pickedFrom.current, animated: false });
  }

  async function makeCover({ photo, focus }: CoverInHand) {
    try {
      await update.mutateAsync({
        id: album.id,
        cover_photo_id: photo.id,
        cover_focus: wholeFocus(focus),
      });
      setCover(null);
    } catch (error) {
      failed("cover", error);
    }
  }

  async function saveAll() {
    try {
      const all = await everyAlbumPhoto(read);
      await saver.save(saveAllKey, all);
    } catch (error) {
      readFailed(error);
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
            icon: "download" as const,
            onSelect: () => void saveAll(),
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
          ...(photos.length > 0
            ? [
                edit({
                  label: PHOTOS_COPY.changeCover,
                  icon: "addPhoto",
                  onSelect: () => setCover({ step: "pick" }),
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
    if (cover) return [];
    const keep: MenuEntry[] = [
      {
        label: PHOTOS_COPY.copyImage,
        icon: "copy",
        onSelect: () => void copyImage(photo),
      },
      ...(saver.available
        ? [
            {
              label: `Save to ${CAMERA_ROLL_NAME}`,
              icon: "download" as const,
              onSelect: () => void saver.save(saveOneKey(photo), [photo]),
            },
          ]
        : []),
    ];
    if (!editable) return keep;
    return [
      ...keep,
      ...(photo.id === album.cover_photo_id
        ? []
        : [
            edit({
              label: PHOTOS_COPY.makeCover,
              icon: "addPhoto",
              onSelect: () => placeCover(photo, false),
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

  let bar: BarAsks = { backTo: PHOTOS_COPY.title };
  if (cover?.step === "pick") {
    bar = { onBack: stepBack, fact: { title: PHOTOS_COPY.pickCover } };
  } else if (cover) {
    bar = {
      onCancel: stepBack,
      main: {
        label: PHOTOS_COPY.makeCover,
        symbol: "addPhoto",
        unmet: writeBlockedReason ? OFFLINE_WORD : null,
        pending: update.isPending,
        onPress: () => void makeCover(cover),
      },
    };
  } else if (count > 0) {
    // An empty album's own button is the way in.
    bar = {
      ...bar,
      fact: { title: photoCountLabel(count) },
      main: {
        label: PHOTOS_COPY.addPhotos,
        symbol: "addPhoto",
        onPress: () => setAdding(true),
      },
    };
  }

  const placing = cover?.step === "place" ? cover : null;
  return (
    <Screen
      refreshable
      keep={`photos:${album.id}`}
      scrollRef={scroller}
      onScroll={(scroll) => {
        scrolledTo.current = scroll.y;
        grid.current?.scrolled(scroll);
      }}
      bleed={count > 0}
      header={
        count > 0 ? undefined : (
          <Header
            title={album.title}
            aside={<AlbumLock album={album} />}
            more={more}
          />
        )
      }
      bar={bar}
    >
      {count === 0 ? (
        <EmptyPlace place="album" onAdd={() => setAdding(true)} />
      ) : (
        <>
          <AlbumPoster
            album={album}
            more={cover ? [] : more}
            inHand={placing}
            onMoved={(focus) =>
              setCover((now) =>
                now?.step === "place" ? { ...now, focus } : now,
              )
            }
          />
          <View
            pointerEvents={placing ? "none" : "auto"}
            accessibilityElementsHidden={placing !== null}
            importantForAccessibility={placing ? "no-hide-descendants" : "auto"}
            style={[styles.under, placing && styles.behind]}
          >
            <AlbumGrid
              ref={grid}
              read={read}
              count={count}
              onReadFailed={readFailed}
            >
              {(photo, index) => {
                const name = photoName(index, count);
                return (
                  <LongPress
                    entries={photoEntries(photo)}
                    label={name}
                    head={<Text style={styles.head}>{name}</Text>}
                    onPress={() =>
                      cover ? placeCover(photo, true) : setViewing(photo.id)
                    }
                    style={busyPhoto === photo.id && styles.busy}
                  >
                    <PhotoSquare image={photo} cacheId={photo.id} />
                  </LongPress>
                );
              }}
            </AlbumGrid>
          </View>
        </>
      )}
      <AlbumPhotoPages
        album={album}
        read={read}
        count={count}
        openId={viewing}
        onShow={setViewing}
        onClose={() => setViewing(null)}
        onReadFailed={readFailed}
        saver={saver}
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

/** The album's photos full screen, the next of them read as one comes near. */
function AlbumPhotoPages({
  album,
  read,
  count,
  openId,
  onShow,
  onClose,
  onReadFailed,
  saver,
}: {
  album: PhotoAlbum;
  read: AlbumRead;
  count: number;
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  onReadFailed: (error: unknown) => void;
  saver: ReturnType<typeof usePhotoSaver>;
}) {
  const at = album.photos.findIndex((photo) => photo.id === openId);
  const shown = album.photos[at] ?? null;
  useAlbumReadTo(
    read,
    shown ? Math.min(count, at + 1 + READ_AHEAD) : 0,
    onReadFailed,
  );
  const copy = useCopyImageAction(shown);
  const pages = useMemo<PhotoPage[]>(
    () =>
      album.photos.map((photo) => ({
        id: photo.id,
        // The pager adds "Photo 2 of 3" itself: the album's name goes first.
        label: album.title,
        ...albumPhotoSources(photo, photo.id),
      })),
    [album.photos, album.title],
  );
  return (
    <PhotoPages
      pages={pages}
      total={count}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      title={album.title}
      actions={[
        copy,
        savePhotoAction(saver, shown?.id ?? null, shown ? [shown] : []),
      ].filter((action) => action !== null)}
    />
  );
}

/** An album loading that Photos hadn't listed: its cover's place, then its photos'. */
function AlbumSkeleton() {
  const columns = Array.from(
    { length: ALBUM_GRIDS.phone.columns },
    (_, at) => at,
  );
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbum}>
      <Poster
        over={
          <View style={styles.name}>
            <SkeletonWords size="pageName" width="medium" />
          </View>
        }
      >
        <View style={styles.cover} />
      </Poster>
      <View style={[styles.under, styles.lines]}>
        {[0, 1].map((line) => (
          <View key={line} style={styles.line}>
            {columns.map((cell) => (
              <View key={cell} style={styles.square} />
            ))}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  under: { marginTop: space[2] },
  // Seen past the cover being dragged, not read.
  behind: { opacity: opacity.framedRest },
  busy: { opacity: opacity.inFlight },
  head: { ...text("body", "semibold"), color: color.text },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: color.fillActive },
  name: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    bottom: size.touch,
  },
  lines: { gap: space[1], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[1] },
  square: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
});
