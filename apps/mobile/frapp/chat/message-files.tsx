import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { isViewableImage } from "@repo/chat-core/attachments";
import { forwardedAttachmentLabel } from "@repo/chat-core/forwarded";
import { type AttachmentPhoto, type ChatMessage } from "@repo/chat-core/types";
import { formatBytes } from "@repo/formatting";
import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { isPdfAttachment } from "@repo/hooks/preview-kind";
import { MESSAGE_WORDS, isDecodableThumbhash } from "@repo/validation";
import {
  attachmentMatchKey,
  localPhotosFor,
  type LocalPhoto,
} from "@/lib/chat/local-photos";
import { useGifPlayback } from "@/lib/chat/gif-animation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { PhotoImage, type PhotoSource } from "@repo/ui/phone/photo-image";
import {
  FilesFailed,
  MessageFile,
  MessageFiles,
  MessageGif,
  MessagePhoto,
  MessagePhotos,
} from "@repo/ui/phone/message-files";
import { errorToast } from "@repo/ui/phone/toast";
import { viewerDraws } from "../resources/open-file";
import { canDrawPdf } from "../resources/pdf-file";
import { chatFilePath } from "../shell/places";
import { openLinkedPath } from "./open-link";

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
 * file opens as `openChatFile` says. Each one passes the row's press and hold
 * on, so a photo-only message still opens its sheet.
 */
export function MessageAttachments({
  message,
  own,
  onRead,
  onOpenPhoto,
  onHoldFile,
}: {
  message: ChatMessage;
  /** The viewer's own message in Bubbles: drawn on the right. */
  own: boolean;
  /** Hands the row what was read, for its label, its actions and the viewer. */
  onRead: (files: readonly MessageAttachment[]) => void;
  onOpenPhoto: (id: string) => void;
  /** A press and hold on a photo or a file: the message's sheet, naming it. */
  onHoldFile?: (id: string) => void;
}) {
  const count = message.attachment_count;
  const confirmed = message._status === "confirmed";
  const sending = message._status === "pending";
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
      <MessageFiles waiting sending={sending}>
        <MessagePhotos own={own}>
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
        </MessagePhotos>
      </MessageFiles>
    ) : (
      <Waiting
        count={count}
        known={message.attachment_photos}
        own={own}
        sending={sending}
      />
    );
  }
  // A background refetch that fails keeps what it had; only a first read
  // that fails says so.
  if (!data) {
    return <FilesFailed own={own} count={count} />;
  }
  const mine = new Map<string, LocalPhoto>();
  for (const photo of localPhotos ?? []) {
    mine.set(photo.match, photo);
  }
  const photos = data.filter((file) => isViewableImage(file.content_type));
  const files = data.filter((file) => !isViewableImage(file.content_type));
  return (
    <MessageFiles>
      {photos.length > 0 ? (
        <MessagePhotos own={own}>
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
                name={photo.filename}
                onOpen={() => onOpenPhoto(photo.id)}
                onLongPress={onHoldFile && (() => onHoldFile(photo.id))}
              />
            );
          })}
        </MessagePhotos>
      ) : null}
      {files.map((file) => (
        <MessageFile
          key={file.id}
          own={own}
          name={file.filename}
          size={file.byte_size ? formatBytes(file.byte_size) : null}
          onOpen={() => openChatFile(file, message.channel_id)}
          onLongPress={onHoldFile && (() => onHoldFile(file.id))}
        />
      ))}
    </MessageFiles>
  );
}

let opening = false;

/**
 * Opens a message's file. A PDF opens in Frapp's own viewer
 * (`./chat-file-screen`) where this build can draw it. Any other file opens
 * its signed link in the in-app browser, which downloads it. One at a time:
 * iOS refuses a second presentation while one shows. One that won't open says
 * so, as the new tree's other links do.
 */
export function openChatFile(file: MessageAttachment, channelId: string) {
  if (opening) return;
  if (viewerDrawsPdf(file)) {
    openLinkedPath(
      chatFilePath({ channelId, messageId: file.message_id, fileId: file.id }),
    );
    return;
  }
  opening = true;
  void WebBrowser.openBrowserAsync(file.download_url)
    .catch(() => errorToast({ line: MESSAGE_WORDS.fileOpenFailed }))
    .finally(() => {
      opening = false;
    });
}

/** Documents' own rule (`viewerDraws`), for a PDF: a photo has its viewer. */
const viewerDrawsPdf = (file: MessageAttachment) =>
  isPdfAttachment(file) &&
  viewerDraws(
    { ...file, storage_path: file.filename },
    { drawsPdf: canDrawPdf() },
  );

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
  sending,
}: {
  count: number;
  known: readonly AttachmentPhoto[] | undefined;
  own: boolean;
  sending: boolean;
}) {
  const photos = known && known.length <= count ? known : null;
  return (
    <MessageFiles waiting sending={sending}>
      {photos && photos.length === 0 ? null : (
        <MessagePhotos own={own}>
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
        </MessagePhotos>
      )}
      {photos
        ? Array.from({ length: count - photos.length }, (_, index) => (
            <MessageFile key={index} own={own} />
          ))
        : null}
    </MessageFiles>
  );
}

/** One photo. With no picture yet it is its blur, or the neutral tile. */
function PhotoTile({
  source,
  fallback,
  recyclingKey,
  thumbhash,
  width,
  height,
  alone,
  name,
  onOpen,
  onLongPress,
}: {
  source?: PhotoSource;
  fallback?: PhotoSource;
  recyclingKey?: string;
  thumbhash?: string | null;
  width: number | null;
  height: number | null;
  alone: boolean;
  name?: string;
  onOpen?: () => void;
  onLongPress?: () => void;
}) {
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
  return (
    <MessagePhoto
      whole={alone && width && height ? { width, height } : null}
      name={name}
      onOpen={onOpen}
      onLongPress={onLongPress}
    >
      {picture}
    </MessagePhoto>
  );
}

/** A still GIF's tap, for the row to offer a screen reader. */
export type GifControl = { playing: boolean; toggle: () => void };

/**
 * A GIF message's GIF (#4631), looping and silent from expo-image's disk
 * cache. As today's phone chat does, with Play GIFs automatically off (#4657)
 * it holds its first frame under a "GIF" mark and a tap plays it until the
 * next tap; turning the switch off while one plays stops it.
 */
export function MessageGifTile({
  gif,
  own,
  sending = false,
  onLongPress,
  onControl,
}: {
  gif: NonNullable<ChatMessage["gif"]>;
  own: boolean;
  sending?: boolean;
  onLongPress?: () => void;
  /** Hands the row the GIF's play and pause while it is held still. */
  onControl?: (control: GifControl | null) => void;
}) {
  const { still, played, playing, toggle, image } = useGifPlayback();
  // The row is one element to a screen reader, so the tap that plays a
  // still GIF is handed up to be one of its actions.
  useEffect(() => {
    onControl?.(still ? { playing: played, toggle } : null);
  }, [still, played, toggle, onControl]);
  useEffect(() => () => onControl?.(null), [onControl]);
  return (
    <MessageGif
      edges={gif}
      title={gif.title}
      own={own}
      sending={sending}
      still={still}
      playing={playing}
      onToggle={toggle}
      onLongPress={onLongPress}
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
    </MessageGif>
  );
}

const styles = StyleSheet.create({
  picture: { width: "100%", height: "100%" },
});
