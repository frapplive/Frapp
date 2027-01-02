import { MAX_UPLOAD_LABEL } from "./upload-allowlists";

/**
 * Photos (#6263, `spec/behavior/photos.md`): the limits the API enforces on
 * albums and the clients check first. The API's DTOs are the enforcement; a
 * client reads these to stop early and to say why.
 */

/** Longest album title, in characters (the `photo_albums_title_len` check). */
export const ALBUM_TITLE_MAX_LENGTH = 80;

/** Most photos an album filled by hand holds; one a channel keeps holds all of its photos. */
export const ALBUM_PHOTOS_MAX = 500;

/** Most photos one read of an album returns, and what it returns unasked. */
export const ALBUM_PAGE_MAX = 500;

/**
 * Photos the apps ask an album for first, and then at a time. Both end on a
 * whole repeat of the grid on web and the phone (15 photos and 9:
 * `albumBlocks` in `@repo/hooks/album-look`), so a page that lands moves
 * no photo already drawn.
 */
export const ALBUM_FIRST_PAGE = 90;
export const ALBUM_NEXT_PAGE = 450;

/** Most photos one add sends: a multi-select of uploads plus channel picks. */
export const ALBUM_ADD_MAX = 50;

/** Photos one page of "Add from a channel" lists. */
export const CHANNEL_PHOTOS_PAGE = 60;

/**
 * Photos' words, the same on web and the phone (`spec/behavior/photos.md`
 * § Screens).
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
  fromChannel: "Channel",
  pickChannel: "Pick a channel",
  noChannels: "No channels with photos yet.",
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
  copyImageFailed: "Couldn't copy the image.",
  loadFailed: "Couldn't load Photos",
  /** What a screen reader hears while the albums, or one album, load. */
  loadingAlbums: "Loading albums",
  loadingAlbum: "Loading album",
  loadingPhoto: "Loading photo",
  albumLoadFailed: "Couldn't load this album",
  /** Further down an album than has been read. */
  morePhotosFailed: "Couldn't load more photos.",
  /** Deleted, or not the reader's to see: the two look the same to them. */
  albumGone: "This album isn't available.",
  uploading: "Uploading",
  findChannel: "Find a channel",
  pickCover: "Pick a photo for the cover.",
  /** Over the new cover, before Make cover: it is dragged to where it's held. */
  dragCover: "Drag to move",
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

/** "1 photo", "12 photos", "2,432 photos". */
export function photoCountLabel(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? "photo" : "photos"}`;
}

/** The lock beside an album's name: whose album it is. */
export function albumLockWord(channelName: string): string {
  return `Only people in ${channelName}`;
}

/** The faces on an album, for a screen reader: "Photos from 36 people". */
export function albumPeopleLabel(count: number): string {
  return `Photos from ${count.toLocaleString()} ${count === 1 ? "person" : "people"}`;
}

/**
 * Who will see photos picked from a locked channel, said before they are
 * added (`albumAudience` in `@repo/hooks/album-audience` picks the line).
 */
export const ALBUM_AUDIENCE_LINES = {
  /** A new album, which takes the channel's access. */
  album: (channelName: string) =>
    `Only people in ${channelName} will see this album.`,
  /** An album more people see: every photo picked is the channel's. */
  these: (channelName: string) =>
    `Only people in ${channelName} will see these.`,
  /** The same, with others picked beside the channel's. */
  its: (channelName: string) =>
    `Only people in ${channelName} will see its photos.`,
  /** Picked from more than one locked channel. */
  each: "Only people in each channel will see its photos.",
} as const;

/** "Search 6 albums": Photos' search field says what it searches. */
export function searchAlbumsLabel(count: number): string {
  return `Search ${count} ${count === 1 ? "album" : "albums"}`;
}

/** Said once a run of photos is in its album, to someone not looking at it. */
export function addedPhotosLine(count: number): string {
  return `Added ${photoCountLabel(count)}`;
}

/**
 * {@link PHOTOS_WRITE_FAILED}'s `add` when the rest went in: "Couldn't add 2
 * photos."
 */
export function photosNotAddedLine(count: number): string {
  return `Couldn't add ${photoCountLabel(count)}.`;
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
    body: "Photos uploaded to it are deleted too.",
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
    body: fromChat ? "It stays in chat." : "This deletes the photo.",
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
