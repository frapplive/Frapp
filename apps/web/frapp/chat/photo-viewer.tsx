"use client";

import { formatDayTime, formatTimestampFull } from "@repo/formatting";
import { isPlayableVideo } from "@repo/chat-core/attachments";
import type { MessageAttachment } from "@repo/hooks";
import {
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { useCopyImage } from "../ui/copy-image";
import { Face } from "@repo/ui/web/face";
import { HoverWord } from "@repo/ui/web/hover-word";
import {
  type PhotoAction,
  type PhotoLink,
  PhotoViewer,
} from "@repo/ui/web/photo-viewer";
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
 * large"), in the shared `PhotoViewer`: who sent it and when, Copy Image (a
 * photo's, not a video's, #8634), Download, a "..." with Reply and Go to
 * message (#8280), and the others as thumbnails underneath. A video plays
 * there.
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`, so following it saves the photo. Its
 * word is `PHOTOS_COPY.download`, for every photo viewer on web (#6770).
 *
 * `photos` comes from the message's attachments query, so a refetch that
 * mints new signed URLs reaches the viewer as it is; a photo that drops out
 * of the list closes it.
 */
export function MessagePhotoViewer({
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
  const photo = openId ? photos.find(({ id }) => id === openId) : undefined;
  const copy = useCopyImage(photo?.download_url ?? null);

  const actions: (PhotoAction | PhotoLink)[] = [];
  if (photo) {
    if (copy && !isPlayableVideo(photo.content_type)) actions.push(copy);
    actions.push({
      symbol: "download",
      label: PHOTOS_COPY.download,
      link: { href: photo.download_url, name: photo.filename },
    });
  }
  if (onReply) {
    actions.push({
      symbol: "reply",
      label: MESSAGE_MENU_WORDS.reply,
      leaves: true,
      onPress: onReply,
    });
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
      photos={photos.map((each) => ({
        id: each.id,
        label: each.filename,
        original: each.download_url,
        preview: each.preview_url,
        video: isPlayableVideo(each.content_type),
      }))}
      refresh={refresh}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      tileAttribute={PHOTO_TILE_ATTRIBUTE}
      strip
      actions={actions}
      lead={
        <Face
          name={sender.name}
          src={sender.src}
          tint={sender.tint}
          size="large"
        />
      }
      title={sender.name}
      meta={
        <HoverWord word={formatTimestampFull(sentAt) ?? undefined} verbatim>
          <time dateTime={sentAt}>{formatDayTime(sentAt)}</time>
        </HoverWord>
      }
    />
  );
}
