"use client";

import { useEffect } from "react";
import { formatDayTime, formatTimestampFull } from "@repo/formatting";
import { isPlayableVideo } from "@repo/chat-core/attachments";
import type { MessageAttachment } from "@repo/hooks";
import {
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { CopyImageButton } from "../ui/copy-image-button";
import { Face } from "../ui/face";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconLink } from "../ui/icon-button";
import { MediaViewer, type MediaAction } from "../ui/media-viewer";
import { Symbol } from "@repo/ui/web/symbol";
import type { RowKit } from "./row-kit";

/** Marks a message's photo tile with its id, so closing can find it. */
export const PHOTO_TILE_ATTRIBUTE = "data-photo-tile";

/** Marks a file's row with its id, beside the photo and video tiles. */
export const FILE_ROW_ATTRIBUTE = "data-file-row";

/** The file whose tile or row holds what was pressed, or `null` outside one. */
export function fileAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const file = target.closest(
    `[${PHOTO_TILE_ATTRIBUTE}], [${FILE_ROW_ATTRIBUTE}]`,
  );
  return (
    file?.getAttribute(PHOTO_TILE_ATTRIBUTE) ??
    file?.getAttribute(FILE_ROW_ATTRIBUTE) ??
    null
  );
}

/** Who sent the photos, as the message row draws them. */
export type PhotoSender = ReturnType<RowKit["authorOf"]>;

/**
 * A message's photos and videos opened large (R15Messages, "A photo opened
 * large"), in the shared `MediaViewer`: who sent it and when, Copy Image (a
 * photo's, not a video's, #8634), Download, a "..." with Reply and Go to message (#8280), and the others as thumbnails
 * underneath. A video plays there (#8280).
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`, so following it saves the photo. Its
 * word is `PHOTOS_COPY.download`, for every photo viewer on web (#6770).
 *
 * `photos` comes from the message's attachments query, so a refetch that
 * mints new signed URLs reaches the viewer as it is; a photo that drops out
 * of the list closes it.
 */
export function PhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
  sender,
  sentAt,
  onReply,
  onGoTo,
  refresh,
}: {
  photos: readonly MessageAttachment[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: PhotoSender;
  /** When the message was sent. */
  sentAt: string;
  /** Replies to the message, where the member can. */
  onReply?: () => void;
  /** Goes to the message in its conversation. */
  onGoTo?: () => void;
  /** Re-reads the message's links: a video's fresh one when it fails. */
  refresh?: (id: string) => Promise<string | null>;
}) {
  const index = openId ? photos.findIndex((photo) => photo.id === openId) : -1;
  const photo = index === -1 ? undefined : photos[index];

  const lost = openId !== null && index === -1;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);

  const more: MediaAction[] = [];
  if (onReply) {
    more.push({
      label: MESSAGE_MENU_WORDS.reply,
      icon: <Symbol name="reply" />,
      run: onReply,
    });
  }
  if (onGoTo) {
    more.push({
      label: MESSAGE_WORDS.photoGoTo,
      icon: <Symbol name="goTo" />,
      run: onGoTo,
    });
  }

  return (
    <MediaViewer
      items={photos.map((each) => ({
        id: each.id,
        src: each.download_url,
        alt: each.filename,
        thumb: each.preview_url || undefined,
        video: isPlayableVideo(each.content_type),
      }))}
      refresh={refresh}
      index={index === -1 ? null : index}
      onIndex={(place) => onShow(photos[place]!.id)}
      onClose={onClose}
      label={photo?.filename ?? ""}
      tileAttribute={PHOTO_TILE_ATTRIBUTE}
      strip
      more={more}
      lead={
        <>
          <Face
            name={sender.name}
            src={sender.src}
            tint={sender.tint}
            size="large"
          />
          <div className="fr:min-w-0 fr:flex-1">
            <div className="fr:truncate fr:text-body fr:font-semibold">
              {sender.name}
            </div>
            <HoverWord word={formatTimestampFull(sentAt) ?? undefined} verbatim>
              <time
                dateTime={sentAt}
                className="fr:block fr:truncate fr:text-meta fr:text-text-muted"
              >
                {formatDayTime(sentAt)}
              </time>
            </HoverWord>
          </div>
        </>
      }
      actions={
        photo ? (
          <>
            {isPlayableVideo(photo.content_type) ? null : (
              <CopyImageButton url={photo.download_url} />
            )}
            <IconLink
              label={PHOTOS_COPY.download}
              href={photo.download_url}
              download={photo.filename}
            >
              <Symbol name="download" />
            </IconLink>
          </>
        ) : null
      }
    />
  );
}
