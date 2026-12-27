"use client";

import { useState } from "react";
import { PHOTOS_COPY } from "@repo/validation";
import { canCopyImages, copyImage } from "./copy-image";
import { IconButton } from "./icon-button";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Copy Image in a photo viewer's top bar, beside Download (`MediaViewer`
 * `actions`): the chat, album and task viewers all have it (#8634). The
 * desktop app has no right-click menu of its own over a photo, so this is
 * the way in there. Drawn only where the browser can copy a picture; greyed,
 * with the focus kept, while a photo is on its way to the clipboard and
 * until its link is read.
 */
export function CopyImageButton({ url }: { url: string | null }) {
  // The link being copied, so stepping to another photo frees the button.
  const [copying, setCopying] = useState<string | null>(null);
  if (!canCopyImages()) return null;
  const held = url === null || copying === url;
  return (
    <IconButton
      label={PHOTOS_COPY.copyImage}
      aria-disabled={held || undefined}
      onClick={() => {
        if (held) return;
        setCopying(url);
        void copyImage(url).finally(() =>
          setCopying((now) => (now === url ? null : now)),
        );
      }}
    >
      <Symbol name="copy" />
    </IconButton>
  );
}
