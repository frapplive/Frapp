"use client";

import { useEffect, useMemo, useState } from "react";
import { useAlbumReadTo, type AlbumPhoto, type AlbumRead } from "@repo/hooks";
import {
  MESSAGE_WORDS,
  PHOTOS_COPY,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { useAddress } from "../shell/use-address";
import { cn } from "../ui/cn";
import { useCopyImage } from "../ui/copy-image";
import { usePaneFrame } from "../ui/pane-frame";
import { PhotoViewer, type WebViewerPhoto } from "@repo/ui/web/photo-viewer";
import { ErrorCard } from "@repo/ui/web/error-card";
import { PHOTO_CORNER_CLASS } from "./album-image";

/** Marks an album's photo tile with its id, so closing can find it. */
export const ALBUM_TILE_ATTRIBUTE = "data-album-photo";

/** How many photos past the one shown are read, so the next is there. */
const READ_AHEAD = 10;

/** The open photo's id, in the album's address. */
const PHOTO_PARAM = WEB_ADDRESS_PARAMS.photos.photo;

/**
 * Which photo is open, by its place in the album. The address holds it, so
 * Back closes the photo and not the album. It is followed by its id, because
 * the album can be read again under it: a channel's reads newest first, so a
 * photo posted since moves every other one down, and one that is no longer
 * there closes. One stepped to before it was read has only its place until
 * it is.
 */
export function useOpenPhoto(photos: readonly AlbumPhoto[] | undefined): {
  index: number | null;
  show: (index: number) => void;
  close: () => void;
} {
  const { push, replace, close } = useAddress();
  const shown = useSearchParams().get(PHOTO_PARAM);
  const [coming, setComing] = useState<number | null>(null);
  const came = coming === null ? undefined : photos?.[coming]?.id;
  if (coming !== null && (shown === null || shown === came)) setComing(null);

  const at =
    shown === null
      ? -1
      : (coming ?? photos?.findIndex(({ id }) => id === shown) ?? -1);
  const gone = shown !== null && photos !== undefined && at === -1;
  useEffect(() => {
    if (gone) replace({ [PHOTO_PARAM]: null });
    else if (came) replace({ [PHOTO_PARAM]: came });
  }, [gone, came, replace]);

  // Something opened meanwhile (a notification) is never under the photo.
  const frame = usePaneFrame();
  const covered =
    !!frame && (frame.taken || frame.aside || frame.spot === "hidden");
  return {
    index: at === -1 || covered ? null : at,
    show: (index) => {
      const id = photos?.[index]?.id;
      setComing(id ? null : index);
      if (!id) return;
      if (shown === null) push({ [PHOTO_PARAM]: id });
      else replace({ [PHOTO_PARAM]: id });
    },
    close: () => close([PHOTO_PARAM]),
  };
}

/**
 * An album's photos opened large (`spec/behavior/photos.md` § Screens: a
 * photo opens full screen and steps to the next), in the shared
 * `PhotoViewer` chat's photos open in: the album's name, Copy Image (#8634)
 * and Download in the top bar, and no strip, which an album of a hundred
 * photos would overrun. It steps through all of the album, read or not: the
 * next page is read as its photos come near, and one stepped to before it is
 * read is a grey square until it is, or says it couldn't be read.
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
    // The photo's own place says it when it is the one that couldn't be read.
    (error) => {
      if (photo) onReadFailed(error);
    },
  );
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, place): WebViewerPhoto => {
        const each = photos?.[place];
        return {
          id: each?.id ?? `coming-${place}`,
          label: MESSAGE_WORDS.showPhoto(place + 1, count),
          original: each?.url ?? null,
        };
      }),
    [photos, count],
  );
  const copy = useCopyImage(photo?.url ?? null);
  return (
    <PhotoViewer
      photos={items}
      openId={index === null ? null : (items[index]?.id ?? null)}
      onShow={(id) => onIndex(items.findIndex((item) => item.id === id))}
      onClose={onClose}
      title={albumTitle}
      label={albumTitle}
      addressed
      tileAttribute={ALBUM_TILE_ATTRIBUTE}
      coming={
        read.isFetchNextPageError ? (
          <ErrorCard
            title={PHOTOS_COPY.morePhotosFailed}
            error={read.error}
            retrying={read.isFetchingNextPage}
            onRetry={() => void read.fetchNextPage()}
          />
        ) : (
          <div
            role="status"
            aria-busy="true"
            aria-label={PHOTOS_COPY.loadingPhoto}
            className={cn(
              "fr:aspect-square fr:h-1/2 fr:max-w-full fr:bg-fill-active",
              PHOTO_CORNER_CLASS,
            )}
          />
        )
      }
      actions={
        photo
          ? [
              ...(copy ? [copy] : []),
              {
                symbol: "download",
                label: PHOTOS_COPY.download,
                link: { href: photo.url },
              },
            ]
          : []
      }
    />
  );
}
