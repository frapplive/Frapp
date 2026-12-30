"use client";

import type { ComponentProps } from "react";
import { hasCover, type StillAlbum } from "@repo/hooks/kept-lists";
import { AlbumTile as Tile } from "@repo/ui/web/album-tile";
import type { MenuEntry } from "@repo/ui/web/menu";
import { AlbumImage } from "./album-image";
import { TileMenu } from "./tile-menu";

/**
 * Albums, four to a line with the newest across two, and two to a line with
 * the newest across both in a narrow pane.
 */
export const ALBUM_GRID_CLASS =
  "fr:m-0 fr:grid fr:list-none fr:grid-cols-4 fr:gap-4 fr:p-0 fr:@max-photos-wide:grid-cols-2";

/** The newest album's room in the grid. */
export const LEAD_CLASS = "fr:col-span-2";

/**
 * One album on Photos. A press opens it, and a right click or its "..." its
 * menu.
 */
export function AlbumTile({
  album,
  lead = false,
  busy,
  entries,
  ...press
}: {
  album: StillAlbum;
  lead?: boolean;
  busy: boolean;
  entries: readonly MenuEntry[];
} & Pick<ComponentProps<typeof Tile>, "warm" | "onClick">) {
  const { title, cover } = album;
  return (
    <TileMenu
      name={title}
      busy={busy}
      entries={entries}
      className={lead ? LEAD_CLASS : undefined}
    >
      <Tile
        {...press}
        title={title}
        photos={album.photo_count}
        limitedTo={album.limited_to?.name}
        lead={lead}
        cover={
          cover ? (
            <AlbumImage photo={cover} focus={album.cover_focus} />
          ) : hasCover(album) ? (
            // On its way: the tile's own fill, under the same words.
            <></>
          ) : null
        }
      />
    </TileMenu>
  );
}
