import { MAX_UPLOAD_LABEL } from "./upload-allowlists";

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

/**
 * Photos' words, the same on web and the phone (`spec/behavior/photos.md`
 * § Screens; rulebook § 6, "the same moment has the same words on both
 * apps").
 */
export const PHOTOS_COPY = {
  title: "Photos",
  newAlbum: "New album",
  createAlbum: "Create album",
  albumTitle: "Album title",
  titlePlaceholder: "Spring formal",
  addPhotos: "Add photos",
  upload: "Upload",
  /** The phone's camera (#6464); web has no camera row. */
  takePhoto: "Take photo",
  fromChannel: "From a channel",
  pickChannel: "Pick a channel",
  noChannels: "No channel the whole chapter can read has photos to pull yet.",
  noChannelPhotos: "No photos in this channel yet.",
  rename: "Rename",
  changeCover: "Change cover",
  makeCover: "Make cover",
  removeFromAlbum: "Remove from album",
  deleteAlbum: "Delete album",
  /** The phone's ⋯, for every member: the whole album to the camera roll. */
  saveAll: "Save all photos",
  /** The web viewer's Download, beside its close: icon only, this its name. */
  download: "Download",
  /**
   * One photo to the clipboard, as a picture (#8634): a chat photo's menu,
   * an album photo's, and every photo viewer. Paul's words for it.
   */
  copyImage: "Copy Image",
  copyingImage: "Copying the image…",
  imageCopied: "Image copied",
  copyImageFailed: "Couldn't copy the image. Try again.",
  emptyChapter: "No albums yet",
  emptyAlbum: "No photos yet",
  loadFailed: "Couldn't load Photos",
  /** What a screen reader hears while the albums, or one album, load. */
  loadingAlbums: "Loading albums",
  loadingAlbum: "Loading album",
  albumLoadFailed: "Couldn't load this album",
  albumGone: "This album was deleted.",
  uploading: "Uploading",
  findChannel: "Find a channel",
  pickCover: "Pick a photo for the cover.",
  channelPhotosLoadFailed: "Couldn't load this channel's photos.",
  tooMany: `Up to ${ALBUM_ADD_MAX} photos at a time.`,
  skipped: `Some photos weren't added. Photos can be JPEG, PNG, GIF or WebP, up to ${MAX_UPLOAD_LABEL}.`,
} as const;

/**
 * What failed, per write, the same on both apps. Each is the first half of
 * the line: {@link photosFailure} adds `errorCopy`'s why and what next.
 */
export const PHOTOS_WRITE_FAILED = {
  create: "Couldn't create the album.",
  rename: "Couldn't rename the album.",
  delete: "Couldn't delete the album.",
  cover: "Couldn't change the cover.",
  remove: "Couldn't remove the photo.",
  add: "Couldn't add the photos.",
} as const;

export type PhotosWrite = keyof typeof PHOTOS_WRITE_FAILED;

/**
 * A Photos failure line: what failed, then the why and what next
 * (`errorCopy(error)` from `@repo/hooks/error-copy`, whose own fallback is
 * "Try again in a moment.", so the line never says "try again" twice).
 */
export function photosFailure(what: string, detail: string): string {
  return `${what} ${detail}`;
}

/** "1 photo", "12 photos". */
export function photoCountLabel(count: number): string {
  return `${count} ${count === 1 ? "photo" : "photos"}`;
}

/** "Search 6 albums": Photos' search field says what it searches. */
export function searchAlbumsLabel(count: number): string {
  return `Search ${count} ${count === 1 ? "album" : "albums"}`;
}

/** The "Add N photos" button once some are picked, else "Add photos". */
export function addPickedPhotosLabel(count: number): string {
  return count > 0 ? `Add ${photoCountLabel(count)}` : PHOTOS_COPY.addPhotos;
}

/** The confirm before deleting an album: what goes and what stays. */
export function deleteAlbumConfirm(title: string): {
  title: string;
  body: string;
  action: string;
} {
  return {
    title: `Delete ${title}?`,
    body: "Photos uploaded to it are deleted too. Photos from chat stay in chat.",
    action: "Delete album",
  };
}

/** The confirm before removing one photo from an album. */
export function removeAlbumPhotoConfirm(fromChat: boolean): {
  title: string;
  body: string;
  action: string;
} {
  return {
    title: "Remove this photo?",
    body: fromChat
      ? "It stays in chat."
      : "It was uploaded to this album, so it's deleted.",
    action: "Remove",
  };
}

/**
 * The offer under a burst of your own photos in a channel (#6462,
 * `spec/behavior/photos.md` § The offer after a burst), the same on web and
 * the phone.
 */
export const ALBUM_OFFER_WORDS = {
  make: "Make an album from these",
  keep: "Keep an album of this channel",
  dismiss: "Dismiss",
  /** The dialog is Photos' New album, in its words (`PHOTOS_COPY`). */
  needsTitle: "Add a title first",
  tryAgain: "Try again",
  openAlbum: "Open album",
  photosLoadFailed: "Couldn't load these photos.",
  /** The same, as a greyed button's hover word. */
  photosLoadFailedWord: "Photos didn't load",
  /** The album exists, and its photos didn't join it. */
  addFailed: "The album was made, but the photos weren't added.",
  keepFailed: "Couldn't keep an album of this channel.",
  /** A burst over one add's limit takes the first ones. */
  firstOnly: `The first ${ALBUM_ADD_MAX} are added.`,
} as const;

/** The toast once the album is made: "Made “Spring formal”". */
export function albumMadeLine(title: string): string {
  return `Made “${title}”`;
}
