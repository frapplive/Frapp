"use client";

import { PHOTOS_COPY } from "@repo/validation";
import { AlbumTileBar } from "@repo/ui/web/album-tile";
import { Skeleton } from "@repo/ui/web/skeleton";
import { ALBUM_GRID_CLASS, LEAD_CLASS } from "./album-tile";

/** Photos while it loads: the covers' own grid. */
export function AlbumsBars() {
  return (
    <Skeleton label={PHOTOS_COPY.loadingAlbums}>
      <div className="fr:@container">
        <ul role="list" className={ALBUM_GRID_CLASS}>
          {Array.from({ length: 7 }, (_, index) => (
            <li key={index} className={index === 0 ? LEAD_CLASS : undefined}>
              <AlbumTileBar lead={index === 0} />
            </li>
          ))}
        </ul>
      </div>
    </Skeleton>
  );
}
