import { isRetryableFailure, statusOf } from "@repo/api-sdk";
import { limit } from "./limit";
import { batchLink } from "./pick-upload-links";
import type {
  AddAlbumPhotosInput,
  AlbumUploadFile,
  AlbumUploadTicket,
} from "./use-photo-albums";

/**
 * How many photos describe or upload at once. Each describe holds a decoded
 * bitmap (about 48 MB for a 12 MP photo), so 50 at once would hold gigabytes,
 * and a phone's uplink gains nothing from fifty in parallel.
 */
export const PHOTOS_AT_ONCE = 4;

/** A photo whose bytes are up, as the add files it. */
type UploadedPhoto = NonNullable<AddAlbumPhotosInput["uploads"]>[number];

/**
 * What is up for each pick. An add whose answer was lost may have filed its
 * photos (`maybeIn`), so trying again files the same uploads, which the API
 * knows, and never a second copy (#9488). Keyed by the pick itself, so an app
 * hands back the one it was given.
 */
const uploadedFor = new WeakMap<
  object,
  { upload: UploadedPhoto; maybeIn: boolean }
>();

/** What an app's describe has to say of a photo; it may say more. */
type PhotoShape = Pick<UploadedPhoto, "width" | "height" | "thumbhash">;

/** What only the app has: its picture code, its PUT, its two requests. */
export type AlbumAddParts<
  Photo extends object,
  Seen extends PhotoShape,
  Why,
> = {
  /** Its size, ThumbHash and smaller copy. Never rejects. */
  describe: (photo: Photo) => Promise<Seen>;
  /** What its upload link is asked with. */
  file: (photo: Photo, seen: Seen) => AlbumUploadFile;
  /** `useAlbumUploadTickets().mutateAsync`: a ticket per file, in order. */
  requestTickets: (files: AlbumUploadFile[]) => Promise<AlbumUploadTicket[]>;
  /**
   * PUTs the photo and its smaller copy. Never rejects: a photo that didn't
   * go up says why. `link` answers a fresh ticket each time after the first.
   */
  upload: (
    photo: Photo,
    seen: Seen,
    link: () => Promise<AlbumUploadTicket | undefined>,
  ) => Promise<
    | { storagePath: string; previewStoragePath: string | null }
    | { why: Why; retryable: boolean }
  >;
  /** `useAddAlbumPhotos().mutateAsync`. */
  add: (input: AddAlbumPhotosInput & { albumId: string }) => Promise<unknown>;
  /** True once the chapter or the account it began in was left. */
  stopped?: () => boolean;
};

/** How an add ended. */
export type AlbumAddEnd<Photo, Why> = {
  /** How many photos went in. */
  count: number;
  /** The photos that didn't go up, in the order given; null when all did. */
  refused: {
    photos: Photo[];
    /** Why the first of them didn't. */
    why: Why;
    /** At least one of them may go up on another try. */
    retryable: boolean;
  } | null;
};

/**
 * Adds photos to an album (`spec/behavior/photos.md`), the
 * same on web and the phone:
 *
 * 1. Describe each upload: its size, a ThumbHash, and a smaller copy when one
 *    is worth it.
 * 2. Ask for every upload's link in one `POST /albums/upload-urls`.
 * 3. PUT each original, and its copy.
 * 4. Add what went up and the channel photos in one `POST /albums/:id/photos`.
 *
 * A photo that doesn't go up costs only itself: the rest go in, and it comes
 * back in `refused`. Throws only what the link request or the add threw, and
 * then no photo that did go up is sent again by the next try.
 */
export async function addPhotosToAlbum<
  Photo extends object,
  Seen extends PhotoShape,
  Why,
>(
  {
    albumId,
    photos,
    chatAttachmentIds,
    limitedToChannelId,
  }: {
    albumId: string;
    photos: readonly Photo[];
    chatAttachmentIds: readonly string[];
    /** The locked channel whose readers the member was told see the album. */
    limitedToChannelId: string | null;
  },
  {
    describe,
    file,
    requestTickets,
    upload,
    add,
    stopped = () => false,
  }: AlbumAddParts<Photo, Seen, Why>,
): Promise<AlbumAddEnd<Photo, Why>> {
  const nothing = { count: 0, refused: null };
  const toUpload = photos.filter((photo) => !uploadedFor.has(photo));
  const inTurn = limit(PHOTOS_AT_ONCE);
  const seen = await Promise.all(
    toUpload.map((photo) => inTurn(() => describe(photo))),
  );
  if (stopped()) return nothing;

  const files = toUpload.map((photo, at) => file(photo, seen[at]!));
  const tickets = files.length > 0 ? await requestTickets(files) : [];
  const links = files.map((_, at) =>
    batchLink(
      Promise.resolve(tickets[at]),
      async (each: AlbumUploadFile) => (await requestTickets([each]))[0],
    ),
  );
  const send = async (photo: Photo, at: number) => {
    if (stopped()) return null;
    const { width, height, thumbhash } = seen[at]!;
    const result = await upload(photo, seen[at]!, () => links[at]!(files[at]!));
    if ("why" in result) return { photo, ...result };
    uploadedFor.set(photo, {
      upload: {
        storage_path: result.storagePath,
        preview_storage_path: result.previewStoragePath,
        width,
        height,
        thumbhash,
      },
      maybeIn: false,
    });
    return null;
  };
  const sent = await Promise.all(
    toUpload.map((photo, at) => inTurn(() => send(photo, at))),
  );
  if (stopped()) return nothing;

  const uploads = photos.flatMap(
    (photo) => uploadedFor.get(photo)?.upload ?? [],
  );
  const count = uploads.length + chatAttachmentIds.length;
  if (count > 0) {
    try {
      await add({
        albumId,
        ...(uploads.length > 0 ? { uploads } : {}),
        ...(chatAttachmentIds.length > 0
          ? { chat_attachment_ids: [...chatAttachmentIds] }
          : {}),
        // Null too: the member was told of no locked channel.
        limited_to_channel_id: limitedToChannelId,
      });
    } catch (error) {
      const noAnswer = isRetryableFailure(error);
      for (const photo of photos) {
        const up = uploadedFor.get(photo);
        if (!up) continue;
        if (noAnswer) up.maybeIn = true;
        // It may be this upload that was refused (one no longer in Storage),
        // which only sending the photo again gets past. Not one an earlier add
        // may have filed: sent again, it would be a second copy.
        else if (statusOf(error) === 400 && !up.maybeIn) {
          uploadedFor.delete(photo);
        }
      }
      throw error;
    }
  }
  const notUp = sent.filter((each) => each !== null);
  return {
    count,
    refused: notUp[0]
      ? {
          photos: notUp.map(({ photo }) => photo),
          why: notUp[0].why,
          retryable: notUp.some(({ retryable }) => retryable),
        }
      : null,
  };
}
