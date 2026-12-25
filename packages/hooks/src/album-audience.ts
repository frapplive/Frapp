import { ALBUM_AUDIENCE_LINES } from "@repo/validation";
import type { AlbumSourceChannel, PhotoAlbum } from "./use-photo-albums";

/**
 * Who will see the photos an add brings from locked channels, in one line
 * beside Add photos' sources, the same on web and the phone
 * (`spec/behavior/photos.md` § Locked channels).
 *
 * What is picked decides it, and before anything is picked, the channel on
 * screen. An empty album of the member's own takes the access of the first
 * locked channel picked from, as `POST /v1/albums/{id}/photos` decides;
 * `limitToChannelId` is sent with the add, null too, so what the line said, or
 * didn't, is what happens. In any other album only the photos from a locked channel stay with
 * its people. `null` when there is nothing to say: no locked channel, or an
 * album only that channel sees already.
 */
export function albumAudience({
  album,
  picks,
  uploads,
  showing,
}: {
  album: Pick<PhotoAlbum, "can_limit" | "limited_to"> | undefined;
  /** The channel of each photo picked, in the order they were picked. */
  picks: readonly AlbumSourceChannel[];
  /** How many photos of the member's own are picked beside them. */
  uploads: number;
  /** The channel whose photos are on screen. */
  showing: AlbumSourceChannel | null;
}): { line: string; limitToChannelId: string | null } | null {
  if (!album) return null;
  const nothingPicked = picks.length + uploads === 0;
  const from = nothingPicked ? (showing ? [showing] : []) : picks;
  const locked = from.filter((channel) => channel.locked);
  const [first] = locked;
  if (!first) return null;
  if (album.can_limit) {
    return {
      line: ALBUM_AUDIENCE_LINES.album(first.name),
      limitToChannelId: nothingPicked ? null : first.id,
    };
  }
  const others = new Set(locked.map((channel) => channel.id));
  if (album.limited_to) others.delete(album.limited_to.id);
  if (others.size === 0) return null;
  const only = locked.find((channel) => others.has(channel.id))!;
  const all = locked.length === from.length && uploads === 0;
  return {
    line:
      others.size > 1
        ? ALBUM_AUDIENCE_LINES.each
        : all && locked.every((channel) => channel.id === only.id)
          ? ALBUM_AUDIENCE_LINES.these(only.name)
          : ALBUM_AUDIENCE_LINES.its(only.name),
    limitToChannelId: null,
  };
}
