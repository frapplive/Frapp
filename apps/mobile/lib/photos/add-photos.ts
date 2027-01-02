import {
  canRetryUpload,
  type AddAlbumPhotosInput,
  type AlbumUploadFile,
  type AlbumUploadTicket,
} from "@repo/hooks";
import { addPhotosToAlbum } from "@repo/hooks/add-to-album";
import { againOnReturn } from "@/lib/return-from-background";
import { trackUpload } from "@/lib/uploads-in-flight";
import {
  ALBUM_ADD_MAX,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  TRY_AGAIN,
  photosNotAddedLine,
  toastLine,
} from "@repo/validation";
import {
  pickImages,
  takeImage,
  uploadPickedImage,
  type ImagesPickResult,
  type ImageTakeResult,
  type PickedImage,
} from "@/lib/chat/attachment-upload";
import {
  describeChatPhoto,
  type PhotoDescription,
} from "@/lib/chat/photo-preview";

/**
 * Add photos to an album on the phone (#6263, `spec/behavior/photos.md`):
 * the pick, and the send's sequence, kept out of the sheet so it is tested
 * without a renderer.
 *
 * Uploads go up only on the commit, as a task's photos do
 * (`lib/tasks/task-photos.ts`), so a photo dropped before Add leaves nothing
 * in the bucket. The send's steps are web's too (`addPhotosToAlbum`); here are
 * the phone's own parts: how it describes a photo, as chat's are
 * (`lib/chat/photo-preview.ts`), how it PUTs one, and going again after the
 * app was left.
 */

/**
 * The library's refusals, in an album's words. A refused type or size says
 * what web says for a skipped file (`PHOTOS_COPY.skipped`).
 */
const PICK_COPY = {
  type: PHOTOS_COPY.skipped,
  size: PHOTOS_COPY.skipped,
};

/** How many more one add takes beside the `held` already picked. */
export function addRoom(held: number): number {
  return Math.max(0, ALBUM_ADD_MAX - held);
}

/**
 * Pick up to `room` photos at once, gated on the `image` kind (the `photos`
 * bucket's four types). Uploads nothing; never rejects.
 */
export function pickAlbumPhotos(room: number): Promise<ImagesPickResult> {
  return pickImages({ kind: "image", copy: PICK_COPY }, room);
}

/**
 * Take one photo with the camera (#6464), gated as a library pick is and
 * re-encoded so its metadata stays on the phone. Uploads nothing; never
 * rejects. The camera's own refusals are `CAMERA_COPY`'s.
 */
export function takeAlbumPhoto(): Promise<ImageTakeResult> {
  return takeImage({ kind: "image", copy: PICK_COPY });
}

/** What the send needs from the screen: its mutations, and the device steps. */
interface AddPhotosDeps {
  /** `useAlbumUploadTickets().mutateAsync`: one ticket per file, in order. */
  requestTickets: (files: AlbumUploadFile[]) => Promise<AlbumUploadTicket[]>;
  /** `useAddAlbumPhotos().mutateAsync`. */
  add: (input: AddAlbumPhotosInput & { albumId: string }) => Promise<unknown>;
  describe?: (uri: string, contentType: string) => Promise<PhotoDescription>;
  upload?: typeof uploadPickedImage;
}

type AddPhotosResult =
  /** Everything went in. */
  | { status: "added"; count: number }
  /**
   * Some or all uploads didn't go up. Those that did, and the channel photos,
   * went in (`count`); `failed` are the picked photos to try again, and
   * `reason` the line to show: how many didn't go in, as web says it, and
   * why the first didn't.
   */
  | {
      status: "partial";
      count: number;
      failed: PickedImage[];
      reason: string;
      /** At least one of `failed` may go up on another try. */
      retryable: boolean;
    };

/**
 * Send the picked photos and channel photos to an album. Throws only what the
 * ticket mint or the add threw (the API's refusal, for `errorCopy`); a photo
 * whose PUT fails is handed back in `failed` instead, and the rest still go
 * in.
 */
async function sendAlbumPhotosUntracked(
  {
    albumId,
    images,
    chatAttachmentIds,
    limitedToChannelId,
  }: {
    albumId: string;
    images: readonly PickedImage[];
    chatAttachmentIds: readonly string[];
    /** The locked channel whose readers the member was told see the album. */
    limitedToChannelId: string | null;
  },
  deps: AddPhotosDeps,
): Promise<AddPhotosResult> {
  const describe = deps.describe ?? describeChatPhoto;
  const upload = deps.upload ?? uploadPickedImage;
  const { count, refused } = await addPhotosToAlbum<
    PickedImage,
    PhotoDescription,
    string
  >(
    { albumId, photos: images, chatAttachmentIds, limitedToChannelId },
    {
      describe: (image) => describe(image.uri, image.contentType),
      file: (image, { previewUri }) => ({
        filename: image.filename,
        content_type: image.contentType,
        size_bytes: image.byteSize,
        ...(previewUri ? { with_preview: true } : {}),
      }),
      requestTickets: (files) =>
        againOnReturn(() => deps.requestTickets(files), {
          worthAnother: canRetryUpload,
        }),
      upload: async (image, { previewUri }, link) => {
        const result = await upload(image, link, {
          previewUri,
          failedCopy: TRY_AGAIN,
        });
        return result.status === "uploaded"
          ? {
              storagePath: result.image.storagePath,
              previewStoragePath: result.image.previewStoragePath ?? null,
            }
          : { why: result.reason, retryable: result.retryable };
      },
      add: deps.add,
    },
  );
  return refused
    ? {
        status: "partial",
        count,
        failed: refused.photos,
        reason: toastLine(
          count > 0
            ? photosNotAddedLine(refused.photos.length)
            : PHOTOS_WRITE_FAILED.add,
          refused.why,
        ),
        retryable: refused.retryable,
      }
    : { status: "added", count };
}

/**
 * The resizes, the uploads and the add, as one. Counted as an upload until it settles, so Restart to update
 * waits for it (`lib/uploads-in-flight.ts`, #7103).
 */
export function sendAlbumPhotos(
  ...args: Parameters<typeof sendAlbumPhotosUntracked>
): ReturnType<typeof sendAlbumPhotosUntracked> {
  return trackUpload(() => sendAlbumPhotosUntracked(...args));
}
