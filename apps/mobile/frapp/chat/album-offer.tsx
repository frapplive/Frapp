import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isViewableImage } from "@repo/chat-core/attachments";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import { useMessagesAttachments, type MessageAttachment } from "@repo/hooks";
import {
  useMakeAlbumFromBurst,
  type AlbumOfferKit,
} from "@repo/hooks/use-photo-burst-offer";
import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  photoCountLabel,
} from "@repo/validation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { PhotoImage } from "@/lib/photo-image";
import { color, radius, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";

/**
 * The album offer under a burst of your own photos (#6462, #6892;
 * `spec/behavior/photos.md` § The offer after a burst), web's
 * `apps/web/frapp/chat/album-offer.tsx` on the phone, with the same words in
 * the same order. No board draws it: one quiet line under the message, drawn
 * as the phone's hint under your own message is (`chat-hint-line.tsx`),
 * bold word actions and a close, so the two offers a message can carry look
 * alike and a long action wraps rather than being cut short at a large text
 * size. It is never automatic and never comes back once dismissed. Google
 * Photos offers an album the same way after a share, and GroupMe keeps a
 * chat's photos as albums.
 *
 * Which burst is offered, its actions and the dialog's requests are shared
 * with web (`useAlbumOffer`, `useMakeAlbumFromBurst` in `@repo/hooks`).
 */

export type { AlbumOfferKit };

/**
 * The offer's actions, for a screen reader on the row: the row is one
 * element, so the words drawn inside it are reached as its actions.
 */
export const ALBUM_OFFER_ACTIONS = {
  make: { name: "album-offer-make", label: ALBUM_OFFER_WORDS.make },
  keep: { name: "album-offer-keep", label: ALBUM_OFFER_WORDS.keep },
  dismiss: {
    name: "album-offer-dismiss",
    label: `${ALBUM_OFFER_WORDS.dismiss}: ${ALBUM_OFFER_WORDS.make}`,
  },
} as const;

/**
 * The offer's actions a row lists, in the line's order. Keep leaves the
 * list while the channel's album is being turned on, as the drawn word
 * greys: offered again, it would do nothing and say nothing.
 */
export function albumOfferActions(
  offer: AlbumOfferKit,
): { name: string; label: string }[] {
  return [
    ALBUM_OFFER_ACTIONS.make,
    ...(offer.onKeep && !offer.keeping ? [ALBUM_OFFER_ACTIONS.keep] : []),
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
      <Action label={ALBUM_OFFER_WORDS.make} onPress={offer.onMake} />
      {offer.onKeep ? (
        <Action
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

/** A word action on the line: the text's own colour, bold, and it wraps. */
function Action({
  label,
  onPress,
  pending = false,
}: {
  label: string;
  onPress: () => void;
  /** Its request is under way: greyed, and a press does nothing. */
  pending?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: pending, busy: pending }}
      hitSlop={{
        top: space[3],
        bottom: space[3],
        left: space[2],
        right: space[2],
      }}
      style={styles.actionBox}
      onPress={pending ? undefined : onPress}
    >
      <Text style={[styles.action, pending && styles.actionPending]}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The most photos the dialog draws before it counts the rest: one row in the
 * phone's dialog, so the box stays short enough to sit above the keyboard.
 */
const TILES_SHOWN = 5;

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
  // The album once it is made: a failed add tries again into this one,
  // never into a second album, even after the dialog closes and reopens.
  const {
    made,
    pending,
    problem,
    clearProblem,
    make: makeAlbum,
  } = useMakeAlbumFromBurst(burst.key);
  const [title, setTitle] = useState(made?.title ?? "");
  const name = title.trim();
  const sent = photos?.slice(0, ALBUM_ADD_MAX) ?? [];

  const make = async () => {
    const album = await makeAlbum(
      title,
      sent.map((photo) => photo.id),
    );
    if (album) onMade(album);
  };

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
              clearProblem();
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
            {photo ? <Tile photo={photo} /> : null}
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

/**
 * One photo, drawn from the same disk copies the timeline drew it from
 * (`chatPhotoCacheKey`), so opening the dialog downloads nothing again.
 */
function Tile({ photo }: { photo: MessageAttachment }) {
  const original = {
    uri: photo.download_url,
    cacheKey: chatPhotoCacheKey(photo.id, "original"),
  };
  const preview = photo.preview_url
    ? {
        uri: photo.preview_url,
        cacheKey: chatPhotoCacheKey(photo.id, "preview"),
      }
    : null;
  return (
    <PhotoImage
      source={preview ?? original}
      fallback={preview ? original : undefined}
      thumbhash={photo.thumbhash ?? null}
      recyclingKey={photo.id}
      contentFit="cover"
      style={StyleSheet.absoluteFill}
    />
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[3],
    marginTop: space[1],
  },
  lineEnd: { justifyContent: "flex-end" },
  actionBox: { flexShrink: 1 },
  action: { ...text("meta", "semibold"), color: color.text },
  actionPending: { color: color.textFaint },
  body: { gap: space[3] },
  tiles: { flexDirection: "row", gap: space[1.5] },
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
