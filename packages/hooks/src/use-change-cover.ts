import { useRef, useState } from "react";
import { COVER_MIDDLE, wholeFocus } from "./album-look";
import {
  useUpdatePhotoAlbum,
  type AlbumPhoto,
  type CoverFocus,
  type PhotoAlbum,
} from "./use-photo-albums";

/** The next cover, while it is dragged into place. */
export type CoverInHand = { photo: AlbumPhoto; focus: CoverFocus };

type CoverStep =
  { step: "pick" } | ({ step: "place"; picked: boolean } & CoverInHand);

/**
 * Change cover (`spec/behavior/photos.md` § Screens), the same on web and the
 * phone: a pick, as Google Photos' "Set album cover" is, then the photo is
 * dragged to the part of it to hold in view. A photo's own Make cover starts
 * at the second step, so going back from it leaves; from a picked one it is
 * the pick again.
 *
 * The cover is placed at the page's top, so the page goes there, and back to
 * where the photo was pressed on the way out. A save that fails stays, to try
 * again.
 */
export function useChangeCover({
  album,
  scroll,
  onFailed,
}: {
  album: Pick<PhotoAlbum, "id" | "cover_photo_id" | "cover_focus"> | undefined;
  /** Where the page is scrolled to, and moving it. */
  scroll: { at: () => number; to: (y: number) => void };
  onFailed: (error: unknown) => void;
}) {
  const update = useUpdatePhotoAlbum();
  const [cover, setCover] = useState<CoverStep | null>(null);
  const pickedFrom = useRef(0);
  const placing = cover?.step === "place" ? cover : null;

  return {
    step: cover?.step ?? null,
    placing,
    saving: update.isPending,
    pick: () => setCover({ step: "pick" }),
    place: (photo: AlbumPhoto) => {
      pickedFrom.current = scroll.at();
      scroll.to(0);
      setCover({
        step: "place",
        photo,
        picked: cover !== null,
        // The cover there is starts where it is held.
        focus:
          (photo.id === album?.cover_photo_id ? album.cover_focus : null) ??
          COVER_MIDDLE,
      });
    },
    move: (focus: CoverFocus) =>
      setCover((now) => (now?.step === "place" ? { ...now, focus } : now)),
    back: () => {
      setCover(placing?.picked ? { step: "pick" } : null);
      if (placing) scroll.to(pickedFrom.current);
    },
    save: async () => {
      if (!album || !placing) return;
      try {
        await update.mutateAsync({
          id: album.id,
          cover_photo_id: placing.photo.id,
          cover_focus: wholeFocus(placing.focus),
        });
        setCover(null);
      } catch (error) {
        onFailed(error);
      }
    },
  };
}
