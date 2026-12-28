import { StyleSheet, Text, View } from "react-native";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import type { MessageAttachment } from "@repo/hooks";
import {
  useMakeAlbumForm,
  type AlbumOfferKit,
  type AlbumTiles,
} from "@repo/hooks/use-photo-burst-offer";
import {
  ALBUM_OFFER_WORDS,
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  photoCountLabel,
} from "@repo/validation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { PhotoImage } from "@repo/ui/phone/photo-image";
import { color, radius, space, text } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Button } from "@repo/ui/phone/button";
import { MessageLine } from "@repo/ui/phone/message-line";
import { Dialog } from "@repo/ui/phone/dialog";
import { Field, TextField } from "@repo/ui/phone/field";
import { AudienceLine } from "@repo/ui/phone/audience-line";

export type { AlbumOfferKit };

/**
 * The album offer under a burst of your own photos (#6462, #6892;
 * `spec/behavior/photos.md` § The offer after a burst), as web's. It is never
 * automatic and never comes back once dismissed.
 */
export function AlbumOfferLine({
  offer,
  own,
}: {
  offer: AlbumOfferKit;
  /** Under the viewer's own bubble. */
  own: boolean;
}) {
  const make = { label: ALBUM_OFFER_WORDS.make, onPress: offer.onMake };
  const keep = offer.onKeep && {
    label: ALBUM_OFFER_WORDS.keep,
    pending: offer.keeping,
    onPress: offer.onKeep,
  };
  return (
    <MessageLine
      actions={keep ? [make, keep] : [make]}
      dismiss={{ label: ALBUM_OFFER_WORDS.dismiss, onPress: offer.onDismiss }}
      own={own}
    />
  );
}

/**
 * The most photos the dialog draws before it counts the rest: one row in the
 * phone's dialog, so the box stays short enough to sit above the keyboard.
 */
const TILES_SHOWN = 5;

/** Make an album from a burst: web's dialog of that name, on the phone. */
export function MakeAlbumDialog({
  channelId,
  channelName,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  channelName: string;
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
      channelName={channelName}
      burst={burst}
      onClose={onClose}
      onMade={onMade}
    />
  );
}

function MakeAlbumForm({
  channelId,
  channelName,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  channelName: string;
  burst: PhotoBurst;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  // Shared with web's dialog: the photos, the title, the two requests, and
  // the album kept for a retry, even after the dialog closes and reopens.
  const form = useMakeAlbumForm({
    channelId,
    channelName,
    burst,
    tilesShown: TILES_SHOWN,
    onMade,
  });
  useFailureToast(form.failure, {
    track: "Album from chat photos: failed",
    retry: () => void form.submit(),
  });
  return (
    <Dialog
      open
      title={PHOTOS_COPY.newAlbum}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            track="album-offer: press words"
            variant="main"
            label={form.pressWords}
            unmet={form.unmet}
            pending={form.pending}
            onPress={() => void form.submit()}
          />
        </>
      }
    >
      <View style={styles.body}>
        {form.filesFailed ? (
          <Text style={styles.bad}>{ALBUM_OFFER_WORDS.photosLoadFailed}</Text>
        ) : (
          <Tiles tiles={form.tiles} />
        )}
        {form.overLimit ? (
          <Text style={styles.muted}>{ALBUM_OFFER_WORDS.firstOnly}</Text>
        ) : null}
        {form.line ? <AudienceLine>{form.line}</AudienceLine> : null}
        <Field label={PHOTOS_COPY.albumTitle}>
          <TextField
            autoFocus={!form.made}
            value={form.title}
            maxLength={ALBUM_TITLE_MAX_LENGTH}
            placeholder={PHOTOS_COPY.titlePlaceholder}
            // Made: the album has its name, and the press left only adds.
            disabled={form.made}
            onChangeText={form.setTitle}
            onSubmitEditing={() => void form.submit()}
            returnKeyType="done"
          />
        </Field>
      </View>
    </Dialog>
  );
}

/** The burst's photos as one row of squares, named once by how many. */
function Tiles({ tiles }: { tiles: AlbumTiles }) {
  return (
    <View
      testID="album-offer-tiles"
      accessible
      accessibilityLabel={photoCountLabel(tiles.total)}
      accessibilityState={{ busy: !tiles.photos }}
      style={styles.tiles}
    >
      {Array.from({ length: tiles.drawn }, (_, index) => {
        const photo = tiles.photos?.[index];
        return (
          <View key={photo?.id ?? index} style={styles.tile}>
            {photo ? <Tile photo={photo} /> : null}
          </View>
        );
      })}
      {tiles.more > 0 ? (
        <View style={[styles.tile, styles.more]}>
          <Text style={styles.moreWords}>{`+${tiles.more}`}</Text>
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
