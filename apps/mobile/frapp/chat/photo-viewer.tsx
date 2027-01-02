import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import {
  playableVideoExtension,
  viewableImageExtension,
} from "@repo/chat-core/attachments";
import { formatDayTime, formatMessageTime } from "@repo/formatting";
import {
  useFreshMessageAttachments,
  type MessageAttachment,
} from "@repo/hooks";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { safeFileStem, shareRemoteFile } from "@/lib/share-remote-file";
import { playsVideo, VideoPlayback } from "@/lib/video-playback";
import {
  type PhonePhoto,
  type PhotoAction,
  PhotoViewer,
} from "@repo/ui/phone/photo-viewer";
import { useCopyImage } from "../ui/copy-image";
import { savePhotoAction, usePhotoSaver } from "../ui/photo-save";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Hands a chat photo or video to the system's share sheet: downloaded first,
 * named by its declared type's extension, never one a member typed
 * (`share-remote-file.ts`). False when it couldn't be.
 */
function sharePhoto(
  photo: MessageAttachment,
  shouldPresent: () => boolean,
): Promise<boolean> {
  const video = playableVideoExtension(photo.content_type);
  const extension = viewableImageExtension(photo.content_type) ?? video;
  if (!extension) return Promise.resolve(false);
  return shareRemoteFile(
    {
      key: photo.id,
      url: photo.download_url,
      name: `${safeFileStem(photo.filename) || (video ? "video" : "photo")}.${extension}`,
      mimeType: photo.content_type,
    },
    {
      folder: "chat-photos",
      dialogTitle: MESSAGE_WORDS.photoShare,
      shouldPresent,
    },
  );
}

/**
 * Share for the photo shown: a share that lands after the viewer moved on
 * (another photo, or closed) presents nothing, and one that fails says so.
 * It is busy while its download runs, as Save is, so a second press can't
 * start a second share.
 */
function usePhotoShare(shownId: string | null) {
  const shown = useRef<string | null>(shownId);
  const [sharing, setSharing] = useState<string | null>(null);
  useEffect(() => {
    shown.current = shownId;
  }, [shownId]);
  // The menu's Share row is a second way in, so the guard isn't the button's.
  const running = useRef<string | null>(null);
  const share = useCallback((photo: MessageAttachment) => {
    if (running.current === photo.id) return;
    running.current = photo.id;
    setSharing(photo.id);
    void sharePhoto(photo, () => shown.current === photo.id).then((shared) => {
      if (running.current === photo.id) running.current = null;
      setSharing((now) => (now === photo.id ? null : now));
      if (!shared) {
        errorToast({
          line: playsVideo(photo.content_type)
            ? MESSAGE_WORDS.videoShareFailed
            : MESSAGE_WORDS.photoShareFailed,
        });
      }
    });
  }, []);
  return { share, sharing };
}

/**
 * A message's photos and videos full screen on the phone (#7570, #8280), in the frame
 * an album's and a task's photos open in too: who
 * sent them, when and "2 of 3" over the photo, and in its bar Reply, as
 * WhatsApp's viewer offers it, Share and Save. The sender's name opens the
 * rest: Copy Image and Go to message.
 *
 * It draws the links the row already read, so opening it mints none: the
 * original, with the preview the row drew under it while the original
 * loads. Save puts the photo shown in the camera roll (#6770), dated when
 * its message was sent, as the row's long-press Save dates it; a toast says
 * how it went. Reply and Go to message close the viewer
 * first.
 *
 * A video plays there (#9544, `VideoPlayback`), and has Share and Save as a
 * photo has, but no Copy Image. When its link has expired the message's
 * files are read again, and Save and Share use the fresh link too.
 */
export function MessagePhotoViewer({
  channelId,
  photos,
  openId,
  onShow,
  onClose,
  sender,
  sentAt,
  onReply,
  onGoTo,
}: {
  channelId: string;
  /** The message's photos, and its videos this phone plays. */
  photos: readonly MessageAttachment[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: string;
  sentAt: string;
  /** Replies to the message, where the member can. */
  onReply?: () => void;
  /** Goes to the message in its conversation, where it can be found. */
  onGoTo?: () => void;
}) {
  const saver = usePhotoSaver();
  const { mutateAsync: readAgain } = useFreshMessageAttachments(
    channelId,
    photos[0]?.message_id ?? "",
  );
  // The links read again for a video whose own had expired.
  const [fresh, setFresh] = useState<readonly MessageAttachment[]>([]);
  const pages: PhonePhoto[] = photos.map((photo) => ({
    id: photo.id,
    label: photo.filename,
    video: playsVideo(photo.content_type),
    original: {
      uri: photo.download_url,
      cacheKey: chatPhotoCacheKey(photo.id, "original"),
    },
    preview: photo.preview_url
      ? {
          uri: photo.preview_url,
          cacheKey: chatPhotoCacheKey(photo.id, "preview"),
        }
      : null,
  }));
  const shown = openId
    ? [...fresh, ...photos].find((photo) => photo.id === openId)
    : null;
  const { share, sharing } = usePhotoShare(shown?.id ?? null);
  const video = shown ? playsVideo(shown.content_type) : false;
  const copy = useCopyImage(
    shown && !video
      ? {
          id: shown.id,
          url: shown.download_url,
          contentType: shown.content_type,
        }
      : null,
  );
  const actions: PhotoAction[] = [];
  if (onReply) {
    actions.push({
      symbol: "reply",
      label: MESSAGE_MENU_WORDS.reply,
      leaves: true,
      onPress: onReply,
    });
  }
  if (shown) {
    actions.push({
      symbol: "share",
      label: MESSAGE_WORDS.photoShare,
      busy: sharing === shown.id,
      onPress: () => share(shown),
    });
    if (copy) actions.push(copy);
    const save = savePhotoAction(saver, shown.id, [
      {
        id: shown.id,
        url: shown.download_url,
        filename: shown.filename,
        contentType: shown.content_type,
        sentAt,
      },
    ]);
    if (save) actions.push(video ? { ...save, track: "Save video" } : save);
  }
  if (onGoTo) {
    actions.push({
      symbol: "goTo",
      label: MESSAGE_WORDS.photoGoTo,
      leaves: true,
      onPress: onGoTo,
    });
  }

  return (
    <PhotoViewer
      photos={pages}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      title={sender}
      // Beside "10 of 12", the long date loses its day on a narrow phone.
      meta={
        pages.length > 1 ? formatMessageTime(sentAt) : formatDayTime(sentAt)
      }
      actions={actions}
      player={(page, { autoPlay, onFailed }) => {
        const file = photos.find(({ id }) => id === page.id);
        return (
          <VideoPlayback
            key={page.id}
            uri={page.original.uri}
            contentType={file?.content_type ?? null}
            label={page.label}
            autoPlay={autoPlay}
            refresh={async () => {
              const read = await readAgain();
              setFresh(read);
              return (
                read.find(({ id }) => id === page.id)?.download_url ?? null
              );
            }}
            onFailed={onFailed}
            style={styles.player}
          />
        );
      }}
    />
  );
}

const styles = StyleSheet.create({ player: { flex: 1 } });
