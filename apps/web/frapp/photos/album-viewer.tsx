"use client";

import { useMemo } from "react";
import { useAlbumReadTo, type AlbumRead } from "@repo/hooks";
import { MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { CopyImageButton } from "../ui/copy-image-button";
import { IconLink } from "../ui/icon-button";
import { MediaViewer, type MediaItem } from "../ui/media-viewer";
import { S } from "../ui/symbol";

/** Marks an album's photo tile with its id, so closing can find it. */
export const ALBUM_TILE_ATTRIBUTE = "data-album-photo";

/** How many photos past the one shown are read, so the next is there. */
const READ_AHEAD = 10;

/**
 * An album's photos opened large (`spec/behavior/photos.md` § Screens: a
 * photo opens full screen and steps to the next), in the shared
 * `MediaViewer` chat's photos open in: the album's name, Copy Image (#8634)
 * and Download in the top bar, and no strip, which an album of a hundred
 * photos would overrun. It steps through all of the album, read or not: the
 * next page is read as its photos come near, and one stepped to before it is
 * read is drawn once it is.
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`; its word is `PHOTOS_COPY.download`, as
 * on every photo viewer on web (#6770).
 */
export function AlbumViewer({
  read,
  count,
  index,
  albumTitle,
  onIndex,
  onClose,
  onReadFailed,
}: {
  read: AlbumRead;
  /** Every photo of the album, read or not (`albumLength`). */
  count: number;
  /** The open photo's place, or `null` while the viewer is closed. */
  index: number | null;
  albumTitle: string;
  onIndex: (index: number) => void;
  onClose: () => void;
  onReadFailed: (error: unknown) => void;
}) {
  const photos = read.data?.photos;
  const photo = index === null ? undefined : photos?.[index];
  useAlbumReadTo(
    read,
    index === null ? 0 : Math.min(count, index + 1 + READ_AHEAD),
    onReadFailed,
  );
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, place): MediaItem => {
        const each = photos?.[place];
        return {
          id: each?.id ?? `coming-${place}`,
          src: each?.url ?? null,
          alt: MESSAGE_WORDS.showPhoto(place + 1, count),
        };
      }),
    [photos, count],
  );
  return (
    <MediaViewer
      items={items}
      index={index}
      onIndex={onIndex}
      onClose={onClose}
      label={albumTitle}
      tileAttribute={ALBUM_TILE_ATTRIBUTE}
      lead={
        <div className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold">
          {albumTitle}
        </div>
      }
      actions={
        photo ? (
          <>
            <CopyImageButton url={photo.url} />
            <IconLink label={PHOTOS_COPY.download} href={photo.url}>
              <S.download aria-hidden="true" />
            </IconLink>
          </>
        ) : null
      }
    />
  );
}
