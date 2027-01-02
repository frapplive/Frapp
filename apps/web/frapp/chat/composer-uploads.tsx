"use client";

import { formatTimer } from "@repo/formatting";
import { UploadTiles } from "@repo/ui/web/waiting-picture";
import { cn } from "../ui/cn";
import type { StagedFile } from "@/lib/chat/staged-files";

/** What comes first in the row under a waiting picture. */
export type UnderPictures = "plus" | "words";

/**
 * The room round the pictures waiting in the box: the corner's remove stands
 * half outside its picture, and the first one starts level with the words.
 * Photos, files and a GIF (`ComposerGif`) share it.
 */
export const pictureRowClass = (under: UnderPictures): string =>
  cn(
    "fr:pt-1.5 fr:pr-1.5",
    // From the box's inset to where the words start.
    under === "plus" && "fr:pl-3.5",
  );

/**
 * The photos and files waiting for the next send (`UploadTiles`), at the top
 * of the box: a chat's, or a photo on Ask's field (#8327), which goes up the
 * same way. Without `onRetry` one that failed stays grey until its X takes it
 * off.
 */
export function ComposerUploads({
  files,
  under,
  onRemove,
  onRetry,
  offline,
}: {
  files: readonly Pick<
    StagedFile,
    "key" | "filename" | "previewUrl" | "progress" | "seconds" | "status"
  >[];
  under: UnderPictures;
  onRemove: (key: string) => void;
  /** Tries one that didn't upload again (#8544). */
  onRetry?: (key: string) => void;
  /** They go up once the browser is back online. */
  offline?: boolean;
}) {
  return (
    <div data-part="uploads" className={pictureRowClass(under)}>
      <UploadTiles
        uploads={files.map(({ filename, previewUrl, seconds, ...file }) => ({
          ...file,
          name: filename,
          picture: previewUrl ?? null,
          length: seconds != null ? formatTimer(seconds) : null,
        }))}
        onRemove={onRemove}
        onRetry={onRetry}
        offline={offline}
      />
    </div>
  );
}
