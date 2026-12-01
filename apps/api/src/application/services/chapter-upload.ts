import { BadRequestException } from '@nestjs/common';
import {
  isAllowedUploadExtension,
  isAllowedUploadMime,
  isWithinUploadSizeLimit,
  MAX_UPLOAD_LABEL,
  type UploadKind,
} from '@repo/validation';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  isObjectKeySegment,
  safeObjectFilename,
} from '#domain/constants/storage';
import { isUnsafeStoragePath } from '#domain/utils/storage-path';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';

/**
 * The upload-first proof flow service hours introduced
 * (`spec/behavior/service-hours.md` § Logging) and task photos reuse (#4565):
 * the client asks for a signed upload URL under a server-minted, chapter-bound
 * prefix, PUTs the bytes, then sends the returned storage path on its write,
 * which re-checks the path here before persisting it. Documents, Backwork and
 * chat attachments mint their upload URLs here too, and the profile photo
 * runs the same request check before minting its own key (#4645). Backwork's
 * confirm and page check re-check the path with `claimUploadedPathUnder`
 * (`spec/behavior/backwork.md` § Storage). One copy, so a fix to either half
 * reaches every feature that uses it.
 */

/**
 * Refuse an upload request whose file the kind doesn't allow, before any URL
 * is minted. This gates issuance only: a signed upload URL can't pin a content
 * type, so the bucket's own `allowed_mime_types` / `file_size_limit` are what
 * hold on the upload itself.
 */
export function assertUploadRequestAllowed(
  kind: UploadKind,
  input: { filename: string; contentType: string; sizeBytes?: number },
  options: UploadRequestLimits = {},
): void {
  const ext = input.filename.includes('.')
    ? input.filename.slice(input.filename.lastIndexOf('.')).toLowerCase()
    : '';
  if (!isAllowedUploadExtension(kind, ext)) {
    throw new BadRequestException(
      options.nameRefusedExtension
        ? `File extension "${ext}" is not allowed`
        : 'File extension is not allowed',
    );
  }
  if (!isAllowedUploadMime(kind, input.contentType)) {
    throw new BadRequestException(
      `Content type "${input.contentType}" is not allowed`,
    );
  }
  if (
    input.sizeBytes !== undefined &&
    !isWithinUploadSizeLimit(input.sizeBytes, options.limit?.bytes)
  ) {
    throw new BadRequestException(
      `File exceeds the ${options.limit?.label ?? MAX_UPLOAD_LABEL} upload limit`,
    );
  }
}

/**
 * A feature whose files run larger than the shared cap (Backwork's past
 * exams) passes its own limit and the label its 400 names; one that has
 * always told the member which extension it refused keeps doing so.
 */
export interface UploadRequestLimits {
  /** A cap and the label its 400 names, together so they can't disagree. */
  limit?: { bytes: number; label: string };
  nameRefusedExtension?: boolean;
}

/**
 * One member's folder under a chapter feature's `prefix` (trailing slash
 * included on both): `{prefix}{user}/`. A feature mints a member's uploads
 * here and its write accepts a path only from the caller's own folder, so a
 * member who learns another member's uploaded but unsaved path can't attach
 * it (#4550 service proofs, #6337 task photos). Lowercased because storage
 * prefix math is exact-case while the guards' uuid checks are not. Reads and
 * deletes stay on the feature prefix, so files saved before a feature moved
 * to member folders keep working.
 */
export function memberUploadPrefix(prefix: string, userId: string): string {
  return `${prefix}${userId.toLowerCase()}/`;
}

/**
 * Mint a fresh object key under `prefix` (trailing slash included) and a
 * signed upload URL for it. The id is generated before the row exists, since
 * the file is uploaded first and attached on the write.
 */
export async function mintChapterUpload(
  storage: IStorageProvider,
  bucket: string,
  prefix: string,
  input: { filename: string; contentType: string },
): Promise<{ signedUrl: string; storagePath: string; uploadId: string }> {
  const { uploadId, storagePath } = chapterUploadKey(prefix, input.filename);
  const signedUrl = await storage.getSignedUploadUrl(
    bucket,
    storagePath,
    input.contentType,
  );
  return { signedUrl, storagePath, uploadId };
}

/**
 * The object key a chapter file is stored under: a fresh id under `prefix`
 * (trailing slash included), then the file's name made safe for a key. Every
 * upload URL above mints through this, and so does a Google Drive copy, which
 * is stored directly rather than through a signed URL.
 */
export function chapterUploadKey(
  prefix: string,
  filename: string,
): { uploadId: string; storagePath: string } {
  const uploadId = crypto.randomUUID();
  return {
    uploadId,
    storagePath: `${prefix}${uploadId}/${safeObjectFilename(filename)}`,
  };
}

/** The id `chapterUploadKey` mints (`crypto.randomUUID()`). */
const MINTED_UPLOAD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The upload id of `path` when it is exactly a key `chapterUploadKey` could
 * mint under `prefix` (trailing slash included): `{prefix}{upload id}/{file}`,
 * one uuid folder and one object-key segment. `null` for anything else, so a
 * confirm can't claim a file beneath it (a photo's preview copy) or beside
 * it. One copy for every confirm that keys on the upload (Photos' albums,
 * a meeting's uploaded minutes), so a hardening reaches both. Run
 * `claimUploadedPathUnder` after it for the object's existence.
 */
export function mintedUploadId(prefix: string, path: string): string | null {
  if (!path.startsWith(prefix)) return null;
  const parts = path.slice(prefix.length).split('/');
  if (parts.length !== 2) return null;
  const [uploadId, file] = parts;
  return MINTED_UPLOAD_ID.test(uploadId) && isObjectKeySegment(file)
    ? uploadId
    : null;
}

/**
 * A client-echoed upload path, checked before it is persisted: it must sit
 * under the chapter's `prefix` (no `.`/`..`/empty segments, which would let a
 * prefix-passing string escape the folder) and must name an object that was
 * actually uploaded — a fabricated key would otherwise hand a reader a link
 * that can never resolve, or another feature's object.
 */
export async function assertUploadedPathUnder(
  storage: IStorageProvider,
  bucket: string,
  prefix: string,
  path: string,
  messages: { outsidePrefix: string; missing: string; field: string },
): Promise<void> {
  const segments = path.split('/');
  if (
    !path.startsWith(prefix) ||
    segments.some(
      (segment) => segment === '' || segment === '.' || segment === '..',
    )
  ) {
    throw new BadRequestException(messages.outsidePrefix);
  }
  // The literal-segment check above misses the percent-encoded and
  // control-character spellings, so run the shared helper too. It runs
  // second so a plainly wrong path keeps its more helpful message.
  if (isUnsafeStoragePath(path)) {
    throw new BadRequestException(
      `${messages.field} must not contain relative path segments`,
    );
  }

  const folder = path.slice(0, path.lastIndexOf('/'));
  const uploaded = await storage.listFiles(bucket, folder);
  if (!uploaded.includes(path)) {
    throw new BadRequestException(messages.missing);
  }
}

/**
 * {@link assertUploadedPathUnder}, then the claimed object's photo metadata
 * removed (#6470, `stripUploadedPhotoMetadata`), for a write about to persist
 * the path. Every feature that claims a member upload under a prefix goes
 * through this, so none of them can persist a photo that still carries the
 * place it was taken.
 */
export async function claimUploadedPathUnder(
  storage: IStorageProvider,
  bucket: string,
  prefix: string,
  path: string,
  messages: { outsidePrefix: string; missing: string; field: string },
): Promise<void> {
  await assertUploadedPathUnder(storage, bucket, prefix, path, messages);
  await stripUploadedPhotoMetadata(storage, bucket, path);
}
