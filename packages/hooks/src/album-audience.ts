import { ALBUM_AUDIENCE_LINES } from "@repo/validation";
import type { AlbumSourceChannel, PhotoAlbum } from "./use-photo-albums";

export interface AlbumAudience {
  /** What the member is told, or `null` when there is nothing to say. */
  line: string | null;
  /**
   * The locked channel whose readers the album has once these are added, null
   * when the whole chapter sees it. It is sent with the add, null too, so what
   * the member was told is what happens or nothing is added.
   */
  limitedToChannelId: string | null;
}

/**
 * Who will see the photos an add brings from locked channels, in one line
 * beside Add photos' sources, the same on web and the phone
 * (`spec/behavior/photos.md` § Locked channels).
 *
 * What is picked decides it, and before anything is picked, the channel on
 * screen. An empty album of the member's own takes the access of the first
 * locked channel picked from, as `POST /v1/albums/{id}/photos` decides. In any
 * other album only the photos from a locked channel stay with its people.
 * There is no line with no locked channel picked from, and none in an album
 * only that channel sees, which says so beside its title.
 *
 * Channels are named by id and looked up in the list as it is now, because a
 * channel can be locked or opened while its photos are being picked.
 */
export function albumAudience({
  album,
  channels,
  picks,
  uploads,
  showing,
}: {
  album: Pick<PhotoAlbum, "can_limit" | "limited_to"> | undefined;
  /** The channels photos can be picked from. */
  channels: readonly AlbumSourceChannel[] | undefined;
  /** The channel of each photo picked, in the order they were picked. */
  picks: readonly string[];
  /** How many photos of the member's own are picked beside them. */
  uploads: number;
  /** The channel whose photos are on screen. */
  showing: string | null;
}): AlbumAudience {
  const limitedToChannelId = album?.limited_to?.id ?? null;
  const nothingPicked = picks.length + uploads === 0;
  const from = (nothingPicked ? [showing] : picks).flatMap(
    (id) => channels?.find((channel) => channel.id === id) ?? [],
  );
  const locked = from.filter((channel) => channel.locked);
  const [first] = locked;
  if (!album || !first) return { line: null, limitedToChannelId };
  if (album.can_limit) {
    return {
      line: ALBUM_AUDIENCE_LINES.album(first.name),
      limitedToChannelId: nothingPicked ? null : first.id,
    };
  }
  const others = new Set(locked.map((channel) => channel.id));
  if (album.limited_to) others.delete(album.limited_to.id);
  if (others.size === 0) return { line: null, limitedToChannelId };
  const only = locked.find((channel) => others.has(channel.id))!;
  const all = locked.length === from.length && uploads === 0;
  return {
    line:
      others.size > 1
        ? ALBUM_AUDIENCE_LINES.each
        : all && locked.every((channel) => channel.id === only.id)
          ? ALBUM_AUDIENCE_LINES.these(only.name)
          : ALBUM_AUDIENCE_LINES.its(only.name),
    limitedToChannelId,
  };
}
