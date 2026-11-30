/**
 * The words every full-screen photo viewer shares on the phone: the photo
 * pager albums, tasks and chat open in (`apps/mobile/components/photo-pager.tsx`).
 * One string, so a page that can't draw its photo says the same thing
 * wherever it was opened from (rulebook § 6, "the same moment has the same
 * words").
 */

/** A page whose photo didn't load: its link failed, or the file did. */
export const PHOTO_LOAD_FAILED = "Couldn't load this photo.";
