"use client";

import { PHOTOS_COPY } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton } from "@repo/ui/web/skeleton";
import {
  ALBUM_GRID_CLASS,
  COVER_CLASS,
  LEAD_CLASS,
  LEAD_COVER_CLASS,
} from "./album-tile";
import { PHOTO_CORNER_CLASS } from "./photo-square";

/** Photos while it loads: the covers' own grid. */
export function AlbumsBars() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <div className="fr:@container">
        <ul role="list" className={ALBUM_GRID_CLASS}>
          {Array.from({ length: 7 }, (_, index) => (
            <li key={index} className={index === 0 ? LEAD_CLASS : undefined}>
              <span
                className={cn(
                  "fr:block fr:bg-fill-active",
                  index === 0 ? LEAD_COVER_CLASS : COVER_CLASS,
                  PHOTO_CORNER_CLASS,
                )}
              />
            </li>
          ))}
        </ul>
      </div>
    </Skeleton>
  );
}
