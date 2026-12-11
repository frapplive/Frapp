import { formatDayTime } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { useSavePhotos } from "@/lib/use-save-photos";
import { PhotoPages, PhotoPagesLead, type PhotoPage } from "../ui/photo-pages";
import { PhotoSaveAction, PhotoSaveLine } from "../ui/photo-save";

/**
 * A message's photos full screen on the phone (#7570), web's `PhotoViewer`
 * (R15Messages) at its smallest: who sent them and when, "2 of 3", and a
 * close, over the photo at its own shape, in the frame an album's photos
 * open in too (`ui/photo-pages.tsx`).
 *
 * It draws the links the row already read, so opening it mints none: the
 * original, with the preview the row drew under it while the original
 * loads. Save in the top bar puts the photo shown in the camera roll
 * (#6770), dated when its message was sent, as the row's long-press Save
 * dates it; a line under the bar says how it went.
 */
export function PhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
  sender,
  sentAt,
}: {
  photos: readonly MessageAttachment[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: string;
  sentAt: string;
}) {
  const saver = useSavePhotos();
  const pages: PhotoPage[] = photos.map((photo) => ({
    id: photo.id,
    label: photo.filename,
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
  const shown = openId ? photos.find((photo) => photo.id === openId) : null;
  return (
    <PhotoPages
      pages={pages}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      lead={
        <PhotoPagesLead title={sender} meta={formatDayTime(sentAt) ?? ""} />
      }
      actions={
        <PhotoSaveAction
          saver={saver}
          saveKey={shown?.id ?? null}
          photos={
            shown
              ? [
                  {
                    id: shown.id,
                    url: shown.download_url,
                    filename: shown.filename,
                    contentType: shown.content_type,
                    sentAt,
                  },
                ]
              : []
          }
        />
      }
      note={<PhotoSaveLine state={shown ? saver.stateFor(shown.id) : null} />}
    />
  );
}
