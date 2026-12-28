"use client";

import type { ComponentPropsWithoutRef } from "react";
import type { PhotoAlbumSummary } from "@repo/hooks";
import { albumLockWord, photoCountLabel } from "@repo/validation";
import { coverShade } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { AlbumImage, PHOTO_CORNER_CLASS } from "./photo-square";
import { TileMenu } from "./tile-menu";
import { PhotoFade } from "@repo/ui/web/photo-fade";

/**
 * Albums, four to a line with the newest across two, and two to a line with
 * the newest across both in a narrow pane.
 */
export const ALBUM_GRID_CLASS =
  "fr:m-0 fr:grid fr:list-none fr:grid-cols-4 fr:gap-4 fr:p-0 fr:@max-photos-wide:grid-cols-2";

/** The newest album's room in the grid. */
export const LEAD_CLASS = "fr:col-span-2";

/**
 * A cover's shape: the newest across two, the rest upright. In one line the
 * taller of them sets the height, and the others fill it.
 */
export const COVER_CLASS = "fr:size-full fr:aspect-4/5";
export const LEAD_COVER_CLASS = "fr:size-full fr:aspect-5/3";

/**
 * One album on Photos: its cover, as tall as its line, with its name, its
 * lock when only a locked channel's people see it, and how many photos it has
 * on the cover's foot. The newest is `lead`, across two. A press opens it,
 * and a right click or its "..." its menu. An album with no photos draws the
 * photo symbol.
 */
export function AlbumTile({
  album,
  lead = false,
  busy,
  entries,
  ...button
}: {
  album: PhotoAlbumSummary;
  lead?: boolean;
  busy: boolean;
  entries: readonly MenuEntry[];
} & ComponentPropsWithoutRef<"button">) {
  const { cover, limited_to: limited } = album;
  return (
    <TileMenu
      name={album.title}
      busy={busy}
      entries={entries}
      className={lead ? LEAD_CLASS : undefined}
    >
      <button
        type="button"
        {...button}
        className={cn(
          "fr:relative fr:flex fr:cursor-pointer fr:flex-col fr:justify-end fr:overflow-hidden fr:border-0 fr:bg-fill-active fr:px-4 fr:pt-0 fr:pb-3.5 fr:text-left",
          lead ? LEAD_COVER_CLASS : COVER_CLASS,
          PHOTO_CORNER_CLASS,
          FOCUS_CLASS,
        )}
      >
        {cover ? (
          <>
            <AlbumImage photo={cover} focus={album.cover_focus} />
            <PhotoFade stops={coverShade.tile} />
          </>
        ) : (
          <span className="fr:absolute fr:inset-0 fr:grid fr:place-items-center fr:text-text-faint">
            <Symbol name="photo" size="large" />
          </span>
        )}
        <span className="fr:relative fr:flex fr:max-w-full fr:items-center fr:gap-1.5">
          <span
            className={cn(
              "fr:min-w-0 fr:truncate fr:text-text",
              lead ? "fr:text-heading" : "fr:text-title",
            )}
          >
            <EmojiText text={album.title} />
          </span>
          {limited ? (
            <Symbol
              name="lock"
              size="small"
              label={albumLockWord(limited.name)}
              className="fr:text-text-on-photo"
            />
          ) : null}
        </span>
        <span className="fr:relative fr:max-w-full fr:truncate fr:text-meta fr:text-text-on-photo fr:tabular-nums">
          {photoCountLabel(album.photo_count)}
        </span>
      </button>
    </TileMenu>
  );
}
