import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { isViewableImage } from "@repo/chat-core/attachments";
import { forwardedAttachmentLabel } from "@repo/chat-core/forwarded";
import {
  gifBoxSize,
  type AttachmentPhoto,
  type ChatMessage,
  type MessageGif,
} from "@repo/chat-core/types";
import { formatBytes } from "@repo/formatting";
import {
  useAutoplayGifs,
  useMessageAttachments,
  type MessageAttachment,
} from "@repo/hooks";
import { MESSAGE_WORDS, isDecodableThumbhash } from "@repo/validation";
import {
  attachmentMatchKey,
  localPhotosFor,
  type LocalPhoto,
} from "@/lib/chat/local-photos";
import { reportGifAnimationError } from "@/lib/chat/gif-animation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { PhotoImage, type PhotoSource } from "@/lib/photo-image";
import { color, radius, size, space, text } from "../theme";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * A message's photos and files on the phone (#7570), the twin of web's
 * `message-files.tsx` (R6Chat): photos side by side as squares, a lone photo
 * at its own shape, and a file as a row with its name and size. The links
 * are signed per request and read for every message on screen in one batch
 * (`useMessageAttachments`), as web and today's phone chat do.
 *
 * Before the read lands each photo's box is drawn at once from the
 * message's own geometry (`attachment_photos`, #3879), blurred from its
 * ThumbHash, so nothing below it moves when the photo arrives. The sender's
 * own photos draw from the phone while the message sends and after
 * (`lib/chat/local-photos.ts`), so the sender's thread never downloads back
 * what was just uploaded.
 *
 * A photo opens the photo viewer (`./photo-viewer`, which the row hosts); a
 * file opens its signed link, which downloads it. Each one passes the row's
 * press and hold on, so a photo-only message still opens its sheet.
 */
export function MessageFiles({
  message,
  own,
  onRead,
  onOpenPhoto,
  onLongPress,
}: {
  message: ChatMessage;
  /** The viewer's own message in Bubbles: drawn on the right. */
  own: boolean;
  /** Hands the row what was read, for its label, its actions and the viewer. */
  onRead: (files: readonly MessageAttachment[]) => void;
  onOpenPhoto: (id: string) => void;
  onLongPress?: () => void;
}) {
  const count = message.attachment_count;
  const confirmed = message._status === "confirmed";
  const query = useMessageAttachments(
    message.channel_id,
    message.id,
    confirmed && count > 0,
  );
  const data = query.data;
  useEffect(() => {
    if (data) onRead(data);
  }, [data, onRead]);
  const local = localPhotosFor(message.client_message_id);
  const localPhotos = local && local.length === count ? local : undefined;

  if (!confirmed || query.isPending) {
    return localPhotos ? (
      <Photos own={own}>
        {localPhotos.map((photo, index) => (
          <PhotoTile
            key={index}
            source={{ uri: photo.uri }}
            recyclingKey={photo.uri}
            width={photo.width}
            height={photo.height}
            alone={localPhotos.length === 1}
          />
        ))}
      </Photos>
    ) : (
      <Waiting count={count} known={message.attachment_photos} own={own} />
    );
  }
  // A background refetch that fails keeps what it had; only a first read
  // that fails says so.
  if (!data) {
    return (
      <Text style={[styles.failed, own && styles.endText]}>
        {MESSAGE_WORDS.filesFailed(count)}
      </Text>
    );
  }
  const mine = new Map<string, LocalPhoto>();
  for (const photo of localPhotos ?? []) {
    if (photo.match) mine.set(photo.match, photo);
  }
  const photos = data.filter((file) => isViewableImage(file.content_type));
  const files = data.filter((file) => !isViewableImage(file.content_type));
  return (
    <View style={styles.all}>
      {photos.length > 0 ? (
        <Photos own={own}>
          {photos.map((photo) => {
            const local = mine.get(
              attachmentMatchKey(photo.filename, photo.byte_size),
            );
            // The timeline draws the preview copy where there is one; the
            // original is what a preview that fails, or a local file the OS
            // cleaned up, falls back to.
            const original: PhotoSource = {
              uri: photo.download_url,
              cacheKey: chatPhotoCacheKey(photo.id, "original"),
            };
            const source: PhotoSource = local
              ? { uri: local.uri }
              : photo.preview_url
                ? {
                    uri: photo.preview_url,
                    cacheKey: chatPhotoCacheKey(photo.id, "preview"),
                  }
                : original;
            return (
              <PhotoTile
                key={photo.id}
                source={source}
                fallback={source === original ? undefined : original}
                recyclingKey={photo.id}
                thumbhash={local ? null : photo.thumbhash}
                width={local?.width ?? photo.width ?? null}
                height={local?.height ?? photo.height ?? null}
                alone={photos.length === 1}
                label={MESSAGE_WORDS.openPhoto(photo.filename)}
                onPress={() => onOpenPhoto(photo.id)}
                onLongPress={onLongPress}
              />
            );
          })}
        </Photos>
      ) : null}
      {files.map((file) => (
        <Pressable
          key={file.id}
          testID="message-file"
          accessibilityRole="button"
          accessibilityLabel={MESSAGE_WORDS.openLink(file.filename)}
          onPress={() => openChatFile(file.download_url)}
          onLongPress={onLongPress}
          style={({ pressed }) => [
            styles.file,
            own && styles.end,
            pressed && styles.fileDown,
          ]}
        >
          <Symbol name="attachment" size="small" tint={color.textMuted} />
          <Text numberOfLines={1} style={styles.fileName}>
            {file.filename}
          </Text>
          {file.byte_size ? (
            <Text style={styles.fileSize}>{formatBytes(file.byte_size)}</Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

let opening = false;

/**
 * Opens a message's file through its signed link, which downloads it, in
 * the in-app browser today's phone chat uses for the same link. One at a
 * time: iOS refuses a second presentation while one shows. One that won't
 * open says so, as the new tree's other links do.
 */
export function openChatFile(url: string) {
  if (opening) return;
  opening = true;
  void WebBrowser.openBrowserAsync(url)
    .catch(() => toast({ line: MESSAGE_WORDS.fileOpenFailed }))
    .finally(() => {
      opening = false;
    });
}

/** What a message's files say in its row's label, before and after the read. */
export function spokenFiles(
  message: ChatMessage,
  read: readonly MessageAttachment[] | null,
): string | null {
  const count = message.attachment_count;
  if (!(count > 0)) return null;
  if (read) {
    const photos = read.filter((file) => isViewableImage(file.content_type));
    return MESSAGE_WORDS.attached(
      photos.length,
      read
        .filter((file) => !isViewableImage(file.content_type))
        .map((file) => file.filename),
    );
  }
  const known = message.attachment_photos;
  return known && known.length <= count
    ? MESSAGE_WORDS.attached(known.length, count - known.length)
    : forwardedAttachmentLabel(count);
}

/** The photos of a message, side by side and wrapping. */
function Photos({ own, children }: { own: boolean; children: ReactNode }) {
  return (
    <View testID="message-photos" style={[styles.photos, own && styles.end]}>
      {children}
    </View>
  );
}

/**
 * The boxes a message's files take while they are read: each photo at its
 * own shape with its blur where the message carries its geometry, and each
 * file as an empty file row. Without the geometry, up to three squares, as
 * web draws.
 */
function Waiting({
  count,
  known,
  own,
}: {
  count: number;
  known: readonly AttachmentPhoto[] | undefined;
  own: boolean;
}) {
  const photos = known && known.length <= count ? known : null;
  return (
    <View
      testID="message-files-waiting"
      style={styles.all}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {photos && photos.length === 0 ? null : (
        <Photos own={own}>
          {photos
            ? photos.map((photo, index) => (
                <PhotoTile
                  key={index}
                  thumbhash={photo.thumbhash}
                  width={photo.width}
                  height={photo.height}
                  alone={photos.length === 1}
                />
              ))
            : Array.from({ length: Math.min(count, 3) }, (_, index) => (
                <PhotoTile
                  key={index}
                  width={null}
                  height={null}
                  alone={false}
                />
              ))}
        </Photos>
      )}
      {photos
        ? Array.from({ length: count - photos.length }, (_, index) => (
            <View
              key={index}
              testID="message-file-waiting"
              style={[styles.file, own && styles.end]}
            />
          ))
        : null}
    </View>
  );
}

/**
 * One photo: a square among several, or a lone photo at its own shape
 * inside the lone photo's box, as web fits it. With no picture yet it is
 * its blur, or the neutral tile. Only a photo that opens is a control: one
 * that doesn't leaves the row's touch alone, so a press and hold on a photo
 * still on its way opens the message's sheet.
 */
function PhotoTile({
  source,
  fallback,
  recyclingKey,
  thumbhash,
  width,
  height,
  alone,
  label,
  onPress,
  onLongPress,
}: {
  source?: PhotoSource;
  fallback?: PhotoSource;
  recyclingKey?: string;
  thumbhash?: string | null;
  width: number | null;
  height: number | null;
  alone: boolean;
  label?: string;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const shape = alone && width && height ? fit(width, height) : SQUARE;
  // A hash the decoder can't read in full would crash it on iOS; the API
  // refuses those since #3879, and older rows are checked here.
  const blur = isDecodableThumbhash(thumbhash) ? thumbhash : null;
  const picture = source ? (
    <PhotoImage
      source={source}
      fallback={fallback}
      thumbhash={blur}
      recyclingKey={recyclingKey ?? source.uri}
      contentFit="cover"
      style={styles.picture}
    />
  ) : blur ? (
    <Image
      placeholder={{ thumbhash: blur }}
      placeholderContentFit="cover"
      style={styles.picture}
      accessible={false}
    />
  ) : null;
  return onPress ? (
    <Pressable
      testID="message-photo"
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.photo, shape]}
    >
      {picture}
    </Pressable>
  ) : (
    <View testID="message-photo" style={[styles.photo, shape]}>
      {picture}
    </View>
  );
}

const SQUARE = { width: size.photo, height: size.photo };

/** The lone photo's box, which a GIF is held to as well. */
const ALONE = { width: size.photoAlone, height: size.photoAlone };

/**
 * The box a photo or GIF of this shape takes inside the lone photo's
 * square (`gifBoxSize`, web's `fit`), held to the room the row has: past
 * it, the width gives and the shape holds.
 */
function fit(width: number, height: number) {
  const box = gifBoxSize({ width, height }, ALONE);
  return {
    width: box.width,
    aspectRatio: width / height,
    maxWidth: "100%" as const,
  };
}

/** A still GIF's tap, for the row to offer a screen reader. */
export type GifControl = { playing: boolean; toggle: () => void };

/**
 * A GIF message's GIF (#4631), the phone twin of web's row `Gif`: at its own
 * shape inside the lone photo's box, looping and silent from expo-image's
 * disk cache. As today's phone chat does, with Play GIFs automatically off
 * (#4657) it holds its first frame under a "GIF" mark and a tap plays it
 * until the next tap; turning the switch off while one plays stops it.
 */
export function MessageGifTile({
  gif,
  own,
  onLongPress,
  onControl,
}: {
  gif: MessageGif;
  own: boolean;
  onLongPress?: () => void;
  /** Hands the row the GIF's play and pause while it is held still. */
  onControl?: (control: GifControl | null) => void;
}) {
  const still = !useAutoplayGifs();
  const [played, setPlayed] = useState(false);
  // A tap's play lasts while the switch stays off: turned on and off again,
  // the GIF starts still. Reset during render, not in an effect.
  const [playedUnder, setPlayedUnder] = useState(still);
  if (playedUnder !== still) {
    setPlayedUnder(still);
    if (played) setPlayed(false);
  }
  const playing = !still || played;
  const image = useRef<Image>(null);
  // The first render needs no call: expo-image applies `autoplay` as the
  // image loads. Only a later change goes through the handle; a row the
  // list unmounted since rejects, and there is nothing left to play.
  const applied = useRef(playing);
  useEffect(() => {
    if (applied.current === playing) return;
    applied.current = playing;
    const handle = image.current;
    if (!handle) return;
    (playing ? handle.startAnimating() : handle.stopAnimating()).catch(
      reportGifAnimationError,
    );
  }, [playing]);
  // The row is one element to a screen reader, so the tap that plays a
  // still GIF is handed up to be one of its actions.
  useEffect(() => {
    onControl?.(
      still
        ? { playing: played, toggle: () => setPlayed((now) => !now) }
        : null,
    );
  }, [still, played, onControl]);
  useEffect(() => () => onControl?.(null), [onControl]);
  return (
    <Pressable
      testID="message-gif"
      accessibilityRole={still ? "button" : "image"}
      accessibilityLabel={MESSAGE_WORDS.gif(gif.title)}
      accessibilityHint={
        still
          ? played
            ? MESSAGE_WORDS.pauseGif
            : MESSAGE_WORDS.playGif
          : undefined
      }
      onPress={still ? () => setPlayed((now) => !now) : undefined}
      onLongPress={onLongPress}
      style={[
        styles.photo,
        styles.gif,
        own && styles.end,
        fit(gif.width, gif.height),
      ]}
    >
      <Image
        ref={image}
        source={{ uri: gif.url }}
        style={styles.picture}
        contentFit="cover"
        cachePolicy="disk"
        recyclingKey={gif.url}
        autoplay={playing}
        accessible={false}
      />
      {still && !played ? (
        <View
          testID="message-gif-still"
          pointerEvents="none"
          style={styles.badge}
        >
          <Text style={styles.badgeText}>{MESSAGE_WORDS.gifBadge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  all: { gap: space[1.5], marginTop: space[1.5], alignSelf: "stretch" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  end: { justifyContent: "flex-end", alignSelf: "flex-end" },
  endText: { textAlign: "right" },
  photo: {
    overflow: "hidden",
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.fillActive,
  },
  picture: { width: "100%", height: "100%" },
  gif: { marginTop: space[1.5] },
  file: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    height: size.rowCompact,
    maxWidth: "100%",
    paddingHorizontal: space[3],
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.fillHover,
  },
  fileDown: { backgroundColor: color.fillActive },
  fileName: { ...text("label"), color: color.text, flexShrink: 1 },
  fileSize: { ...text("small"), color: color.textFaint },
  failed: { ...text("meta"), color: color.bad, marginTop: space[1] },
  badge: {
    position: "absolute",
    left: space[1.5],
    bottom: space[1.5],
    paddingHorizontal: space[1.5],
    paddingVertical: space[0.5],
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
  },
  badgeText: { ...text("caption"), color: color.text },
});
