import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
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
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import type { SignetTokens } from "@repo/theme/signet";
import {
  ALBUM_TITLE_MAX_LENGTH,
  deleteAlbumConfirm,
  photoCountLabel,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photosFailure,
  removeAlbumPhotoConfirm,
} from "@repo/validation";
import { ScreenShell } from "@/components/screen-shell";
import type { BackTarget } from "@/components/back-row";
import { CloseGlyph, MoreGlyph } from "@/components/control-glyphs";
import { HeaderButton } from "@/components/header-button";
import { InlineNote } from "@/components/inline-note";
import {
  openItemMenu,
  useItemMenu,
  type ItemMenuAction,
} from "@/components/item-actions-menu";
import { PhotosGlyph } from "@/components/more/more-glyphs";
import { PhotoPager, usePhotoPager } from "@/components/photo-pager";
import { SavePhotoButton, SavePhotoNote } from "@/components/photo-save";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { AddPhotosSheet } from "@/components/photos/add-photos-sheet";
import { AlbumImage } from "@/components/photos/album-image";
import { PhotoGrid, PhotoGridSkeleton } from "@/components/photos/photo-grids";
import { NameSheet } from "@/components/roles/name-sheet";
import { ErrorState } from "@/components/state-block";
import { leaveScreen } from "@/lib/back-target";
import { useConnection } from "@/lib/connection/use-connection";
import { destinationHue } from "@/lib/more/destination-hue";
import { confirmAlert } from "@/lib/minutes/meetings-on";
import { renameAlbum } from "@/lib/photos/album-writes";
import { firstParam } from "@/lib/route-params";
import { CAMERA_ROLL_NAME } from "@/lib/save-photos";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useSavePhotos } from "@/lib/use-save-photos";

const BACK_TO_PHOTOS: BackTarget = {
  label: PHOTOS_COPY.title,
  href: "/photos",
};

/**
 * One album (#6263, `spec/behavior/photos.md` § Screens), pushed from Photos
 * as `/photo-album?id=`: its cover, its count, then its photos three a row,
 * as Google Photos and Apple Photos open an album. A photo opens full screen
 * and swipes to the next (`PhotoPager`).
 *
 * **Add photos** is the floating glass "+", for every member
 * (`AddPhotosSheet`: Upload, Take photo, or From a channel), and so is saving
 * to the camera roll (`lib/save-photos.ts`): Save in the pager's top bar,
 * Save to Photos in a photo's long press, Save all photos in the header's ⋯.
 * The album's creator and an `albums:manage` holder (`can_edit`) get the
 * rest: the ⋯ adds Rename, Change cover and Delete album (red, last,
 * confirmed), and a photo's long press adds Make cover and Remove from album
 * (confirmed, saying whether it stays in chat). Change cover turns the grid into a pick: the
 * title reads "Change cover", a tap on a photo makes it the cover, and the ×
 * leaves without one.
 *
 * An album deleted under the member (404) says so, with the back row to
 * Photos; any other failure, a 403 among them, is the error state in
 * `describeLoadFailure`'s words.
 *
 * Photos' New album pushes here with `add=1`: the album opens into Add
 * photos, once, as web's New album does (`spec/behavior/photos.md`).
 */
export default function PhotoAlbumScreen() {
  const params = useLocalSearchParams<{
    id?: string | string[];
    add?: string | string[];
  }>();
  const albumId = firstParam(params.id);
  const addOnArrival = firstParam(params.add) === "1";
  const query = usePhotoAlbum(albumId);
  // The list's cached title, for the header while the album itself loads.
  const summaries = usePhotoAlbums({ enabled: false });
  const cachedTitle =
    summaries.data?.find((album) => album.id === albumId)?.title ?? "";

  // Only a 404 means the album is gone. A 403 (a role without
  // `members:view`) is an error like any other, in its own words: saying
  // "deleted" would be false.
  const gone =
    albumId === null || (query.isError && statusOf(query.error) === 404);

  if (gone) {
    return (
      <ScreenShell title={cachedTitle} back={BACK_TO_PHOTOS}>
        <PlaceEmptyState
          hue={destinationHue("photos")}
          glyph={(color) => <PhotosGlyph color={color} size={24} />}
          title={PHOTOS_COPY.albumGone}
        />
      </ScreenShell>
    );
  }
  if (query.isError && query.data === undefined) {
    return (
      <ScreenShell
        title={cachedTitle}
        back={BACK_TO_PHOTOS}
        refresh={() => query.refetch()}
      >
        <ErrorState
          title={PHOTOS_COPY.albumLoadFailed}
          body={describeLoadFailure(query.error)}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      </ScreenShell>
    );
  }
  if (!query.data) {
    return (
      <ScreenShell
        title={cachedTitle}
        back={BACK_TO_PHOTOS}
        refresh={() => query.refetch()}
      >
        <PhotoGridSkeleton />
      </ScreenShell>
    );
  }
  return (
    <AlbumPage
      album={query.data}
      refresh={() => query.refetch()}
      addOnArrival={addOnArrival}
    />
  );
}

function AlbumPage({
  album,
  refresh,
  addOnArrival,
}: {
  album: PhotoAlbum;
  refresh: () => Promise<unknown>;
  /** Just made on Photos: present Add photos once, then drop the param. */
  addOnArrival: boolean;
}) {
  const router = useRouter();
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const update = useUpdatePhotoAlbum();
  const removePhoto = useRemoveAlbumPhoto();
  const deleteAlbum = useDeletePhotoAlbum();
  const { writeBlockedReason } = useConnection();
  const itemMenu = useItemMenu();
  const viewer = usePhotoPager(album.photos.length);
  const addRef = useRef<BottomSheetModal>(null);
  const renameRef = useRef<BottomSheetModal>(null);
  const [renaming, setRenaming] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saver = useSavePhotos();
  const saveAllKey = `album:${album.id}`;
  // A long press saves one photo under its own key, so it runs beside a Save
  // all, and each says how it went on its own line.
  const saveOneKey = `album-photo:${album.id}`;
  const saveLines = [saver.stateFor(saveAllKey), saver.stateFor(saveOneKey)];

  useEffect(() => {
    if (renaming) renameRef.current?.present();
  }, [renaming]);

  // A new album arrives with `add=1` and opens into Add photos, once: the
  // param is cleared as the sheet presents, so a refresh or a return to this
  // screen doesn't open it again.
  useEffect(() => {
    if (!addOnArrival) return;
    addRef.current?.present();
    router.setParams({ add: undefined });
  }, [addOnArrival, router]);

  const editable = album.can_edit;
  // An editor offline keeps Save all, and the menu says why the edits are
  // gone rather than dropping them without a word.
  const editsBlocked =
    editable && writeBlockedReason ? writeBlockedReason : undefined;
  const photos = album.photos;
  const coverIndex = photos.findIndex(
    (photo) => photo.id === album.cover_photo_id,
  );
  const cover = coverIndex === -1 ? null : photos[coverIndex]!;
  const busy = update.isPending || removePhoto.isPending;

  async function makeCover(photo: AlbumPhoto) {
    setPickingCover(false);
    setFailure(null);
    try {
      await update.mutateAsync({ id: album.id, cover_photo_id: photo.id });
    } catch (error) {
      setFailure(
        photosFailure(
          PHOTOS_WRITE_FAILED.cover,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    }
  }

  async function remove(photo: AlbumPhoto) {
    const confirm = removeAlbumPhotoConfirm(photo.source === "chat");
    const ok = await confirmAlert({
      title: confirm.title,
      body: confirm.body,
      confirmLabel: confirm.action,
      destructive: true,
    });
    if (!ok) return;
    setFailure(null);
    try {
      await removePhoto.mutateAsync({ albumId: album.id, photoId: photo.id });
    } catch (error) {
      setFailure(
        photosFailure(
          PHOTOS_WRITE_FAILED.remove,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    }
  }

  async function handleDelete() {
    const confirm = deleteAlbumConfirm(album.title);
    const ok = await confirmAlert({
      title: confirm.title,
      body: confirm.body,
      confirmLabel: confirm.action,
      destructive: true,
    });
    if (!ok) return;
    setFailure(null);
    try {
      await deleteAlbum.mutateAsync(album.id);
      leaveScreen(router, "/photos");
    } catch (error) {
      setFailure(
        photosFailure(
          PHOTOS_WRITE_FAILED.delete,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    }
  }

  const saveAll: ItemMenuAction[] =
    saver.available && photos.length > 0
      ? [
          {
            key: "save-all",
            label: PHOTOS_COPY.saveAll,
            run: () => void saver.save(saveAllKey, photos),
          },
        ]
      : [];

  const editActions: ItemMenuAction[] = [
    {
      key: "rename",
      label: PHOTOS_COPY.rename,
      run: () => setRenaming(true),
    },
    ...(photos.length > 1
      ? [
          {
            key: "cover",
            label: PHOTOS_COPY.changeCover,
            run: () => setPickingCover(true),
          },
        ]
      : []),
    {
      key: "delete",
      label: PHOTOS_COPY.deleteAlbum,
      destructive: true,
      run: () => void handleDelete(),
    },
  ];
  // Save all first, as the one every member has; an editor's writes follow,
  // and only while they can be written.
  const headerActions = [
    ...saveAll,
    ...(editable && !writeBlockedReason ? editActions : []),
  ];

  const saveOne: (photo: AlbumPhoto) => ItemMenuAction[] = (photo) =>
    saver.available
      ? [
          {
            key: "save",
            label: `Save to ${CAMERA_ROLL_NAME}`,
            run: () => void saver.save(saveOneKey, [photo]),
          },
        ]
      : [];

  const photoMenu = (photo: AlbumPhoto) => {
    if (pickingCover) return null;
    const actions: ItemMenuAction[] = [
      ...saveOne(photo),
      ...(editable && !writeBlockedReason
        ? [
            ...(photo.id === album.cover_photo_id
              ? []
              : [
                  {
                    key: "cover",
                    label: PHOTOS_COPY.makeCover,
                    run: () => void makeCover(photo),
                  },
                ]),
            {
              key: "remove",
              label: PHOTOS_COPY.removeFromAlbum,
              destructive: true,
              run: () => void remove(photo),
            },
          ]
        : []),
    ];
    return actions.length > 0
      ? itemMenu.handleFor({
          title: album.title,
          message: editsBlocked,
          actions,
        })
      : null;
  };

  let headerAction: React.ReactNode;
  if (pickingCover) {
    headerAction = (
      <HeaderButton label="Close" onPress={() => setPickingCover(false)}>
        <CloseGlyph color={tokens.color.text.foreground} />
      </HeaderButton>
    );
  } else if (editable || saveAll.length > 0) {
    headerAction = (
      <HeaderButton
        label={`More for ${album.title}`}
        disabled={headerActions.length === 0}
        onPress={() =>
          openItemMenu({
            title: album.title,
            message: editsBlocked,
            actions: headerActions,
          })
        }
      >
        <MoreGlyph color={tokens.color.text.foreground} />
      </HeaderButton>
    );
  }

  const addPhotos = () => addRef.current?.present();

  return (
    <ScreenShell
      title={pickingCover ? PHOTOS_COPY.changeCover : album.title}
      back={BACK_TO_PHOTOS}
      refresh={refresh}
      headerAction={headerAction}
      createAction={{ label: PHOTOS_COPY.addPhotos, onPress: addPhotos }}
      overlay={{
        open: viewer.index !== null,
        content: (
          <PhotoPager
            photos={photos}
            pager={viewer}
            renderPhoto={(photo) => (
              // The original over the smaller copy the grid already holds,
              // so it opens on the photo, not a blank. The photo's own
              // ground is the pager's: no card step behind a letterbox.
              <AlbumImage
                image={photo}
                cacheKey={photo.id}
                contentFit="contain"
                full
                style={styles.fullPhoto}
              />
            )}
            actions={(photo) =>
              saver.available ? (
                <SavePhotoButton
                  saving={saver.stateFor(photo.id)?.status === "saving"}
                  onPress={() => void saver.save(photo.id, [photo])}
                />
              ) : null
            }
            note={(photo) => <SavePhotoNote state={saver.stateFor(photo.id)} />}
          />
        ),
      }}
    >
      {photos.length === 0 ? (
        // One line where the photos go, pointing to the screen's "+", as
        // every pushed screen with a create action says empty (Documents,
        // Service hours, Events; writing.md, empty-states plan rule 7).
        <InlineNote>{`${PHOTOS_COPY.emptyAlbum}. Tap + to add the first.`}</InlineNote>
      ) : (
        <View style={[styles.page, busy ? styles.dimmed : null]}>
          {pickingCover ? null : (
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={`Cover of ${album.title}`}
              accessibilityHint="Opens it full screen."
              onPress={(event) => viewer.open(Math.max(coverIndex, 0), event)}
              style={({ pressed }) => (pressed ? styles.pressed : null)}
            >
              <AlbumImage
                image={cover}
                cacheKey={cover?.id ?? `cover:${album.id}`}
                style={styles.cover}
              />
            </Pressable>
          )}
          <Text style={styles.count}>{photoCountLabel(photos.length)}</Text>
          <PhotoGrid
            photos={photos}
            onOpen={(index) =>
              pickingCover ? void makeCover(photos[index]!) : viewer.open(index)
            }
            menuFor={photoMenu}
          />
        </View>
      )}
      {failure ? (
        <Text accessibilityLiveRegion="polite" style={styles.failure}>
          {failure}
        </Text>
      ) : null}
      {saveLines.map((line) =>
        line ? (
          <Text
            key={line.key}
            accessibilityLiveRegion="polite"
            style={line.status === "failed" ? styles.failure : styles.saveLine}
          >
            {line.message ?? "Saving…"}
          </Text>
        ) : null,
      )}
      {itemMenu.element}
      <AddPhotosSheet ref={addRef} albumId={album.id} />
      {renaming ? (
        <NameSheet
          ref={renameRef}
          title={PHOTOS_COPY.rename}
          submitLabel={PHOTOS_COPY.rename}
          placeholder={PHOTOS_COPY.titlePlaceholder}
          fieldLabel={PHOTOS_COPY.albumTitle}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          initialName={album.title}
          onClosed={() => setRenaming(false)}
          onSubmit={(title) => renameAlbum(update, album.id, title)}
        />
      ) : null}
    </ScreenShell>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    page: { gap: tokens.spacing.md },
    fullPhoto: {
      width: "100%",
      height: "100%",
      backgroundColor: "transparent",
    },
    cover: {
      width: "100%",
      aspectRatio: 3 / 2,
      borderRadius: tokens.radius.card,
      overflow: "hidden",
    },
    count: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    failure: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructiveText,
      paddingHorizontal: tokens.spacing.xs,
    },
    saveLine: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
      paddingHorizontal: tokens.spacing.xs,
    },
    pressed: { opacity: 0.7 },
    dimmed: { opacity: 0.5 },
  });
}
