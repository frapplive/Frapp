import { albumLockWord, photoCountLabel } from "@repo/validation";
import type { ReactNode } from "react";

export type AlbumTileProps = {
  title: string;
  /** How many photos it has. */
  photos: number;
  /** The locked channel whose people alone see it. */
  limitedTo?: string | null;
  /** The newest, larger than the rest. */
  lead?: boolean;
  /** Its cover, filling the tile. `null` for an album with no photos. */
  cover: ReactNode;
};

/** Its recorded name: what it says is the album's own title. */
export const ALBUM_TILE_TRACK = "Album";

/** The tile in words, in the order it is read. */
export const albumSpoken = ({
  title,
  photos,
  limitedTo,
}: Pick<AlbumTileProps, "title" | "photos" | "limitedTo">) =>
  [title, photoCountLabel(photos), limitedTo && albumLockWord(limitedTo)]
    .filter(Boolean)
    .join(", ");

export const albumTilePicks = ({ lead }: Pick<AlbumTileProps, "lead">) =>
  ({ size: lead ? "lead" : undefined }) as const;
