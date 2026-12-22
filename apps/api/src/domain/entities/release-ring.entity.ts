/** Which build of the apps a person gets (#7336). */
export type ReleaseRing = 'beta' | 'stable';

/** `chapter_release_rings`: a chapter's ring. No row is stable. */
export interface ChapterReleaseRing {
  chapter_id: string;
  ring: ReleaseRing;
  set_at: string;
}

/**
 * `user_release_rings`: one person's own ring, over their chapter's. No row
 * follows the chapter.
 */
export interface UserReleaseRing {
  user_id: string;
  ring: ReleaseRing;
  set_by: string | null;
  set_at: string;
}

/**
 * What one person's ring is made of, as `release_ring_of` answers it: their
 * own ring, or null, and the ring they get without one.
 */
export interface ReleaseRingParts {
  own_ring: string | null;
  default_ring: string | null;
}
