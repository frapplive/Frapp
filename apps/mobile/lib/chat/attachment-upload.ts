import * as FileSystem from "expo-file-system/legacy";
import { SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { codeOf } from "@repo/api-sdk";
import { abortable, throwIfAborted } from "@repo/api-sdk/abort";
import type { NetworkState, OutboxAttachment } from "@repo/chat-core/adapters";
import type { CaptureDate } from "@repo/validation";
import { describeChatPhoto } from "./photo-preview";
import {
  capturedAssets,
  writeCaptureDate,
  type DatedAsset,
} from "@/lib/photo-capture-date";
import { measureImage, withImage } from "@/lib/render-image";
import { againOnReturn } from "@/lib/return-from-background";
import { trackUpload } from "@/lib/uploads-in-flight";
import {
  chatPickLinks,
  chatUploadLink,
  type RequestChatUploadUrls,
  UPLOAD_LINK_LIFE_MS,
} from "@repo/hooks/pick-upload-links";
import { CHAT_FILE_LIMIT, maybeSeeThrough } from "@repo/chat-core/attachments";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import { onceOnline } from "@repo/chat-core/when-online";
import { canRetryUpload, errorCopy } from "@repo/hooks/error-copy";
import {
  SignedUploadError,
  storageRefusalStatus,
  UPLOAD_REJECTED_COPY,
} from "@repo/hooks/put-signed-upload";
import { recordUpload, recordUploadFailure } from "@repo/hooks/upload-record";
import {
  AVATAR_MAX_EDGE,
  MAX_UPLOAD_LABEL,
  PHOTO_MAX_EDGE,
  inspectUploadFile,
  isAllowedUploadExtension,
  isAllowedUploadMime,
  mimeForUploadFile,
  readPreviewUpload,
  readSignedUpload,
  type UploadKind,
} from "@repo/validation";

/**
 * Pick photos and put each in the bucket, returning the claim a send carries.
 *
 * The same three wire steps as web's (`apps/web/lib/chat/chat-upload.ts`):
 * mint a signed URL, PUT the bytes, hand back an `OutboxAttachment` for the
 * send to claim. `POST /v1/channels/{id}/upload-urls` mints a whole pick's
 * links at once (#8530) and authorizes with the same
 * `assertChannelAccess(… 'post')` the send uses, and
 * `ChatAttachmentService.persistAttachments` turns a claimed `storage_path`
 * into a `chat_message_attachments` row.
 *
 * ## Why this is not a hook
 *
 * The signed-URL mint is a TanStack mutation the calling screen already holds,
 * so it arrives as {@link RequestUploadUrls} rather than being called here.
 * That keeps this module a plain async function: testable without a renderer,
 * and callable from a handler rather than only from a component body.
 *
 * ## The bytes land before the message is posted
 *
 * The object is in the bucket the moment an upload resolves, which is why the
 * return value is a *claim* and not a file. A message is posted once every
 * photo of it has its claim (`sending-photos.ts`), so it never reaches the
 * server without them. Removing an
 * uploaded photo from the composer drops the claim, not the object, and an
 * abandoned composer leaves the object unreferenced. Nothing collects an upload that no message ever claimed, so it
 * stays there as an orphan until #2197's sweep exists. Web took this trade
 * deliberately (`composer.tsx`, "Files uploaded and waiting to be claimed by
 * the next send") because the alternative it replaced was worse: the only
 * record of the file was a string the sender could edit out of the body.
 *
 * ## Transcoding is conditional, and that is the point
 *
 * iOS hands back HEIC from the photo library, and `image/heic` is on neither
 * the `document` allowlist nor the chat bucket's `allowed_mime_types` — so the
 * mint 400s and, if it did not, the PUT would. But the naive fix, "re-encode
 * everything to JPEG", is quietly destructive: it flattens a transparent PNG
 * onto black and reduces an animated GIF to its first frame. A GIF sent as a
 * file is a feature that already works through the `document` kind
 * (`image/gif` is on it, pinned by a regression test), and silently killing
 * the animation would be a worse bug than the one being fixed.
 *
 * So the rule is: **upload what the member picked when its type is already
 * allowlisted, and transcode only when it is not**, with one exception: a
 * JPEG is always re-encoded, to drop its EXIF location (below, #6470). The
 * JPEG path exists for HEIC/HEIF, for that, and for the case where nothing
 * can determine a type at all.
 *
 * The transcode is also what makes the declared type *honest*. The bucket
 * gates the client-declared `Content-Type` header and never the bytes (see
 * `@repo/validation`'s `upload-allowlists.ts` header, measured against
 * storage-api). Declaring `image/jpeg` over HEIC bytes would therefore be
 * accepted, stored, and served — and then render as a broken image in
 * `message-attachments.tsx`. Re-encoding means the header is true.
 *
 * ## Every JPEG is re-encoded, which strips its location
 *
 * The one re-encode that is not about the type: every camera photo (a JPEG,
 * or the HEIC transcode) is re-encoded at `PHOTO_JPEG_QUALITY`, and brought
 * down to `PHOTO_MAX_EDGE` when it is larger. A full-size phone photo is 4 MB
 * and up, and sending it was most of a slow upload. The re-encode also writes
 * no EXIF, so the photo loses the GPS position and device details the camera
 * stored in it, with the orientation applied to the pixels. Until #6470 a JPEG
 * small enough to need no shrinking went up as picked, location included, so
 * a member sharing a photo told the channel where it was taken. The API strips
 * the same metadata from whatever it is handed (`uploaded-photo-metadata.ts`),
 * which covers older builds; this keeps it off the wire in the first place.
 * PNG, GIF and WebP are never touched, for the reasons above; a phone camera
 * writes none of them, and the API strips what they might carry.
 */

/** The pick's upload links, in one request (#8530). */
export type RequestUploadUrls = RequestChatUploadUrls;

export type AttachmentPickResult =
  /**
   * The member backed out of the picker, declined the library, or removed the
   * photo before it was up.
   */
  | { status: "cancelled" }
  /** The bytes are in the bucket; `attachment` is the claim to send. */
  | { status: "attached"; attachment: OutboxAttachment }
  /**
   * Nothing was uploaded and the member needs to be told why, in one sentence
   * fit for the composer hint. Never a thrown error: the mobile composer has
   * no toast (chat-core's toasts are no-ops here), so an exception would be
   * invisible. `retryable` when the same photo may go up on another try
   * (`canRetryUpload`), false when it would be turned away again (#8544).
   */
  | { status: "refused"; reason: string; retryable: boolean };

/** Type + 25 MB gate copy, kept in the words web already uses. */
const TYPE_REFUSAL =
  "Chat accepts common images — JPEG, PNG, GIF and WebP (no SVG).";
const SIZE_REFUSAL = `Photos can be up to ${MAX_UPLOAD_LABEL}.`;

/**
 * The name a member sees on the attachment: the picked file's own basename,
 * with any query string and directory part a picker URI carries stripped off.
 *
 * Characters are left alone, so `Café.jpg` is shown as `Café.jpg`, as it is
 * when web sends the same photo. Neither caller's storage key is built from
 * this name as is. A chat attachment's key ends in the API's
 * `safeObjectFilename` of it (`apps/api/src/domain/constants/storage.ts`),
 * which replaces what storage-api would refuse. A profile photo's key is a
 * fresh `<uuid>.<ext>`, so only its extension reaches the key. Before #2697 the
 * chat key took the raw basename, and this function's squash to
 * `[A-Za-z0-9._-]` was what kept a non-ASCII name uploadable (#2783).
 *
 * Surrounding whitespace is trimmed, because the profile-photo path depends on
 * it. The extension allowlist trims before it looks (`normalizeExtension`), but
 * the avatar route puts the untrimmed extension into the key. So `beach.jpg`
 * with a trailing no-break space would pass every check and mint a key that
 * storage-api refuses.
 */
export function safeBasename(value: string, fallback: string): string {
  const withoutQuery = value.split("?")[0] ?? value;
  const last = (withoutQuery.split("/").pop() ?? "").trim();
  return last.length > 0 && last !== "." ? last : fallback;
}

/** The allowlisted type a picked photo already is, or null when it is none. */
function allowlistedType(
  asset: { uri: string; fileName?: string | null; mimeType?: string },
  kind: UploadKind,
): string | null {
  const filename = safeBasename(asset.fileName ?? asset.uri, "photo.jpg");

  // `asset.mimeType` is optional and, on Android, occasionally a generic
  // `application/octet-stream`, so the extension map gets a say too — it is
  // what `mimeForUploadFile` prefers for exactly this reason.
  const declared =
    asset.mimeType && isAllowedUploadMime(kind, asset.mimeType)
      ? asset.mimeType
      : mimeForUploadFile(kind, {
          name: filename,
          type: asset.mimeType ?? "",
        });

  // Both halves, not just the MIME: `inspectUploadFile` downstream requires an
  // allowlisted extension as well, so accepting on the MIME alone would skip
  // the transcode for a file the gate then refuses anyway — and refuse it with
  // "Chat accepts common images", about an actual JPEG. A `photo.jfif` saved by
  // Chrome (`mimeType: "image/jpeg"`, extension off the list) and an asset with
  // no `fileName` at all both land here; iOS returns a null `fileName` for a
  // limited-permission library pick, which is not a rare path.
  return declared && isAllowedUploadExtension(kind, filename) ? declared : null;
}

/**
 * Resolve the type to declare, transcoding only when nothing allowlisted fits.
 *
 * Exported for its own spec: the branch that decides *not* to transcode is the
 * one protecting GIF animation and PNG transparency, and it is worth pinning
 * separately from the upload plumbing around it.
 */
export async function resolveUploadable(
  asset: {
    uri: string;
    fileName?: string | null;
    mimeType?: string;
    /** The picked photo's pixel size and bytes, when the picker reports them. */
    width?: number;
    height?: number;
    fileSize?: number;
    /** When it was taken, from the picker's EXIF (`capturedAssets`, #7567). */
    takenAt?: CaptureDate | null;
  },
  /**
   * The allowlist the upload is checked against. Chat attachments are
   * `document`; a profile photo is `image` (#732). For a picked photo the two
   * accept the same four image types, but naming the kind keeps the gate and
   * this decision reading from one list.
   */
  kind: UploadKind = "document",
): Promise<{ uri: string; filename: string; contentType: string }> {
  const filename = safeBasename(asset.fileName ?? asset.uri, "photo.jpg");

  const declared = allowlistedType(asset, kind);
  if (declared) {
    // A camera JPEG is the one allowlisted type re-encoded: no transparency
    // or animation to lose, a phone's 12-48 MP original is most of what made
    // an upload slow (see `PHOTO_MAX_EDGE`), and the re-encode drops the EXIF
    // with its GPS position, whatever the photo's size (#6470). Only the
    // capture time is written back (#7567).
    if (declared === "image/jpeg") {
      const encoded = await encodeJpeg(asset);
      return { uri: encoded, filename, contentType: "image/jpeg" };
    }
    return { uri: asset.uri, filename, contentType: declared };
  }

  // Nothing allowlisted matched — HEIC from the iOS library is the case this
  // exists for. Re-encode so the bytes match what we are about to declare,
  // shrunk on the way like any other camera photo.
  return asJpeg(asset, filename);
}

/**
 * Any picked photo re-encoded as a JPEG at most {@link PHOTO_MAX_EDGE} on its
 * long side, renamed to match. HEIC takes this road above; a photo that is
 * read rather than kept as sent (Ask's, #8327) takes it whatever its type,
 * so a tall PNG screenshot is shrunk like a camera photo.
 */
async function asJpeg(
  asset: Parameters<typeof encodeJpeg>[0],
  filename: string,
): Promise<{ uri: string; filename: string; contentType: string }> {
  const jpeg = await encodeJpeg(asset);
  const base = filename.replace(/\.[^.]*$/, "");
  return {
    uri: jpeg,
    filename: `${base.length > 0 ? base : "photo"}.jpg`,
    contentType: "image/jpeg",
  };
}

/** JPEG quality for a re-encoded photo: no visible loss at this size. */
export const PHOTO_JPEG_QUALITY = 0.8;

/**
 * Re-encode a photo as JPEG, its longest edge brought down to
 * {@link PHOTO_MAX_EDGE} when it is larger, at {@link PHOTO_JPEG_QUALITY}.
 * The re-encode keeps no EXIF; the capture time, where the picker reported
 * one, is written back as a minimal block of its own (#7567), so a member who
 * saves the photo gets it filed under the day it was taken. Returns the new
 * file's URI.
 */
async function encodeJpeg(asset: {
  uri: string;
  width?: number;
  height?: number;
  takenAt?: CaptureDate | null;
}): Promise<string> {
  const saved = await withImage(
    asset.uri,
    {
      width: asset.width ?? 0,
      height: asset.height ?? 0,
      edge: PHOTO_MAX_EDGE,
    },
    (image) =>
      image.saveAsync({
        format: SaveFormat.JPEG,
        compress: PHOTO_JPEG_QUALITY,
      }),
  );
  // A photo whose date couldn't be written still sends, as before.
  if (asset.takenAt) await writeCaptureDate(saved.uri, asset.takenAt);
  return saved.uri;
}

/** JPEG quality for a downscaled profile photo: no visible loss at 512px. */
const AVATAR_JPEG_QUALITY = 0.85;

/**
 * Below this many bytes, an avatar already within `AVATAR_MAX_EDGE` goes up as
 * picked, as on web (`apps/web/lib/downscale-image.ts`).
 */
const AVATAR_KEEP_AS_IS_BYTES = 256 * 1024;

/**
 * The picked file as it is, when its type is on the `image` allowlist by both
 * MIME and extension (the test `resolveUploadable` applies before deciding not
 * to transcode); `null` otherwise. Encodes nothing.
 */
function pickedAsAllowlisted(asset: {
  uri: string;
  fileName?: string | null;
  mimeType?: string;
}): { uri: string; filename: string; contentType: string } | null {
  const filename = safeBasename(asset.fileName ?? asset.uri, "photo.jpg");
  const declared =
    asset.mimeType && isAllowedUploadMime("image", asset.mimeType)
      ? asset.mimeType
      : mimeForUploadFile("image", {
          name: filename,
          type: asset.mimeType ?? "",
        });
  return declared && isAllowedUploadExtension("image", filename)
    ? { uri: asset.uri, filename, contentType: declared }
    : null;
}

/**
 * The bytes to upload for a profile photo or chapter logo (#2912): its longest
 * edge at most `AVATAR_MAX_EDGE`, because the stored object is what every
 * 24-112px avatar and crest downloads.
 *
 * - An image already within the bound and small, of an allowlisted type other
 *   than GIF or JPEG (or, for a logo, WebP), goes up as picked: re-encoding it would only cost it
 *   quality. A JPEG is always re-encoded, because the re-encode is what drops
 *   the EXIF location a phone photo carries (#6470).
 * - Anything else is re-encoded, so a GIF keeps one frame and HEIC becomes an
 *   allowlisted type. It is scaled down only, never up. A photo is JPEG. A logo
 *   is PNG when its source may be transparent and JPEG otherwise; PNG and JPEG
 *   are also the two types the pages the API prints can embed a logo as.
 * - The original is kept when the re-encode is no smaller and the original was
 *   already an allowlisted, single-frame image within the bound, never a JPEG.
 */
async function encodeAvatar(
  asset: {
    uri: string;
    fileName?: string | null;
    mimeType?: string;
    width?: number;
    height?: number;
    fileSize?: number;
  },
  avatar: "photo" | "logo",
): Promise<{ uri: string; filename: string; contentType: string }> {
  const original = pickedAsAllowlisted(asset);
  // GIF keeps one frame; JPEG loses its EXIF location (#6470); the pages the
  // API prints take no WebP logo.
  const keepable =
    original !== null &&
    original.contentType !== "image/gif" &&
    original.contentType !== "image/jpeg" &&
    !(avatar === "logo" && original.contentType === "image/webp");

  // The picker can report 0 for either side; the rendered image knows its own.
  let width = asset.width ?? 0;
  let height = asset.height ?? 0;
  if (!width || !height) {
    const measured = await measureImage(asset.uri);
    width = measured.width ?? 0;
    height = measured.height ?? 0;
  }
  const withinBound =
    width > 0 && height > 0 && Math.max(width, height) <= AVATAR_MAX_EDGE;
  if (
    keepable &&
    withinBound &&
    typeof asset.fileSize === "number" &&
    asset.fileSize <= AVATAR_KEEP_AS_IS_BYTES
  ) {
    return original;
  }

  const png =
    avatar === "logo" && maybeSeeThrough(original?.contentType ?? null);
  const saved = await withImage(
    asset.uri,
    { width, height, edge: AVATAR_MAX_EDGE },
    (image) =>
      image.saveAsync(
        png
          ? { format: SaveFormat.PNG }
          : { format: SaveFormat.JPEG, compress: AVATAR_JPEG_QUALITY },
      ),
  );

  if (keepable && withinBound) {
    const [before, after] = await Promise.all([
      byteSizeOf(asset.uri, asset.fileSize),
      byteSizeOf(saved.uri),
    ]);
    if (after >= before) return original;
  }

  const base = safeBasename(asset.fileName ?? asset.uri, "photo").replace(
    /\.[^.]*$/,
    "",
  );
  return {
    uri: saved.uri,
    filename: `${base.length > 0 ? base : "photo"}.${png ? "png" : "jpg"}`,
    contentType: png ? "image/png" : "image/jpeg",
  };
}

/** The byte size of `uri`: `hinted` when the caller has one for these exact bytes, else read from disk. */
export async function byteSizeOf(
  uri: string,
  hinted?: number,
): Promise<number> {
  if (typeof hinted === "number" && Number.isFinite(hinted) && hinted >= 0) {
    return hinted;
  }
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists && typeof info.size === "number" ? info.size : 0;
}

/** What a pick needs from its caller: the gate, the crop, and its words. */
export interface ImagePickOptions {
  /** The allowlist the pick is gated on and transcoded towards. */
  kind: UploadKind;
  /** Square-crop in the picker. Re-encodes, so a GIF keeps one frame. */
  cropSquare?: boolean;
  /**
   * Downscale to `AVATAR_MAX_EDGE` before the upload ({@link encodeAvatar}):
   * a profile photo encodes JPEG, a chapter logo PNG or JPEG.
   */
  avatar?: "photo" | "logo";
  /**
   * Re-encode every pick as a shrunk JPEG, PNG, GIF and WebP too (Ask's
   * photos, #8327): a photo the model reads, where a transparent edge or an
   * animation is worth less than a size the model takes.
   */
  jpeg?: boolean;
  /** The largest it may be, where that isn't the shared upload cap. */
  maxBytes?: number;
  /** The sentences a refusal reads as, in the caller's own words. */
  copy: {
    /** Library access was refused and the prompt can be shown again. */
    askAccess: string;
    /** Refused for good: only the Settings app can grant it now. */
    settingsAccess: string;
    type: string;
    size: string;
  };
}

/** What a pick-and-upload needs from its caller, beyond the bytes. */
export interface ImageUploadOptions extends ImagePickOptions {
  /** Mints the signed URL; the caller holds the mutation and its route. */
  requestUploadUrl: RequestSignedUpload;
}

/** Mints a signed URL for one file; the caller holds the mutation and its route. */
export type RequestSignedUpload = (body: {
  filename: string;
  content_type: string;
  size_bytes: number;
  /** Also mint a URL for a preview copy (chat photos only). */
  with_preview?: boolean;
}) => Promise<unknown>;

/**
 * A photo the member picked that passed the gate, still only on the device:
 * the bytes at `uri` are the ones to PUT, under `contentType`.
 */
export interface PickedImage {
  uri: string;
  filename: string;
  contentType: string;
  byteSize: number;
}

export type ImagePickResult =
  | { status: "cancelled" }
  | { status: "picked"; image: PickedImage }
  | {
      status: "refused";
      reason: string;
      /** The file it was, for a caller that names it in its own words. */
      file?: { name: string; problem: "size" | "type" };
    };

/** The upload finished; the object is in the bucket at `storagePath`. */
export interface UploadedImage {
  storagePath: string;
  filename: string;
  contentType: string;
  byteSize: number;
  /** Where the preview copy landed, when one was asked for and arrived. */
  previewStoragePath?: string;
}

type ImageUploadResult =
  | { status: "cancelled" }
  | { status: "uploaded"; image: UploadedImage }
  /** `retryable` when another try may go through (`canRetryUpload`). */
  | { status: "refused"; reason: string; retryable: boolean };

const UPLOAD_FAILED = "Couldn't upload that photo. Try again in a moment.";

/** A pick that threw: an unguarded native call, read as a sentence. */
const PICK_FAILED = "Couldn't add that photo. Try again in a moment.";

/**
 * A photo or file lost to a native call that threw, in the picker or while its
 * bytes were made ready: recorded with the call's own code, since the member
 * reads one sentence for all of them (#9010). The console line is what the
 * emulator walk's log shows; like the record, it leaves out the error's
 * message, which can hold a file's path.
 */
export function pickFailed(
  error: unknown,
  reason: string = PICK_FAILED,
): { status: "refused"; reason: string } {
  recordUploadFailure(error);
  const name = error instanceof Error ? error.name : typeof error;
  console.warn(`A picked file couldn't be read: ${codeOf(error) ?? name}`);
  return { status: "refused", reason };
}

/**
 * The sentence to show for a failed request.
 *
 * `@repo/hooks` mutations throw the API's error body, a plain object carrying
 * the `statusCode` and a `message`. A definitive refusal's message is the API's
 * reason for a member to read, read by the same `definitiveRefusalMessage` the
 * web composer uses, so one response reads the same on both (#2199). A 429
 * reads as its rate-limit sentence, a wait of a minute. A 5xx's body is
 * framework text ("Internal server error"), and a thrown `Error` is a native
 * networking failure or a parse error in platform jargon; each reads as the
 * generic sentence, which says to try again in a moment.
 */
export function uploadFailureReason(err: unknown): string {
  return definitiveRefusalMessage(err) ?? UPLOAD_FAILED;
}

/** A library asset as the picker hands it back, narrowed to what is read. */
/**
 * A picked asset, its EXIF reduced to the capture time at the pick
 * (`capturedAssets`, #7567): nothing that places the member is held.
 */
type LibraryAsset = DatedAsset<ImagePicker.ImagePickerAsset>;

/**
 * Ask for library access and open the picker. `limit` above 1 turns on
 * multi-select, in the order the member tapped. `opened` is called as the
 * picker goes up, so not for a library that was refused.
 */
async function launchLibrary(
  options: ImagePickOptions,
  limit: number,
  opened?: () => void,
): Promise<
  | { status: "cancelled" }
  | { status: "refused"; reason: string }
  | { status: "picked"; assets: LibraryAsset[] }
> {
  const { copy } = options;
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return {
      status: "refused",
      reason: permission.canAskAgain ? copy.askAccess : copy.settingsAccess,
    };
  }

  opened?.();
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    // Read for the capture time alone, which the upload writes back into its
    // re-encode (#7567); the rest goes at once (`capturedAssets`).
    exif: true,
    // Off for chat: the crop UI is not drawn there, and on Android it silently
    // re-encodes, which would defeat the conditional transcode above. On for a
    // profile photo, which every surface draws in a circle.
    ...(options.cropSquare ? { allowsEditing: true, aspect: [1, 1] } : {}),
    ...(limit > 1
      ? {
          allowsMultipleSelection: true,
          selectionLimit: limit,
          orderedSelection: true,
        }
      : { allowsMultipleSelection: false }),
  });
  if (picked.canceled) return { status: "cancelled" };
  const assets = capturedAssets((picked.assets ?? []).slice(0, limit));
  if (assets.length === 0) return { status: "cancelled" };
  return { status: "picked", assets };
}

/**
 * The camera's refusals (#6464), the same for every caller. `blocked` is
 * refused for good: only the Settings app can turn the camera back on, so the
 * caller offers to open it ({@link offerCameraSettings}).
 */
export const CAMERA_COPY = {
  askAccess: "Frapp needs access to your camera to take a photo.",
  settingsAccess: "Allow camera access for Frapp in Settings to take a photo.",
} as const;

/** Why a shot didn't come back, beyond a cancel. */
type CameraRefusal =
  | { status: "refused"; reason: string }
  /** The camera is off for Frapp in Settings; the OS won't ask again. */
  | { status: "blocked"; reason: string };

/**
 * Ask for the camera and take one photo (#6464). The system camera ends on
 * its own Retake and Use Photo, on iOS and on Android's camera apps, so what
 * comes back is a shot the member already chose to use. `opened` is called as
 * the camera goes up, as {@link launchLibrary}'s is.
 */
async function launchCamera(
  cropSquare = false,
  opened?: () => void,
): Promise<
  | { status: "cancelled" }
  | CameraRefusal
  | { status: "picked"; asset: LibraryAsset }
> {
  // Read before asking: iOS answers a first "Don't Allow" with
  // `canAskAgain: false` straight away, so only a camera that was already off
  // before this tap is sent to Settings. One the member just declined reads
  // as the hint, as a declined library does.
  const before = await ImagePicker.getCameraPermissionsAsync();
  if (!before.granted && !before.canAskAgain) {
    return { status: "blocked", reason: CAMERA_COPY.settingsAccess };
  }
  const permission = before.granted
    ? before
    : await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { status: "refused", reason: CAMERA_COPY.askAccess };
  }
  opened?.();
  const shot = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    // No crop for chat, which draws the photo as taken (on Android a crop
    // re-encodes in the picker). A profile photo is framed square, as the
    // library's pick is, since every surface draws it in a circle.
    ...(cropSquare
      ? { allowsEditing: true, aspect: [1, 1] as [number, number] }
      : { allowsEditing: false }),
    // Read for the capture time alone (#7567); every JPEG upload is
    // re-encoded without the rest (#6470), which `capturedAssets` drops here.
    exif: true,
  });
  if (shot.canceled) return { status: "cancelled" };
  const asset = capturedAssets(shot.assets ?? [])[0];
  return asset ? { status: "picked", asset } : { status: "cancelled" };
}

/**
 * Turn one picked asset into the bytes to PUT: transcode or shrink when
 * `resolveUploadable` says to, then gate type and size. Throws only from the
 * native calls; {@link pickImage} and {@link uploadChatPhoto} guard it.
 */
async function preparePickedAsset(
  asset: LibraryAsset,
  options: ImagePickOptions,
): Promise<
  | { status: "picked"; image: PickedImage }
  | { status: "refused"; reason: string }
> {
  const { kind, copy } = options;
  let uploadable: Awaited<ReturnType<typeof resolveUploadable>>;
  try {
    uploadable = options.avatar
      ? await encodeAvatar(asset, options.avatar)
      : options.jpeg
        ? await asJpeg(
            asset,
            safeBasename(asset.fileName ?? asset.uri, "photo.jpg"),
          )
        : await resolveUploadable(asset, kind);
  } catch (error) {
    // A photo already of an accepted type isn't the wrong type, so it reads as
    // one to try again. One that had to be turned into a JPEG and couldn't be
    // (HEIC on an Android phone that can't read it) needs another type.
    return pickFailed(
      error,
      allowlistedType(asset, kind) ? PICK_FAILED : copy.type,
    );
  }

  // `asset.fileSize` describes what the member picked. If `resolveUploadable`
  // transcoded or shrank it, the bytes about to be PUT are a *different file*
  // (a re-encode can come out larger than the original as well as smaller),
  // so trusting the hint there would gate on the wrong number, declare
  // the wrong `size_bytes`, and record the wrong `byteSize` on every iOS photo.
  const size = await byteSizeOf(
    uploadable.uri,
    uploadable.uri === asset.uri ? asset.fileSize : undefined,
  );

  // Gate before minting, so an oversized or wrong-typed pick costs no request
  // and reads as a sentence rather than a raw storage error.
  const inspected = inspectUploadFile(
    kind,
    {
      name: uploadable.filename,
      type: uploadable.contentType,
      size,
    },
    options.maxBytes,
  );
  if (!inspected.ok) {
    return {
      status: "refused",
      reason: inspected.reason === "size" ? copy.size : copy.type,
    };
  }

  return {
    status: "picked",
    image: {
      uri: uploadable.uri,
      filename: uploadable.filename,
      contentType: inspected.contentType,
      byteSize: size,
    },
  };
}

async function pickImageUnguarded(
  options: ImagePickOptions,
): Promise<ImagePickResult> {
  const launched = await launchLibrary(options, 1);
  if (launched.status !== "picked") return launched;
  return preparePickedAsset(launched.assets[0]!, options);
}

/**
 * Pick one photo from the library and gate it, uploading nothing.
 *
 * Split from the upload for a caller that shows the pick before sending it:
 * s21 (`components/documents/upload-document-sheet.tsx`) lets the member title
 * and file the photo first, and a sheet cancelled at that point must leave no
 * object in the bucket.
 *
 * The contract is that this never throws, so it is enforced in one place.
 * Three awaits can reject for reasons a member can actually hit:
 * `requestMediaLibraryPermissionsAsync` and `launchImageLibraryAsync` (Android
 * rejects a second launch while one is already open), and `getInfoAsync` on
 * an asset the picker could not materialize — a limited-permission iOS library
 * pick, or a provider URI. Guarding each one individually is the version of
 * this that rots: the next await added above inherits nothing. A rejection
 * escaping here would reach a screen's fire-and-forget handler and become an
 * unhandled rejection, which on this platform means no hint and a spinner
 * that simply stops.
 */
export async function pickImage(
  options: ImagePickOptions,
): Promise<ImagePickResult> {
  try {
    return await pickImageUnguarded(options);
  } catch (error) {
    return pickFailed(error);
  }
}

/** What a shot came back with: {@link ImagePickResult}, or the camera off. */
export type ImageTakeResult =
  Exclude<ImagePickResult, { status: "refused" }> | CameraRefusal;

/**
 * Take one photo with the camera and gate it, uploading nothing: the camera's
 * {@link pickImage}, for an album's Add photos (#6464). Re-encoded on the
 * way, so the shot's metadata stays on the phone. Never throws.
 */
export async function takeImage(
  options: ImagePickOptions,
): Promise<ImageTakeResult> {
  try {
    const launched = await launchCamera(options.cropSquare === true);
    if (launched.status !== "picked") return launched;
    return await preparePickedAsset(launched.asset, options);
  } catch (error) {
    return pickFailed(error);
  }
}

/** What a pick of several photos came back with. */
export type ImagesPickResult =
  | { status: "cancelled" }
  /**
   * The photos that passed the gate, in the order they were tapped. `refused`
   * is the first refusal among the rest, when any was turned away, so the
   * caller can say why one is missing.
   */
  | { status: "picked"; images: PickedImage[]; refused: string | null }
  | { status: "refused"; reason: string };

/**
 * Pick up to `limit` photos from the library at once and gate each, uploading
 * nothing: {@link pickImage} for a caller that holds several (a task's
 * photos and its proof, #4635). A photo the gate refuses is left out and its
 * reason handed back beside the rest. Never throws.
 */
export async function pickImages(
  options: ImagePickOptions,
  limit: number,
): Promise<ImagesPickResult> {
  if (limit < 1) return { status: "cancelled" };
  try {
    const launched = await launchLibrary(options, limit);
    if (launched.status !== "picked") return launched;
    const images: PickedImage[] = [];
    let refused: string | null = null;
    for (const asset of launched.assets) {
      const prepared = await preparePickedAsset(asset, options);
      if (prepared.status === "picked") images.push(prepared.image);
      else refused ??= prepared.reason;
    }
    if (images.length === 0) {
      return { status: "refused", reason: refused ?? options.copy.type };
    }
    return { status: "picked", images, refused };
  } catch (error) {
    return pickFailed(error);
  }
}

/** What a link for `image` is asked with, and its preview copy's. */
function signedUploadBody(
  image: PickedImage,
  previewUri: string | null = null,
): Parameters<RequestSignedUpload>[0] {
  return {
    filename: image.filename,
    content_type: image.contentType,
    // Declared so the API's own 25 MB check runs and answers with a
    // readable 400 instead of the bucket's raw one.
    size_bytes: image.byteSize,
    ...(previewUri ? { with_preview: true } : {}),
  };
}

/** What an upload takes beside its image and link. */
interface UploadPickedImageOptions {
  /**
   * A local JPEG to upload beside the image as its preview copy (chat photos,
   * `photo-preview.ts`). Best effort: a preview that fails to upload is left
   * out of the result, and the image is still uploaded.
   */
  previewUri?: string | null;
  /**
   * The sentence a failed PUT reads as. A photo's by default; s21's Files
   * pick passes its own, since "that photo" misnames a PDF.
   */
  failedCopy?: string;
  /** Told how much of the image has gone up, 0 to 1, as it goes. */
  onProgress?: UploadProgress;
  /** Aborted when the image is removed: both PUTs stop where they are. */
  signal?: AbortSignal;
}

/**
 * PUT a picked photo to a freshly minted signed URL. Never throws: a refused
 * mint or a failed PUT comes back as a sentence.
 *
 * One cut off by leaving the app starts over when the member comes back, as
 * their own Try again would (`againOnReturn`).
 */
async function uploadPickedImageUntracked(
  image: PickedImage,
  /** Asked again for a second try: the first may have spent its link. */
  requestUploadUrl: RequestSignedUpload,
  options: UploadPickedImageOptions = {},
): Promise<Exclude<ImageUploadResult, { status: "cancelled" }>> {
  const { failedCopy = UPLOAD_FAILED, onProgress, signal } = options;
  try {
    const uploaded = await againOnReturn(
      () => putPickedImage(image, requestUploadUrl, options),
      {
        worthAnother: canRetryUpload,
        onAgain: () => onProgress?.(0),
        signal,
      },
    );
    return { status: "uploaded", image: uploaded };
  } catch (err) {
    recordUploadFailure(err);
    const retryable = canRetryUpload(err);
    // A PUT the bucket will never take says why; any other failed one reads
    // as this upload's own sentence.
    const refusedFile = !retryable && err instanceof SignedUploadError;
    return {
      status: "refused",
      reason: refusedFile
        ? errorCopy(err)
        : (definitiveRefusalMessage(err) ?? failedCopy),
      retryable,
    };
  }
}

/** One try of {@link uploadPickedImage}. */
async function putPickedImage(
  image: PickedImage,
  requestUploadUrl: RequestSignedUpload,
  { previewUri = null, onProgress, signal }: UploadPickedImageOptions,
): Promise<UploadedImage> {
  const ticket = await requestUploadUrl(signedUploadBody(image, previewUri));
  const { signedUrl, storagePath } = readSignedUpload(ticket);
  const previewTicket = previewUri ? readPreviewUpload(ticket) : null;

  // Both PUTs at once: the preview is a fraction of the original's bytes,
  // so it adds next to nothing to the wait.
  const [, previewOk] = await Promise.all([
    recordUpload(() =>
      putFile(signedUrl, image.uri, image.contentType, {
        onProgress,
        signal,
      }),
    ),
    previewTicket && previewUri
      ? putFile(previewTicket.signedUrl, previewUri, "image/jpeg", {
          signal,
        }).then(
          () => true,
          () => false,
        )
      : false,
  ]);

  return {
    storagePath,
    filename: image.filename,
    contentType: image.contentType,
    byteSize: image.byteSize,
    ...(previewOk && previewTicket
      ? { previewStoragePath: previewTicket.storagePath }
      : {}),
  };
}

/**
 * The mint, the PUT and the preview copy, as one upload. Counted as an upload until it settles, so Restart to update
 * waits for it (`lib/uploads-in-flight.ts`, #7103).
 */
export function uploadPickedImage(
  ...args: Parameters<typeof uploadPickedImageUntracked>
): ReturnType<typeof uploadPickedImageUntracked> {
  return trackUpload(() => uploadPickedImageUntracked(...args));
}

/**
 * The links one file of a batch PUTs to, for {@link uploadPickedImage}, which
 * asks again for a second try: the one asked for with the rest (`batch`) the
 * first time, unless the file waited so long for its turn that it has lapsed,
 * then ones asked for alone (`own`).
 */
export function batchLink(
  batch: Promise<unknown>,
  own: RequestSignedUpload,
): RequestSignedUpload {
  const lapses = batch.then(() => Date.now() + UPLOAD_LINK_LIFE_MS);
  // Heard only once the file's turn comes; one removed first never listens,
  // so its failure is not left unhandled.
  lapses.catch(() => undefined);
  let spent = false;
  return async (body) => {
    if (!spent) {
      spent = true;
      if ((await lapses) > Date.now()) return batch;
    }
    return own(body);
  };
}

/** How much of an upload has gone up, from 0 to 1. */
export type UploadProgress = (sent: number) => void;

/** The phone's copy of the file went before it was sent. */
class UploadFileGoneError extends Error {
  constructor() {
    super("The file to upload has gone.");
    this.name = "UploadFileGoneError";
  }
}

/**
 * PUT the file at `uri` to a signed upload URL. Resolves on a 2xx, and
 * throws a `SignedUploadError` for any other answer, as web's PUT does.
 * `onProgress` is told the share of the bytes sent as they go (the composer's
 * ring, #8179), and `signal` stops the request where it is, so a removed
 * photo leaves no file behind (#8543).
 */
export async function putFile(
  signedUrl: string,
  uri: string,
  contentType: string,
  {
    onProgress,
    signal,
  }: Pick<UploadPickedImageOptions, "onProgress" | "signal"> = {},
): Promise<void> {
  throwIfAborted(signal);
  // `useUploadSignedUrl` in `@repo/hooks` is not reachable from here: it
  // PUTs a DOM `File`, which React Native has no equivalent of for a
  // `file://` URI. `uploadAsync` with BINARY_CONTENT is the same request
  // — raw bytes, one Content-Type header — made from a URI instead.
  const options: FileSystem.FileSystemUploadOptions = {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": contentType },
    // `uploadAsync` defaults to a BACKGROUND session, which on iOS hands
    // the request to the system's background transfer daemon: it is built
    // to survive the app being suspended, not to be quick, and it added
    // seconds to every upload while the member watched. The trade: a
    // foreground task stops if the app is suspended mid-PUT, and
    // `uploadPickedImage` starts it over when the member is back. With
    // photos shrunk first (`PHOTO_MAX_EDGE`) a PUT is a second or two.
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
  };
  const task = FileSystem.createUploadTask(signedUrl, uri, options, (data) => {
    if (data.totalBytesExpectedToSend > 0) {
      onProgress?.(data.totalBytesSent / data.totalBytesExpectedToSend);
    }
  });
  const stop = () => void task.cancelAsync().catch(() => undefined);
  signal?.addEventListener("abort", stop, { once: true });
  const response = await abortable(task.uploadAsync(), signal)
    .catch(async (error: unknown) => {
      if (signal?.aborted) throw error;
      // A file that has gone fails with the same code as a lost connection,
      // and that is a fault of ours to hear of.
      const file = await FileSystem.getInfoAsync(uri).catch(() => null);
      throw file?.exists === false ? new UploadFileGoneError() : error;
    })
    .finally(() => signal?.removeEventListener("abort", stop));
  // No answer at all, without an error either: the phone dropped the request.
  if (!response) {
    throw Object.assign(new Error("The upload got no answer."), {
      failure: "network",
    });
  }
  if (response.status < 200 || response.status >= 300) {
    throw new SignedUploadError(
      storageRefusalStatus(response.status, response.body),
      UPLOAD_REJECTED_COPY,
    );
  }
}

/** How a pick, upload and confirm ended. */
export type ConfirmedImageResult =
  | { status: "cancelled" }
  | { status: "updated" }
  | { status: "refused"; reason: string };

/**
 * {@link pickImage}, {@link uploadPickedImage}, then `confirm` the uploaded
 * path: the whole flow for an image that replaces one thing, the profile photo
 * (`lib/more/profile-photo.ts`) and the chapter logo
 * (`lib/onboarding/chapter-wizard/chapter-logo.ts`). Never rejects; a refused
 * confirm reads as `uploadFailureReason`'s sentence.
 */
export async function pickUploadAndConfirmImage(
  options: ImageUploadOptions & {
    confirm: (storagePath: string) => Promise<unknown>;
    /** Where the photo comes from: the library (the default) or the camera. */
    source?: "library" | "camera";
  },
): Promise<ConfirmedImageResult> {
  const { confirm, source = "library", ...upload } = options;
  const picked =
    source === "camera" ? await takeImage(upload) : await pickImage(upload);
  // A camera that is off for Frapp is refused in its own words, which name
  // Settings: the caller says it like any other refusal.
  if (picked.status === "blocked") {
    return { status: "refused", reason: picked.reason };
  }
  if (picked.status !== "picked") return picked;
  // The upload and its confirm count as one, so Restart to update waits
  // for the confirm too (#7103).
  return trackUpload(async () => {
    const result = await uploadPickedImage(
      picked.image,
      upload.requestUploadUrl,
    );
    if (result.status !== "uploaded") return result;
    try {
      await confirm(result.image.storagePath);
      return { status: "updated" };
    } catch (err) {
      return { status: "refused", reason: uploadFailureReason(err) };
    }
  });
}

/** The most photos one chat pick stages: one message's limit, as on web. */
export const CHAT_PHOTO_LIMIT = CHAT_FILE_LIMIT;

const CHAT_COPY: ImagePickOptions["copy"] = {
  askAccess: "Frapp needs access to your photos to send one.",
  settingsAccess: "Allow photo access for Frapp in Settings to send a photo.",
  type: TYPE_REFUSAL,
  size: SIZE_REFUSAL,
};

/**
 * A photo the member picked for chat, still only on the device.
 *
 * `previewUri` is the picker's own file, which the composer and the
 * sender's own message draw at once. Nothing is transcoded, shrunk or
 * uploaded yet: that is {@link uploadChatPhoto}, run in the background so
 * the composer shows the picture the moment the picker closes.
 */
export interface PickedChatPhoto {
  previewUri: string;
  width: number | null;
  height: number | null;
  /** The picker's asset, handed back to {@link uploadChatPhoto}. */
  asset: LibraryAsset;
}

export type ChatPhotoPickResult =
  | { status: "cancelled" }
  | { status: "picked"; photos: PickedChatPhoto[] }
  | { status: "refused"; reason: string };

/**
 * Open the library for up to `limit` photos. Never throws. Uploads nothing:
 * a photo removed from the composer before its upload starts costs no request.
 */
export function pickChatPhotos(
  limit: number = CHAT_PHOTO_LIMIT,
  opened?: () => void,
): Promise<ChatPhotoPickResult> {
  return pickPhotos({ kind: "document", copy: CHAT_COPY }, limit, opened);
}

/**
 * Open the library for up to `limit` photos and hand them back as the picker
 * left them, so a box can draw them the moment it closes; the transcode,
 * shrink and gate wait for {@link preparePickedPhoto}, run with the upload.
 * `options.copy` words a refused library, and `opened` is called as the
 * picker goes up. Never throws.
 */
export async function pickPhotos(
  options: ImagePickOptions,
  limit: number,
  opened?: () => void,
): Promise<ChatPhotoPickResult> {
  if (limit < 1) return { status: "cancelled" };
  try {
    const launched = await launchLibrary(options, limit, opened);
    if (launched.status !== "picked") return launched;
    return {
      status: "picked",
      photos: launched.assets.map((asset) => chatPhotoOf(asset)),
    };
  } catch (error) {
    return pickFailed(error);
  }
}

/**
 * The bytes to upload for a photo picked with {@link pickPhotos} or
 * {@link takeChatPhoto}: transcoded or shrunk as `options` says, then gated.
 * Never throws: a failure is a sentence.
 */
export async function preparePickedPhoto(
  photo: PickedChatPhoto,
  options: ImagePickOptions,
): Promise<
  | { status: "picked"; image: PickedImage }
  | { status: "refused"; reason: string }
> {
  try {
    return await preparePickedAsset(photo.asset, options);
  } catch (error) {
    return pickFailed(error);
  }
}

/** What a chat shot came back with: a pick of one, or the camera off. */
export type ChatPhotoTakeResult =
  Exclude<ChatPhotoPickResult, { status: "refused" }> | CameraRefusal;

function chatPhotoOf(asset: LibraryAsset): PickedChatPhoto {
  return {
    previewUri: asset.uri,
    width: asset.width > 0 ? asset.width : null,
    height: asset.height > 0 ? asset.height : null,
    asset,
  };
}

/**
 * Take one photo with the camera for the composer (#6464): the
 * camera's {@link pickChatPhotos}. Uploads nothing; never throws.
 */
export async function takeChatPhoto(
  opened?: () => void,
): Promise<ChatPhotoTakeResult> {
  try {
    const launched = await launchCamera(false, opened);
    if (launched.status !== "picked") return launched;
    return { status: "picked", photos: [chatPhotoOf(launched.asset)] };
  } catch (error) {
    return pickFailed(error);
  }
}

/**
 * Where the phone notes that chat's camera is open, and for which channel, so
 * a shot Android strands by closing Frapp behind the camera (low memory, or
 * "Don't keep activities") goes back to that channel's composer and nowhere else.
 * The picker's pending slot is one for the whole app: a stranded album, task
 * or profile pick lands there too, and without this note it would be taken
 * for chat's. Kept in storage because the process that wrote it is gone.
 */
const CAMERA_OPEN_KEY = "frapp.mobile.chat-camera-open";
/** A note older than this is a crash, not a camera still being used. */
const CAMERA_OPEN_TTL_MS = 30 * 60 * 1000;

type CameraNoteStorage = Pick<
  typeof AsyncStorage,
  "getItem" | "setItem" | "removeItem"
>;

async function noteCameraOpen(
  channelId: string,
  storage: CameraNoteStorage,
): Promise<void> {
  try {
    await storage.setItem(
      CAMERA_OPEN_KEY,
      JSON.stringify({ channelId, at: Date.now() }),
    );
  } catch {
    // Without the note a stranded shot is simply not recovered.
  }
}

async function clearCameraNote(storage: CameraNoteStorage): Promise<void> {
  try {
    await storage.removeItem(CAMERA_OPEN_KEY);
  } catch {
    // A stale note expires on its own (`CAMERA_OPEN_TTL_MS`).
  }
}

/**
 * Take one photo for `channelId`'s composer: {@link takeChatPhoto}, noting the
 * channel while the camera is up so {@link recoverChatPhotos} can return a
 * shot Android stranded to it.
 */
export async function takeChatPhotoFor(
  channelId: string,
  opened?: () => void,
  storage: CameraNoteStorage = AsyncStorage,
): Promise<ChatPhotoTakeResult> {
  await noteCameraOpen(channelId, storage);
  try {
    return await takeChatPhoto(opened);
  } finally {
    await clearCameraNote(storage);
  }
}

/**
 * The shot chat's camera left behind for `channelId` when Android closed
 * Frapp behind it, or `null`: always on iOS, when chat's camera wasn't open
 * for this channel, and on any error. The note is read first, so a stranded
 * pick from anywhere else in the app is never taken, and a note for another
 * channel waits for that channel. Marked as a camera shot, so the upload
 * re-encodes it and no EXIF leaves the phone.
 */
export async function recoverChatPhotos(
  channelId: string,
  storage: CameraNoteStorage = AsyncStorage,
): Promise<PickedChatPhoto[] | null> {
  try {
    const raw = await storage.getItem(CAMERA_OPEN_KEY);
    if (raw === null) return null;
    const note = JSON.parse(raw) as { channelId?: unknown; at?: unknown };
    const fresh =
      typeof note.at === "number" && Date.now() - note.at < CAMERA_OPEN_TTL_MS;
    if (!fresh) {
      await clearCameraNote(storage);
      return null;
    }
    if (note.channelId !== channelId) return null;
    await clearCameraNote(storage);
    const pending = await ImagePicker.getPendingResultAsync();
    if (!pending || !("canceled" in pending) || pending.canceled) return null;
    const asset = (pending.assets ?? []).find(
      (candidate) => candidate.type !== "video",
    );
    return asset ? [chatPhotoOf(capturedAssets([asset])[0]!)] : null;
  } catch {
    return null;
  }
}

/** A chat photo ready to go up: the bytes, and what readers draw first. */
type PreparedChatPhoto = {
  status: "ready";
  image: PickedImage;
  described: Awaited<ReturnType<typeof describeChatPhoto>>;
};

/**
 * Prepare one picked photo (transcode or shrink, then gate) and describe the
 * bytes it will send. Never throws: a failure is a sentence for its tile.
 */
async function prepareChatPhoto(
  photo: PickedChatPhoto,
): Promise<
  PreparedChatPhoto | { status: "refused"; reason: string; retryable: boolean }
> {
  const prepared = await preparePickedPhoto(photo, {
    kind: "document",
    copy: CHAT_COPY,
  });
  if (prepared.status !== "picked") {
    // The gate turns the same photo away every time; a native call that
    // threw may not throw again.
    return { ...prepared, retryable: prepared.reason === PICK_FAILED };
  }
  // Size, placeholder and preview copy, from the exact bytes being uploaded
  // (after any shrink or transcode). Never throws; anything it could not make
  // is simply not sent, and readers fall back to the original.
  const described = await describeChatPhoto(
    prepared.image.uri,
    prepared.image.contentType,
  );
  return { status: "ready", image: prepared.image, described };
}

/** What a prepared photo's link is asked with. */
function chatPhotoUploadBody(prepared: PreparedChatPhoto) {
  return signedUploadBody(prepared.image, prepared.described.previewUri);
}

/**
 * PUT a prepared photo with the link `ticket` brings, returning the claim a
 * send carries. Never throws: every failure is a sentence for its tile.
 */
async function sendChatPhoto(
  prepared: PreparedChatPhoto,
  ticket: RequestSignedUpload,
  /** Told how much of the photo has gone up, 0 to 1, for its ring. */
  onProgress?: UploadProgress,
  signal?: AbortSignal,
): Promise<AttachmentPickResult> {
  const { described } = prepared;
  const result = await uploadPickedImage(prepared.image, ticket, {
    previewUri: described.previewUri,
    onProgress,
    signal,
  });
  // Removed while it waited or went up: nothing failed.
  if (signal?.aborted) return { status: "cancelled" };
  if (result.status !== "uploaded") return result;
  return {
    status: "attached",
    attachment: {
      ...result.image,
      width: described.width,
      height: described.height,
      thumbhash: described.thumbhash,
    },
  };
}

/**
 * One picked photo on its own (a retry): prepare it, ask for its link as a
 * list of one, and PUT it. Never throws: every failure is a sentence for the
 * photo's tile. A whole pick asks once for all its links (`composer-attach`).
 */
export async function uploadChatPhoto(
  channelId: string,
  photo: PickedChatPhoto,
  requestUploadUrls: RequestUploadUrls,
  /** Told how much of the photo has gone up, 0 to 1, for its ring. */
  onProgress?: UploadProgress,
  /**
   * `forThread` when uploading for a thread reply; `signal` aborts when the
   * photo is removed, which stops its link's wait and its PUT.
   */
  options?: { forThread?: boolean; signal?: AbortSignal },
): Promise<AttachmentPickResult> {
  const prepared = await prepareChatPhoto(photo);
  if (prepared.status !== "ready") return prepared;
  return sendChatPhoto(
    prepared,
    (body) => chatUploadLink(requestUploadUrls, channelId, body, options),
    onProgress,
    options?.signal,
  );
}

/**
 * A pick's uploads, one per photo for its tile to run when its turn comes.
 * The photos are prepared one at a time as soon as the pick lands, and their
 * links asked for in one request once the last is ready (Paul, 2026-12-21,
 * #8530: the link route allows ten requests a minute, and a message holds
 * ten photos). That runs outside the box's upload slots, which only the PUTs
 * wait for, so a photo still waiting for a slot can't hold up the pick's
 * request; one at a time also keeps a ten-photo pick to one full-size photo
 * in memory. A photo's second run (a retry) asks for a link of its own, since
 * the pick's may have been spent on the try that failed. Never rejects.
 *
 * With no signal the request waits for it (`net`), as the uploads do in
 * `staged-photos.ts`, so photos picked then go up by themselves.
 */
export function uploadChatPick(
  channelId: string,
  picked: readonly PickedChatPhoto[],
  requestUploadUrls: RequestUploadUrls,
  options: {
    net: NetworkState;
    forThread?: boolean;
    /**
     * One per photo, aborted when that photo is removed: a photo removed
     * before its turn drops out of the pick's request, and the request is
     * never sent (or is stopped) once every photo is gone.
     */
    removed?: readonly AbortSignal[];
  },
): Array<
  (
    onProgress: UploadProgress | undefined,
    signal: AbortSignal,
  ) => Promise<AttachmentPickResult>
> {
  const forThread = options.forThread === true;
  // One request for every photo, so cut off it would fail them all, the ones
  // still waiting for a slot included.
  const pick = chatPickLinks(picked.length, channelId, forThread, (request) => {
    const retries = { worthAnother: canRetryUpload, signal: request.signal };
    return onceOnline(
      options.net,
      () => againOnReturn(() => requestUploadUrls(request), retries),
      retries,
    );
  });
  let before: Promise<unknown> = Promise.resolve();
  return picked.map((photo, index) => {
    const prepared = before.then(() => prepareChatPhoto(photo));
    before = prepared;
    const ticket = prepared.then((ready) => {
      if (ready.status === "ready") {
        return pick.mint(
          index,
          chatPhotoUploadBody(ready),
          options.removed?.[index],
        );
      }
      pick.drop(index);
      return null;
    });
    const link = batchLink(ticket, (body) =>
      chatUploadLink(requestUploadUrls, channelId, body, {
        forThread,
        signal: options.removed?.[index],
      }),
    );
    let first = true;
    return async (onProgress, signal) => {
      if (!first) {
        return uploadChatPhoto(
          channelId,
          photo,
          requestUploadUrls,
          onProgress,
          {
            forThread,
            signal,
          },
        );
      }
      first = false;
      const ready = await prepared;
      if (ready.status !== "ready") return ready;
      return sendChatPhoto(
        ready,
        (body) => abortable(link(body), signal),
        onProgress,
        signal,
      );
    };
  });
}
