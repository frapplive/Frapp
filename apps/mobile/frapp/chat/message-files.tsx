import { useEffect, useSyncExternalStore } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { isViewableImage } from "@repo/chat-core/attachments";
import { forwardedAttachmentLabel } from "@repo/chat-core/forwarded";
import { ownCopyOf } from "@repo/chat-core/sending-files";
import { type AttachmentPhoto, type ChatMessage } from "@repo/chat-core/types";
import { formatBytes, formatTimer } from "@repo/formatting";
import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { isPdfAttachment } from "@repo/hooks/preview-kind";
import { MESSAGE_WORDS, isDecodableThumbhash } from "@repo/validation";
import { useGifPlayback } from "@/lib/chat/gif-animation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { sendingPhotos } from "@/lib/chat/sending-photos";
import {
  type StagedPhoto,
  subscribeStagedPhotos,
} from "@/lib/chat/staged-photos";
import { useConnection } from "@/lib/connection/use-connection";
import { canPlayVideos, playsVideo } from "@/lib/video-playback";
import { PhotoImage, type PhotoSource } from "@repo/ui/phone/photo-image";
import {
  FilesFailed,
  type FileUpload,
  fileUpload,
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
import { uploadName } from "./composer-uploads";
import { openLinkedPath } from "./open-link";

/**
 * Whether one of a message's files is drawn with its photos and opens in the
 * photo viewer: a photo, or a video this phone plays (`playsVideo`). Any
 * other is a file row, a video this phone can't play among them.
 */
export const isMessageMedia = (file: MessageAttachment): boolean =>
  isViewableImage(file.content_type) || playsVideo(file.content_type);

const lengthOf = (seconds: number | null | undefined) =>
  seconds != null ? formatTimer(seconds) : null;

/**
 * A message's photos, videos and files on the phone (#7570, #9544), the twin
 * of web's `message-files.tsx` (R6Chat): photos and videos side by side as
 * squares, a lone one at its own shape, and a file as a row with its name
 * and size. A video is its first frame with a play mark and its length,
 * never the video itself. The links are signed per request and read for
 * every message on screen in one batch (`useMessageAttachments`), as web
 * and today's phone chat do.
 *
 * Before the read lands each photo's and video's box is drawn at once from
 * the message's own geometry (`attachment_photos`, #3879, and
 * `attachment_videos`), blurred from its ThumbHash, so nothing below it
 * moves when it arrives. The sender's own draw from the phone while they go
 * up, each under a ring of its own (#9543), and after
 * (`sendingPhotos.filesOf`), so the sender's thread never downloads back
 * what was just uploaded.
 *
 * A photo or a video opens the photo viewer (`./photo-viewer`, which the row
 * hosts), where a video plays; a file opens as `openChatFile` says. Each one
 * passes the row's press and hold on, so a photo-only message still opens
 * its sheet.
 */
export function MessageAttachments({
  message,
  own,
  onRead,
  onOpenPhoto,
  onHoldFile,
  onRetry,
}: {
  message: ChatMessage;
  /** The viewer's own message in Bubbles: drawn on the right. */
  own: boolean;
  /** Hands the row what was read, for its label, its actions and the viewer. */
  onRead: (files: readonly MessageAttachment[]) => void;
  onOpenPhoto: (id: string) => void;
  /** A press and hold on a photo or a file: the message's sheet, naming it. */
  onHoldFile?: (id: string) => void;
  /** Sends up again what didn't go: the press on a photo that failed. */
  onRetry?: () => void;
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
  const mine = useSyncExternalStore(subscribeStagedPhotos, () =>
    sendingPhotos.filesOf(message.client_message_id),
  );

  if (!confirmed || query.isPending) {
    return mine.length === count ? (
      <PhotosGoing photos={mine} own={own} onRetry={onRetry} />
    ) : (
      <Waiting
        count={count}
        known={knownMedia(message)}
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
  const photos = data.filter(isMessageMedia);
  const files = data.filter((file) => !isMessageMedia(file));
  return (
    <MessageFiles>
      {photos.length > 0 ? (
        <MessagePhotos own={own}>
          {photos.map((photo) => {
            const local = ownCopyOf(mine, photo);
            const video = !isViewableImage(photo.content_type);
            // The timeline draws the preview copy where there is one; the
            // original is what a preview that fails, or a local file the OS
            // cleaned up, falls back to. A video has only its first frame:
            // its original is never drawn as a picture.
            const original: PhotoSource | undefined = video
              ? undefined
              : {
                  uri: photo.download_url,
                  cacheKey: chatPhotoCacheKey(photo.id, "original"),
                };
            const source: PhotoSource | undefined = local?.previewUri
              ? { uri: local.previewUri }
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
                thumbhash={local?.previewUri ? null : photo.thumbhash}
                width={local?.width ?? photo.width ?? null}
                height={local?.height ?? photo.height ?? null}
                alone={photos.length === 1}
                name={photo.filename}
                video={video}
                length={video ? lengthOf(photo.duration_seconds) : null}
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

/**
 * The sender's own photos and videos, from the phone, until the server's are
 * read. A video's picture is its first frame, which comes a moment after it
 * is picked: until then its tile is empty under its ring.
 */
function PhotosGoing({
  photos,
  own,
  onRetry,
}: {
  photos: readonly StagedPhoto[];
  own: boolean;
  onRetry?: () => void;
}) {
  const { isOffline } = useConnection();
  return (
    <MessageFiles waiting={!photos.some(({ status }) => status === "failed")}>
      <MessagePhotos own={own}>
        {photos.map((photo, index) => (
          <PhotoTile
            key={photo.key}
            source={photo.previewUri ? { uri: photo.previewUri } : undefined}
            recyclingKey={photo.previewUri}
            width={photo.width}
            height={photo.height}
            alone={photos.length === 1}
            name={uploadName(index, Boolean(photo.video))}
            length={lengthOf(photo.video?.seconds)}
            upload={fileUpload(photo, { offline: isOffline, onRetry })}
          />
        ))}
      </MessagePhotos>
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

/**
 * The photos and videos a message says it carries, before its files are
 * read, or null when it doesn't say or says more than it has. On a build
 * that plays no video, its videos are among the files.
 */
function knownMedia(message: ChatMessage): {
  photos: readonly AttachmentPhoto[];
  videos: NonNullable<ChatMessage["attachment_videos"]>;
} | null {
  if (!message.attachment_photos && !message.attachment_videos) return null;
  const photos = message.attachment_photos ?? [];
  const videos = canPlayVideos() ? (message.attachment_videos ?? []) : [];
  return photos.length + videos.length <= message.attachment_count
    ? { photos, videos }
    : null;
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
    const videos = read.filter((file) => playsVideo(file.content_type));
    return MESSAGE_WORDS.attached(
      photos.length,
      read.filter((file) => !isMessageMedia(file)).map((file) => file.filename),
      videos.length,
    );
  }
  const known = knownMedia(message);
  return known
    ? MESSAGE_WORDS.attached(
        known.photos.length,
        count - known.photos.length - known.videos.length,
        known.videos.length,
      )
    : forwardedAttachmentLabel(count);
}

/**
 * The boxes a message's files take while they are read: each photo and video
 * at its own shape with its blur where the message carries its geometry, a
 * video with its length, and each file as an empty file row. Without the
 * geometry, up to three squares, as web draws.
 */
function Waiting({
  count,
  known,
  own,
  sending,
}: {
  count: number;
  known: ReturnType<typeof knownMedia>;
  own: boolean;
  sending: boolean;
}) {
  const media = known
    ? [
        ...known.photos.map((photo) => ({ ...photo, length: null })),
        ...known.videos.map((video) => ({
          ...video,
          length: lengthOf(video.seconds),
        })),
      ]
    : null;
  return (
    <MessageFiles waiting sending={sending}>
      {media && media.length === 0 ? null : (
        <MessagePhotos own={own}>
          {media
            ? media.map((one, index) => (
                <PhotoTile
                  key={index}
                  thumbhash={one.thumbhash}
                  width={one.width}
                  height={one.height}
                  alone={media.length === 1}
                  length={one.length}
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
      {media
        ? Array.from({ length: count - media.length }, (_, index) => (
            <MessageFile key={index} own={own} />
          ))
        : null}
    </MessageFiles>
  );
}

/**
 * One photo, or one video by its first frame. With no picture yet it is its
 * blur, or the neutral tile.
 */
function PhotoTile({
  source,
  fallback,
  recyclingKey,
  thumbhash,
  width,
  height,
  alone,
  name,
  video,
  length,
  upload,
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
  video?: boolean;
  length?: string | null;
  upload?: FileUpload;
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
      video={video}
      length={length}
      upload={upload}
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
