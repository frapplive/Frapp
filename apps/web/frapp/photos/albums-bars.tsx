"use client";

import { PHOTOS_COPY } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "../ui/states";
import { ALBUM_GRID_CLASS, PHOTO_CORNER_CLASS } from "./photo-square";

/** Photos while it loads: the covers' own grid. */
export function AlbumsBars() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <ul role="list" className={ALBUM_GRID_CLASS}>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="fr:flex fr:flex-col fr:gap-2">
            <span
              className={cn(
                "fr:block fr:aspect-square fr:w-full fr:bg-fill-active",
                PHOTO_CORNER_CLASS,
              )}
            />
            <SkeletonLine width="long" />
            <SkeletonLine size="meta" width="short" />
          </li>
        ))}
      </ul>
    </Skeleton>
  );
}
