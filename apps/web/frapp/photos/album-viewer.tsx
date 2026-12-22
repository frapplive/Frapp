"use client";

import type { AlbumPhoto } from "@repo/hooks";
import { MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { CopyImageButton } from "../ui/copy-image-button";
import { IconLink } from "../ui/icon-button";
import { MediaViewer } from "../ui/media-viewer";
import { S } from "../ui/symbol";

/** Marks an album's photo tile with its id, so closing can find it. */
export const ALBUM_TILE_ATTRIBUTE = "data-album-photo";

/**
 * An album's photos opened large (`spec/behavior/photos.md` § Screens: a
 * photo opens full screen and steps to the next), in the shared
 * `MediaViewer` chat's photos open in: the album's name, Copy Image (#8634)
 * and Download in the top bar, and no strip, which an album of a hundred photos would overrun.
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`; its word is `PHOTOS_COPY.download`, as
 * on every photo viewer on web (#6770).
 */
export function AlbumViewer({
  photos,
  index,
  albumTitle,
  onIndex,
  onClose,
}: {
  photos: readonly AlbumPhoto[];
  /** The open photo's place, or `null` while the viewer is closed. */
  index: number | null;
  albumTitle: string;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const total = photos.length;
  const photo = index === null ? undefined : photos[index];
  return (
    <MediaViewer
      items={photos.map((each, place) => ({
        id: each.id,
        src: each.url,
        alt: MESSAGE_WORDS.showPhoto(place + 1, total),
      }))}
      index={photo ? index : null}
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
