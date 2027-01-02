"use client";

import type { AskPhotoAttached } from "@repo/hooks";
import { ASK_ATTACH_COPY } from "@repo/validation";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { useCopyImage } from "../ui/copy-image";
import { useSaveFile } from "../ui/save-file";

/** Marks a question's photo with its link, so closing can find it. */
export const ASK_PHOTO_ATTRIBUTE = "data-ask-photo";

/** A question's photos opened large, over the page. */
export function AskPhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
}: {
  photos: readonly AskPhotoAttached[];
  /** The link of the photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (url: string) => void;
  onClose: () => void;
}) {
  const copy = useCopyImage(openId);
  const save = useSaveFile({
    link: openId,
    name: "photo",
  });
  return (
    <PhotoViewer
      photos={photos.map(({ url }) => ({
        id: url,
        label: ASK_ATTACH_COPY.photoName,
        original: url,
      }))}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      title={ASK_ATTACH_COPY.photoName}
      tileAttribute={ASK_PHOTO_ATTRIBUTE}
      actions={[...(copy ? [copy] : []), save]}
    />
  );
}
