import type { AlbumTileProps } from "./album-tile.model";

/** Whether it has a cover, which each app draws its own way. */
export const albumTileStates: Record<
  string,
  Omit<AlbumTileProps, "cover"> & { covered: boolean }
> = {
  "the newest": {
    title: "Spring formal",
    photos: 48,
    lead: true,
    covered: true,
  },
  "only its channel sees it": {
    title: "Retreat",
    photos: 12,
    limitedTo: "officers",
    covered: true,
  },
  "nothing in it yet": { title: "Move in day", photos: 0, covered: false },
};
