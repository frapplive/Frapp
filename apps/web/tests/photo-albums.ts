import type { AlbumPhoto, PhotoAlbum, PhotoAlbumSummary } from "@repo/hooks";

/** A stored photo's image, landscape, as the album reads send it. */
const image = (id: string) => ({
  url: `https://storage.test/${id}.jpg`,
  preview_url: null,
  width: 1600,
  height: 900,
  thumbhash: null,
});

/** One photo of an album. */
export const albumPhoto = (
  id: string,
  extra: Partial<AlbumPhoto> = {},
): AlbumPhoto => ({
  ...image(id),
  id,
  source: "upload",
  added_by: "u1",
  channel_id: null,
  message_id: null,
  created_at: "2026-11-29T12:00:00Z",
  ...extra,
});

/** The album's photos from its first: "p1", "p2" and on. */
export const albumPhotos = (count: number): AlbumPhoto[] =>
  Array.from({ length: count }, (_, at) => albumPhoto(`p${at + 1}`));

/** An album as Photos lists it (`GET /v1/albums`), the whole chapter's. */
export const listedAlbum = (
  id: string,
  title: string,
  extra: Partial<PhotoAlbumSummary> = {},
): PhotoAlbumSummary => ({
  id,
  title,
  photo_count: 12,
  cover: image(`${id}-p1`),
  cover_photo_id: `${id}-p1`,
  cover_focus: null,
  cover_first: true,
  limited_to: null,
  created_by: "u1",
  can_edit: false,
  created_at: "2026-11-29T12:00:00Z",
  updated_at: "2026-11-29T12:00:00Z",
  ...extra,
});

/** An album opened (`GET /v1/albums/{id}`): three photos, all of them read. */
export function openedAlbum(extra: Partial<PhotoAlbum> = {}): PhotoAlbum {
  const photos = extra.photos ?? albumPhotos(3);
  const [first] = photos;
  const coverId = extra.cover_photo_id ?? first?.id ?? null;
  return {
    ...listedAlbum("a", "Spring formal"),
    photo_count: photos.length,
    cover: first ? image(first.id) : null,
    cover_photo_id: coverId,
    cover_first: coverId !== null && coverId === first?.id,
    cover_chosen: false,
    can_limit: false,
    first_posted_at: "2026-11-29T12:00:00Z",
    last_posted_at: "2026-11-29T12:00:00Z",
    contributors: { user_ids: [], count: 0 },
    photos,
    next_after: null,
    ...extra,
  };
}
