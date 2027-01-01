import {
  canRetryUpload,
  type AddAlbumPhotosInput,
  type AlbumUploadFile,
  type AlbumUploadTicket,
} from "@repo/hooks";
import { againOnReturn } from "@/lib/return-from-background";
import { trackUpload } from "@/lib/uploads-in-flight";
import { ALBUM_ADD_MAX, PHOTOS_COPY } from "@repo/validation";
import {
  batchLink,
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
 * in the bucket. The send is: describe each picked photo (size, ThumbHash and
 * a smaller copy, on the phone, as chat's photos are,
 * `lib/chat/photo-preview.ts`), mint every upload URL in one request, PUT
 * each photo with its copy, then one add with the uploads and the channel
 * photos picked beside them.
 */

/**
 * The library's refusals, in an album's words. A refused type or size says
 * what web says for a skipped file (`PHOTOS_COPY.skipped`).
 */
const PICK_COPY = {
  askAccess: "Frapp needs access to your photos to add them to an album.",
  settingsAccess:
    "Allow photo access for Frapp in Settings to add photos to an album.",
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

/** PUTs at once: a phone's uplink gains nothing from fifty in parallel. */
const UPLOADS_AT_ONCE = 4;

/** Run `work` over `items`, `limit` at a time, results in order. */
async function inPool<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await work(items[at]!, at);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, lane),
  );
  return results;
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
   * `reason` the first refusal's sentence.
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

  const described = await inPool(images, UPLOADS_AT_ONCE, (image) =>
    describe(image.uri, image.contentType),
  );
  const tickets =
    images.length > 0
      ? await againOnReturn(
          () =>
            deps.requestTickets(
              images.map((image, at) => ({
                filename: image.filename,
                content_type: image.contentType,
                size_bytes: image.byteSize,
                ...(described[at]!.previewUri ? { with_preview: true } : {}),
              })),
            ),
          { worthAnother: canRetryUpload },
        )
      : [];
  const links = images.map((_, at) =>
    batchLink(
      Promise.resolve(tickets[at]),
      async (body) => (await deps.requestTickets([body]))[0],
    ),
  );

  const uploaded = await inPool(images, UPLOADS_AT_ONCE, (image, at) =>
    upload(image, links[at]!, { previewUri: described[at]!.previewUri }),
  );

  const uploads: NonNullable<AddAlbumPhotosInput["uploads"]> = [];
  const failed: PickedImage[] = [];
  let reason: string | null = null;
  let retryable = false;
  uploaded.forEach((result, at) => {
    if (result.status === "uploaded") {
      const { width, height, thumbhash } = described[at]!;
      uploads.push({
        storage_path: result.image.storagePath,
        preview_storage_path: result.image.previewStoragePath ?? null,
        width,
        height,
        thumbhash,
      });
    } else {
      failed.push(images[at]!);
      reason ??= result.reason;
      retryable ||= result.retryable;
    }
  });

  const count = uploads.length + chatAttachmentIds.length;
  if (count > 0) {
    await deps.add({
      albumId,
      ...(uploads.length > 0 ? { uploads } : {}),
      ...(chatAttachmentIds.length > 0
        ? { chat_attachment_ids: [...chatAttachmentIds] }
        : {}),
      // Null too: the member was told of no locked channel.
      limited_to_channel_id: limitedToChannelId,
    });
  }
  return failed.length === 0
    ? { status: "added", count }
    : { status: "partial", count, failed, reason: reason!, retryable };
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
