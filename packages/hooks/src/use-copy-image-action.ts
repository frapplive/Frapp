import { useState } from "react";
import { PHOTOS_COPY } from "@repo/validation";

/**
 * Copy Image in a photo viewer (#8634), on web and the phone, whose own
 * `copy-image.ts` puts the picture on the clipboard. `key` names the photo
 * shown, `null` while its link is still being read. It is busy while that
 * photo is on its way, so stepping to another frees it.
 */
export function useCopyImageAction(
  key: string | null,
  copy: () => Promise<void>,
) {
  const [copying, setCopying] = useState<string | null>(null);
  return {
    symbol: "copy" as const,
    label: PHOTOS_COPY.copyImage,
    busy: key === null || copying === key,
    onPress: () => {
      if (key === null) return;
      setCopying(key);
      void copy().finally(() =>
        setCopying((now) => (now === key ? null : now)),
      );
    },
  };
}
