"use client";

import { useCallback, useState } from "react";
import { isPlayableVideo, isViewableImage } from "@repo/chat-core/attachments";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatBytes, formatTimer } from "@repo/formatting";
import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { isPdfAttachment } from "@repo/hooks/preview-kind";
import {
  FilesFailed,
  MessageFile,
  MessageFiles,
  MessagePhoto,
  MessagePhotos,
} from "@repo/ui/web/message-files";
import { MessageFileViewer } from "./file-viewer";
import {
  FILE_ROW_ATTRIBUTE,
  PHOTO_TILE_ATTRIBUTE,
  MessagePhotoViewer,
  type PhotoSender,
} from "./photo-viewer";

/**
 * A message's photos, videos and files (R6Chat): photos and videos side by
 * side as squares, a lone one at its own shape, and a file as a row with its
 * name and size. A video is its first frame with a play mark and its length,
 * as WhatsApp and iMessage draw one. The links are signed per request and
 * fetched for every message on screen in one batch (`useMessageAttachments`).
 *
 * A photo opens large in the viewer (R15Messages), with Download and a "..."
 * holding Reply and Go to message (#8280); a video opens there too and plays.
 * A PDF opens large to read (`./file-viewer`), and any other file downloads.
 */
const isMedia = (file: MessageAttachment) =>
  isViewableImage(file.content_type) || isPlayableVideo(file.content_type);

export function MessageAttachments({
  message,
  own = false,
  confirmed,
  sender,
  onReply,
  onGoTo,
}: {
  message: ChatMessage;
  /** The viewer's own bubble: on the right. */
  own?: boolean;
  /** The outbox has no id for a message it hasn't sent yet. */
  confirmed: boolean;
  /** Who sent it, for the viewer's top bar. */
  sender: PhotoSender;
  /** The viewer's Reply, where the member can reply. */
  onReply?: () => void;
  /** The viewer's Go to message. */
  onGoTo?: () => void;
}) {
  const query = useMessageAttachments(
    message.channel_id,
    message.id,
    confirmed && message.attachment_count > 0,
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const close = useCallback(() => setOpenId(null), []);
  const [readingId, setReadingId] = useState<string | null>(null);
  if (!confirmed || query.isPending) {
    return (
      <MessageFiles sending={message._status === "pending"}>
        <MessagePhotos own={own}>
          {Array.from(
            { length: Math.min(message.attachment_count, 3) },
            (_, index) => (
              <MessagePhoto key={index} />
            ),
          )}
        </MessagePhotos>
      </MessageFiles>
    );
  }
  // A background refetch that fails keeps what it had (and the viewer open);
  // only a first read that fails says so.
  if (!query.data) {
    return <FilesFailed own={own} count={message.attachment_count} />;
  }
  const media = query.data.filter(isMedia);
  const files = query.data.filter((file) => !isMedia(file));
  const refetch = query.refetch;
  return (
    <MessageFiles>
      {media.length > 0 ? (
        <MessagePhotos own={own}>
          {media.map((photo) => (
            <Photo
              key={photo.id}
              photo={photo}
              alone={media.length === 1}
              onOpen={() => setOpenId(photo.id)}
            />
          ))}
          <MessagePhotoViewer
            photos={media}
            refresh={async (id) => {
              const read = await refetch();
              return (
                read.data?.find((file) => file.id === id)?.download_url ?? null
              );
            }}
            openId={openId}
            onShow={setOpenId}
            onClose={close}
            sender={sender}
            sentAt={message.created_at}
            onReply={onReply}
            onGoTo={onGoTo}
          />
        </MessagePhotos>
      ) : null}
      {files.map((file) => (
        <MessageFile
          key={file.id}
          marks={{ [FILE_ROW_ATTRIBUTE]: file.id }}
          own={own}
          {...(isPdfAttachment(file)
            ? { onOpen: () => setReadingId(file.id) }
            : { href: file.download_url })}
          name={file.filename}
          size={file.byte_size ? formatBytes(file.byte_size) : null}
        />
      ))}
      <MessageFileViewer
        file={files.find(({ id }) => id === readingId) ?? null}
        channelId={message.channel_id}
        onClose={() => setReadingId(null)}
      />
    </MessageFiles>
  );
}

function Photo({
  photo,
  alone,
  onOpen,
}: {
  photo: MessageAttachment;
  alone: boolean;
  onOpen: () => void;
}) {
  const video = isPlayableVideo(photo.content_type);
  // A video's tile is its first frame, never the video itself.
  const src = video
    ? photo.preview_url
    : photo.preview_url || photo.download_url;
  const { width, height } = photo;
  return (
    <MessagePhoto
      marks={{ [PHOTO_TILE_ATTRIBUTE]: photo.id }}
      name={photo.filename}
      whole={alone && width && height ? { width, height } : null}
      video={video}
      length={
        video && photo.duration_seconds != null
          ? formatTimer(photo.duration_seconds)
          : null
      }
      onOpen={onOpen}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that.
        <img
          src={src}
          alt=""
          loading="lazy"
          className="fr:block fr:size-full fr:object-cover"
        />
      ) : null}
    </MessagePhoto>
  );
}
