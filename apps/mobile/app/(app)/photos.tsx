import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  useCreatePhotoAlbum,
  useDeletePhotoAlbum,
  usePhotoAlbums,
  useUpdatePhotoAlbum,
  type PhotoAlbumSummary,
} from "@repo/hooks";
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import type { SignetTokens } from "@repo/theme/signet";
import {
  ALBUM_TITLE_MAX_LENGTH,
  deleteAlbumConfirm,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photosFailure,
} from "@repo/validation";
import { ScreenShell } from "@/components/screen-shell";
import { BACK_TO_YOU } from "@/components/back-row";
import { useItemMenu } from "@/components/item-actions-menu";
import { InlineNote } from "@/components/inline-note";
import { AlbumGrid, AlbumGridSkeleton } from "@/components/photos/photo-grids";
import { NameSheet } from "@/components/roles/name-sheet";
import { ErrorState } from "@/components/state-block";
import { useConnection } from "@/lib/connection/use-connection";
import { renameAlbum } from "@/lib/photos/album-writes";
import { confirmAlert } from "@/lib/minutes/meetings-on";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * Photos on the phone (#6263, `spec/behavior/photos.md` § Screens), from its
 * row on You: the chapter's albums, newest first, as a grid of covers two a
 * row, each with its title and "12 photos", the way Google Photos and Apple
 * Photos list albums. Web's page has the same structure and words.
 *
 * New album is the floating glass "+" every pushed screen's create takes: it
 * names the album in the name sheet, makes it and opens it into Add photos
 * (`add=1`), as web's New album does. Any member can. An album its creator or an `albums:manage` holder
 * may edit (`can_edit`) has a long press: Rename, then Delete album, red,
 * last and confirmed.
 */
export default function PhotosScreen() {
  const router = useRouter();
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const albums = usePhotoAlbums();
  const create = useCreatePhotoAlbum();
  const update = useUpdatePhotoAlbum();
  const remove = useDeletePhotoAlbum();
  const { writeBlockedReason } = useConnection();
  const itemMenu = useItemMenu();
  const newRef = useRef<BottomSheetModal>(null);
  const renameRef = useRef<BottomSheetModal>(null);
  const [renaming, setRenaming] = useState<PhotoAlbumSummary | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // The rename sheet is mounted per album, on its title, and opens once it is.
  useEffect(() => {
    if (renaming) renameRef.current?.present();
  }, [renaming]);

  const open = (album: { id: string }) =>
    router.push({ pathname: "/photo-album", params: { id: album.id } });

  async function handleDelete(album: PhotoAlbumSummary) {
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
      await remove.mutateAsync(album.id);
    } catch (error) {
      setFailure(
        photosFailure(
          PHOTOS_WRITE_FAILED.delete,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    }
  }

  const menuFor = (album: PhotoAlbumSummary) =>
    album.can_edit && !writeBlockedReason
      ? itemMenu.handleFor({
          title: album.title,
          actions: [
            {
              key: "rename",
              label: PHOTOS_COPY.rename,
              run: () => setRenaming(album),
            },
            {
              key: "delete",
              label: PHOTOS_COPY.deleteAlbum,
              destructive: true,
              run: () => void handleDelete(album),
            },
          ],
        })
      : null;

  const newAlbum = () => newRef.current?.present();

  let body: React.ReactNode;
  if (albums.isError && albums.data === undefined) {
    body = (
      <ErrorState
        title={PHOTOS_COPY.loadFailed}
        body={describeLoadFailure(albums.error)}
        onRetry={() => void albums.refetch()}
        isRetrying={albums.isFetching}
      />
    );
  } else if (!albums.isSuccess) {
    body = <AlbumGridSkeleton />;
  } else if (albums.data.length === 0) {
    // One line where the albums go, pointing to the screen's "+", as every
    // pushed screen with a create action says empty (Documents, Service
    // hours, Events; writing.md, empty-states plan rule 7).
    body = (
      <InlineNote>{`${PHOTOS_COPY.emptyChapter}. Tap + to make the first album.`}</InlineNote>
    );
  } else {
    body = <AlbumGrid albums={albums.data} onOpen={open} menuFor={menuFor} />;
  }

  return (
    <ScreenShell
      title={PHOTOS_COPY.title}
      back={BACK_TO_YOU}
      refresh={() => albums.refetch()}
      createAction={{ label: PHOTOS_COPY.newAlbum, onPress: newAlbum }}
    >
      {body}
      {failure ? (
        <Text accessibilityLiveRegion="polite" style={styles.failure}>
          {failure}
        </Text>
      ) : null}
      {itemMenu.element}
      <NameSheet
        ref={newRef}
        title={PHOTOS_COPY.newAlbum}
        submitLabel={PHOTOS_COPY.createAlbum}
        placeholder={PHOTOS_COPY.titlePlaceholder}
        fieldLabel={PHOTOS_COPY.albumTitle}
        maxLength={ALBUM_TITLE_MAX_LENGTH}
        onSubmit={async (title) => {
          if (writeBlockedReason) return writeBlockedReason;
          try {
            const album = await create.mutateAsync(title);
            // Straight into Add photos: an empty album's next step.
            router.push({
              pathname: "/photo-album",
              params: { id: album.id, add: "1" },
            });
            return null;
          } catch (error) {
            return photosFailure(
              PHOTOS_WRITE_FAILED.create,
              errorCopy(error, undefined, { serverWritesForMembers: true }),
            );
          }
        }}
      />
      {renaming ? (
        <NameSheet
          key={renaming.id}
          ref={renameRef}
          title={PHOTOS_COPY.rename}
          submitLabel={PHOTOS_COPY.rename}
          placeholder={PHOTOS_COPY.titlePlaceholder}
          fieldLabel={PHOTOS_COPY.albumTitle}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          initialName={renaming.title}
          onClosed={() => setRenaming(null)}
          onSubmit={(title) => renameAlbum(update, renaming.id, title)}
        />
      ) : null}
    </ScreenShell>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    failure: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructiveText,
      paddingHorizontal: tokens.spacing.xs,
    },
  });
}
