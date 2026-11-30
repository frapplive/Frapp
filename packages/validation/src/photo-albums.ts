/**
 * Photos (#6263, `spec/behavior/photos.md`): the limits the API enforces on
 * albums and the clients check first. The API's DTOs are the enforcement; a
 * client reads these to stop early and to say why.
 */

/** Longest album title, in characters (the `photo_albums_title_len` check). */
export const ALBUM_TITLE_MAX_LENGTH = 80;

/** Most photos one album holds, shown or not. */
export const ALBUM_PHOTOS_MAX = 500;

/** Most photos one add sends: a multi-select of uploads plus channel picks. */
export const ALBUM_ADD_MAX = 50;

/** Photos one page of "Add from a channel" lists. */
export const CHANNEL_PHOTOS_PAGE = 60;
