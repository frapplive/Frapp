import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isViewableImage } from "@repo/chat-core/attachments";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  useAddAlbumPhotos,
  useCreatePhotoAlbum,
  useMessagesAttachments,
  type MessageAttachment,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  albumMadeForBurst,
  forgetAlbumForBurst,
  rememberAlbumForBurst,
} from "@repo/hooks/use-photo-burst-offer";
import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photoCountLabel,
  photosFailure,
} from "@repo/validation";
import { PhotoSquare } from "../photos/photo-square";
import { color, radius, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";

/**
 * The album offer under a burst of your own photos (#6462, #6892;
 * `spec/behavior/photos.md` § The offer after a burst), web's
 * `apps/web/frapp/chat/album-offer.tsx` on the phone. No board draws it:
 * one quiet line under the message, built like the hint under your own
 * message (`chat-hint-line.tsx`): two quiet buttons and a close. It is never
 * automatic and never comes back once dismissed. Google Photos offers an
 * album the same way after a share, and GroupMe keeps a chat's photos as
 * albums.
 */

/** What a row needs to draw the offer under its message. */
export type AlbumOfferKit = {
  /** Opens the dialog below with the burst's photos. */
  onMake: () => void;
  /** Turns the channel's own album on; `null` without `channels:manage`. */
  onKeep: (() => void) | null;
  /** The channel's album is being turned on. */
  keeping: boolean;
  onDismiss: () => void;
};

/**
 * The offer's actions, for a screen reader on the row: the row is one
 * element, so the buttons drawn inside it are reached as its actions.
 */
export const ALBUM_OFFER_ACTIONS = {
  make: { name: "album-offer-make", label: ALBUM_OFFER_WORDS.make },
  keep: { name: "album-offer-keep", label: ALBUM_OFFER_WORDS.keep },
  dismiss: {
    name: "album-offer-dismiss",
    label: `${ALBUM_OFFER_WORDS.dismiss}: ${ALBUM_OFFER_WORDS.make}`,
  },
} as const;

/** The offer's actions a row lists, in the line's order. */
export function albumOfferActions(
  offer: AlbumOfferKit,
): { name: string; label: string }[] {
  return [
    ALBUM_OFFER_ACTIONS.make,
    ...(offer.onKeep ? [ALBUM_OFFER_ACTIONS.keep] : []),
    ALBUM_OFFER_ACTIONS.dismiss,
  ];
}

/** Runs one of the offer's row actions; false when the name isn't one. */
export function runAlbumOfferAction(
  offer: AlbumOfferKit,
  name: string,
): boolean {
  if (name === ALBUM_OFFER_ACTIONS.make.name) offer.onMake();
  else if (name === ALBUM_OFFER_ACTIONS.keep.name && offer.onKeep) {
    if (!offer.keeping) offer.onKeep();
  } else if (name === ALBUM_OFFER_ACTIONS.dismiss.name) offer.onDismiss();
  else return false;
  return true;
}

export function AlbumOfferLine({
  offer,
  end = false,
}: {
  offer: AlbumOfferKit;
  /** Under a bubble of the viewer's own, at the right edge. */
  end?: boolean;
}) {
  return (
    <View testID="album-offer" style={[styles.line, end && styles.lineEnd]}>
      <Button
        variant="quiet"
        size="base"
        label={ALBUM_OFFER_WORDS.make}
        onPress={offer.onMake}
      />
      {offer.onKeep ? (
        <Button
          variant="quiet"
          size="base"
          label={ALBUM_OFFER_WORDS.keep}
          pending={offer.keeping}
          onPress={offer.onKeep}
        />
      ) : null}
      <IconButton
        size="base"
        symbol="close"
        label={ALBUM_OFFER_WORDS.dismiss}
        onPress={offer.onDismiss}
      />
    </View>
  );
}

/** The most photos the dialog draws before it counts the rest. */
const TILES_SHOWN = 10;

/**
 * Make an album from a burst: the photos, one title, Create album. The
 * burst's photos are already picked, so this asks the API what Photos' New
 * album and Add photos do in one dialog: make the album, then add the chat
 * photos to it by their attachment ids.
 */
export function MakeAlbumDialog({
  channelId,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  /** The burst being made into an album; `null` keeps the dialog shut. */
  burst: PhotoBurst | null;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  // Mounted while open, so each opening starts with an empty title.
  if (!burst) return null;
  return (
    <MakeAlbumForm
      key={burst.key}
      channelId={channelId}
      burst={burst}
      onClose={onClose}
      onMade={onMade}
    />
  );
}

function MakeAlbumForm({
  channelId,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  burst: PhotoBurst;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  const files = useMessagesAttachments(channelId, burst.messageIds, true);
  const photos = files.data?.filter((file) =>
    isViewableImage(file.content_type),
  );
  const create = useCreatePhotoAlbum();
  const add = useAddAlbumPhotos();
  // The album once it is made: a failed add tries again into this one,
  // never into a second album, even after the dialog closes and reopens.
  const [made, setMade] = useState(() => albumMadeForBurst(burst.key));
  const [title, setTitle] = useState(made?.title ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  // A ref, so a second press in the same frame doesn't send twice.
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const name = title.trim();
  const sent = photos?.slice(0, ALBUM_ADD_MAX) ?? [];

  async function make() {
    if (sending.current || sent.length === 0) return;
    if (!made && !name) return;
    sending.current = true;
    setPending(true);
    setProblem(null);
    try {
      let album = made;
      if (!album) {
        try {
          const created = await create.mutateAsync(name);
          album = { id: created.id, title: created.title };
          rememberAlbumForBurst(burst.key, album);
          setMade(album);
        } catch (error) {
          setProblem(
            photosFailure(
              PHOTOS_WRITE_FAILED.create,
              errorCopy(error, undefined, { serverWritesForMembers: true }),
            ),
          );
          return;
        }
      }
      try {
        await add.mutateAsync({
          albumId: album.id,
          chat_attachment_ids: sent.map((photo) => photo.id),
        });
      } catch (error) {
        setProblem(
          photosFailure(
            ALBUM_OFFER_WORDS.addFailed,
            errorCopy(error, undefined, { serverWritesForMembers: true }),
          ),
        );
        return;
      }
      forgetAlbumForBurst(burst.key);
      onMade(album);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  const unmet = files.isError
    ? ALBUM_OFFER_WORDS.photosLoadFailedWord
    : !made && !name
      ? ALBUM_OFFER_WORDS.needsTitle
      : null;

  return (
    <Dialog
      open
      title={PHOTOS_COPY.newAlbum}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={made ? ALBUM_OFFER_WORDS.tryAgain : PHOTOS_COPY.createAlbum}
            unmet={unmet}
            pending={pending || (!photos && !files.isError)}
            onPress={() => void make()}
          />
        </>
      }
    >
      <View style={styles.body}>
        <Tiles
          photos={photos}
          count={burst.photoCount}
          failed={files.isError && !photos}
        />
        {photos && photos.length > ALBUM_ADD_MAX ? (
          <Text style={styles.muted}>{ALBUM_OFFER_WORDS.firstOnly}</Text>
        ) : null}
        <Field label={PHOTOS_COPY.albumTitle} error={problem}>
          <TextField
            size="base"
            autoFocus={!made}
            value={title}
            maxLength={ALBUM_TITLE_MAX_LENGTH}
            placeholder={PHOTOS_COPY.titlePlaceholder}
            // Made: the album has its name, and the press left only adds.
            disabled={made !== null}
            onChangeText={(next) => {
              setProblem(null);
              setTitle(next);
            }}
            onSubmitEditing={() => void make()}
            returnKeyType="done"
          />
        </Field>
      </View>
    </Dialog>
  );
}

/** The burst's photos as small squares, named once by how many there are. */
function Tiles({
  photos,
  count,
  failed,
}: {
  /** `undefined` while they are read. */
  photos: MessageAttachment[] | undefined;
  /** How many the messages say they carry, for the shape while reading. */
  count: number;
  failed: boolean;
}) {
  if (failed) {
    return <Text style={styles.bad}>{ALBUM_OFFER_WORDS.photosLoadFailed}</Text>;
  }
  const total = photos?.length ?? count;
  // Past the last tile, the rest are counted on it.
  const drawn = total > TILES_SHOWN ? TILES_SHOWN - 1 : total;
  return (
    <View
      testID="album-offer-tiles"
      accessible
      accessibilityLabel={photoCountLabel(total)}
      accessibilityState={{ busy: !photos }}
      style={styles.tiles}
    >
      {Array.from({ length: drawn }, (_, index) => {
        const photo = photos?.[index];
        return (
          <View key={photo?.id ?? index} style={styles.tile}>
            {photo ? (
              <PhotoSquare
                cacheId={`chat:${photo.id}`}
                image={{
                  url: photo.download_url,
                  preview_url: photo.preview_url ?? null,
                  width: photo.width,
                  height: photo.height,
                  thumbhash: photo.thumbhash ?? null,
                }}
              />
            ) : null}
          </View>
        );
      })}
      {total > drawn ? (
        <View style={[styles.tile, styles.more]}>
          <Text style={styles.moreWords}>{`+${total - drawn}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
    marginTop: space[1.5],
  },
  lineEnd: { justifyContent: "flex-end" },
  body: { gap: space[3] },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  tile: {
    width: space[12],
    height: space[12],
    overflow: "hidden",
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  more: { alignItems: "center", justifyContent: "center" },
  moreWords: { ...text("label", "semibold"), color: color.textMuted },
  muted: { ...text("meta"), color: color.textMuted },
  bad: { ...text("meta"), color: color.bad },
});
