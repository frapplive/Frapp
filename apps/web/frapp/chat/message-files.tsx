"use client";

import { useCallback, useState } from "react";
import { isPlayableVideo, isViewableImage } from "@repo/chat-core/attachments";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatBytes, formatTimer } from "@repo/formatting";
import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { size } from "@repo/theme/tokens";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { PlayMark } from "../ui/play-mark";
import { S } from "../ui/symbol";
import {
  FILE_ROW_ATTRIBUTE,
  PHOTO_TILE_ATTRIBUTE,
  PhotoViewer,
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
 */
const isMedia = (file: MessageAttachment) =>
  isViewableImage(file.content_type) || isPlayableVideo(file.content_type);

export function MessageFiles({
  message,
  confirmed,
  sender,
  onReply,
  onGoTo,
}: {
  message: ChatMessage;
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
  if (!confirmed || query.isPending) {
    return (
      <div className="fr:mt-1.5 fr:flex fr:gap-1.5">
        {Array.from(
          { length: Math.min(message.attachment_count, 3) },
          (_, index) => (
            <span
              key={index}
              className="fr:size-photo fr:rounded-tile fr:bg-fill-active"
            />
          ),
        )}
      </div>
    );
  }
  // A background refetch that fails keeps what it had (and the viewer open);
  // only a first read that fails says so.
  if (!query.data) {
    return (
      <p className="fr:m-0 fr:mt-1 fr:text-meta fr:text-bad">
        {MESSAGE_WORDS.filesFailed(message.attachment_count)}
      </p>
    );
  }
  const media = query.data.filter(isMedia);
  const files = query.data.filter((file) => !isMedia(file));
  const refetch = query.refetch;
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-col fr:gap-1.5">
      {media.length > 0 ? (
        <div className="fr:flex fr:flex-wrap fr:gap-1.5">
          {media.map((photo) => (
            <Photo
              key={photo.id}
              photo={photo}
              alone={media.length === 1}
              onOpen={() => setOpenId(photo.id)}
            />
          ))}
          <PhotoViewer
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
        </div>
      ) : null}
      {files.map((file) => (
        <a
          key={file.id}
          {...{ [FILE_ROW_ATTRIBUTE]: file.id }}
          href={file.download_url}
          target="_blank"
          rel="noreferrer"
          download={file.filename}
          className={cn(
            "fr:flex fr:h-row-compact fr:max-w-pane-narrow fr:items-center fr:gap-3 fr:rounded-control fr:border fr:border-line fr:bg-fill-hover fr:px-3 fr:text-label fr:text-text fr:no-underline fr:hover:bg-fill-active",
            FOCUS_CLASS,
          )}
        >
          <S.attachment
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
          />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate">
            {file.filename}
          </span>
          {file.byte_size ? (
            <span className="fr:shrink-0 fr:text-small fr:text-text-faint">
              {formatBytes(file.byte_size)}
            </span>
          ) : null}
        </a>
      ))}
    </div>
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
  const length =
    video && photo.duration_seconds != null
      ? formatTimer(photo.duration_seconds)
      : null;
  // A lone photo keeps its shape inside the lone photo's box; one of several
  // is a square, as the board draws them.
  const box =
    alone && photo.width && photo.height
      ? fit(photo.width, photo.height, size.photoAlone)
      : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      {...{ [PHOTO_TILE_ATTRIBUTE]: photo.id }}
      aria-label={
        video
          ? MESSAGE_WORDS.playVideo(photo.filename, length)
          : MESSAGE_WORDS.openPhoto(photo.filename)
      }
      className={cn(
        "fr:relative fr:block fr:cursor-pointer fr:overflow-hidden fr:p-0 fr:rounded-tile fr:border fr:border-line fr:bg-fill-active",
        box ? null : "fr:size-photo",
        FOCUS_CLASS,
      )}
      style={box ?? undefined}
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
      {video ? <PlayMark /> : null}
      {length ? (
        <span
          aria-hidden="true"
          className="fr:absolute fr:right-1.5 fr:bottom-1.5 fr:rounded-chip fr:bg-float fr:px-1.5 fr:text-small fr:text-text fr:tabular-nums"
        >
          {length}
        </span>
      ) : null}
    </button>
  );
}

/** The box a photo of this shape takes inside a square of `edge`. */
function fit(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}
