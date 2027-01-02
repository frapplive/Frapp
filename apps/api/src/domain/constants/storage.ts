import { posix } from 'node:path';
import { isUnsafeStoragePath } from '../utils/storage-path';

/**
 * Profile-photo storage layout, shared by the upload path
 * (UserService.requestAvatarUploadUrl) and the account-deletion purge
 * (AccountDeletionService). Keeping bucket + folder shape in one place is
 * load-bearing: the purge treats an empty folder as success, so a layout
 * change made in only one of the two services would silently orphan PII.
 */
export const PROFILES_BUCKET = 'profiles';

/** Folder holding a user's profile photos within one chapter (no trailing slash). */
export function profileFolderPrefix(chapterId: string, userId: string): string {
  return `chapters/${chapterId}/profiles/${userId}`;
}

/** Exactly `chapters/<chapter>/profiles/<user>/<file>`, one segment each. */
const PROFILE_PHOTO_PATH =
  /^chapters\/([^/\\]+)\/profiles\/([^/\\]+)\/([^/\\]+)$/;

/**
 * The owner of a bare profile-photo storage path, or null when `value` is not
 * one: a URL, a nested path, or a path with a dot segment.
 *
 * This is the shape `users.avatar_url` holds once a member confirms an upload
 * (`UserService.confirmAvatarUpload`), and the only shape the read path signs.
 * The two purges (`AccountDeletionService.avatarUrlFolder`,
 * `MemberService.remove`) parse more loosely on purpose, because they must also
 * find the folder inside a legacy URL; signing must not.
 */
export function parseProfilePhotoPath(
  value: string,
): { chapterId: string; userId: string; folder: string } | null {
  const match = PROFILE_PHOTO_PATH.exec(value);
  if (!match || isUnsafeStoragePath(value)) return null;
  const [, chapterId, userId] = match;
  return {
    chapterId,
    userId,
    folder: profileFolderPrefix(chapterId, userId),
  };
}

/**
 * `value` when it is a profile-photo path in `userId`'s own folder, else null.
 *
 * The one ownership rule for a stored `users.avatar_url`: what the read path
 * signs (`ProfilePhotoUrlService`) and what a photo change may delete
 * (`UserService`). Any other value, a URL included, could only have been
 * written through the free-text `PATCH /v1/users/me` that #2519 closed.
 */
export function ownProfilePhotoPath(
  value: string | null | undefined,
  userId: string,
): string | null {
  if (!value) return null;
  return parseProfilePhotoPath(value)?.userId === userId ? value : null;
}

/**
 * Generated-report storage layout, shared by the export path
 * (ReportExportService) and the two purges that reap it — the scheduled
 * retention sweep and the account-deletion sweep (ReportRetentionService).
 *
 * Here for the same reason as the profiles pair above, and the stakes are
 * higher: roster exports embed member names, emails, roles, and join dates
 * (`report-columns.ts` ROSTER_COLUMNS), and both purges treat an empty folder
 * as success. A layout change made in the writer alone would leave the purges
 * sweeping a prefix nothing writes to, reporting success over surviving PII.
 */
export const REPORTS_BUCKET = 'reports';

/**
 * Folder whose sub-folders are the chapters that hold generated reports.
 *
 * The retention sweep enumerates its children rather than reading chapter ids
 * from the database. Storage folders are virtual — one exists exactly while an
 * object lives beneath it — so this yields the chapters that actually have
 * exports, and drops each back out once its prefix is swept empty. Two things
 * fall out of that: the sweep costs one listing per *exporting* chapter rather
 * than per chapter in the product, and a prefix whose `chapters` row was
 * deleted still gets reaped instead of being stranded with nothing left to
 * name it.
 */
export const REPORTS_ROOT_PREFIX = 'chapters';

/** Folder holding one chapter's generated reports (no trailing slash). */
export function reportsFolderPrefix(chapterId: string): string {
  return `${REPORTS_ROOT_PREFIX}/${chapterId}/reports`;
}

/**
 * The `chat-archive` bucket (migration `20260823124000`): the photos, files and
 * avatars of messages a chapter brought over from Discord, private with no
 * storage RLS policies like every other bucket here. Read only: the import
 * that filled it, at `chapters/{chapter}/chat-archive/imports/{import}/media/`,
 * was removed on 2026-12-22 (#8715), and its messages stay.
 */
export const CHAT_ARCHIVE_BUCKET = 'chat-archive';

/**
 * Matches each character a storage key segment may not keep. What it may keep
 * is storage-api's own `VALID_OBJECT_KEY` set,
 * `[A-Za-z0-9_/!.*'() &$=@;:+,?-]` (`supabase/storage`
 * `src/storage/limits.ts`), minus `/`, which would add a folder, and `?`,
 * which `@supabase/storage-js` puts into the request URL unencoded, so the key
 * would be cut at it.
 */
const UNSAFE_OBJECT_KEY_CHAR = /[^A-Za-z0-9_!.*'() &$=@;:+,-]/g;

/**
 * The same set, as a whole-segment test, minus a trailing space. A key's last
 * segment ends the request URL, and the URL parser strips trailing spaces, so
 * `{path} ` would sign `{path}` while comparing unequal to it.
 * `safeObjectFilename` drops a trailing space, so no minted key ends in one.
 */
const OBJECT_KEY_SEGMENT =
  /^[A-Za-z0-9_!.*'() &$=@;:+,-]*[A-Za-z0-9_!.*'()&$=@;:+,-]$/;

/**
 * True when `segment` is one a minted key can hold: non-empty, made only of
 * the characters `safeObjectFilename` keeps, and not ending in a space.
 *
 * A confirm route checks the client's path with this as well as
 * `assertSafeStoragePath`, because the traversal guard lets `?`, `#`, `%`
 * and a trailing space through. storage-js puts the key into the request URL
 * unencoded, so `{path}?x`, `{path}#x`, `{path} ` or a percent-encoded
 * spelling names the same object as `{path}` while comparing unequal to it as
 * a string, and anything keyed on the string (a unique index, a filed-row
 * lookup) would treat it as a new one (#3399).
 */
export function isObjectKeySegment(segment: string): boolean {
  return OBJECT_KEY_SEGMENT.test(segment);
}

/**
 * The last segment of a storage key built from a client-supplied filename.
 *
 * Every upload-URL route that puts the member's filename into the key
 * (documents, backwork, chat attachments, service proof) goes through
 * this, because a raw name breaks the upload in ways the traversal guard does
 * not catch. storage-js interpolates the key into the request URL unencoded,
 * and against storage-api:
 *
 * - `Résumé.pdf` (anything non-ASCII) mints, then the browser's PUT is refused
 *   with `Invalid key`.
 * - `Q1 50% growth.pdf` fails at the mint (a raw `%` is malformed
 *   percent-encoding), which `SupabaseStorageService.getSignedUploadUrl` turns
 *   into a 500.
 * - `Rush #3.pdf` and `q?.pdf` succeed, but the object lands under a key cut
 *   at the `#` or `?` (`Rush `, `q`) while the API confirms the uncut path, so
 *   the row points at nothing.
 *
 * - `bylaws.pdf ` (a trailing space, which the extension check trims away)
 *   lands at `bylaws.pdf`, because the URL parser strips a trailing space,
 *   while the row keeps the space, so delete, which sends the key in a JSON
 *   body, removes nothing.
 *
 * `posix.basename` drops any `/`-separated directory part; then each character
 * `UNSAFE_OBJECT_KEY_CHAR` matches becomes `_`, one for one (a backslash
 * included), and trailing spaces are dropped.
 *
 * **The squash is deliberately no wider than that.** A name storage-api
 * already accepted (`Meeting notes (final).pdf`, `Bob's, A&B.pdf`) comes out
 * unchanged, because the key's last segment is also the name a member's
 * download is saved under: chat signs with `download: true`, which sends
 * `Content-Disposition: attachment` with no filename, so the browser takes the
 * URL's last segment, and documents and backwork name it with `downloadAs`
 * set to that same segment (`storedFilename`).
 * Squashing spaces or parentheses would rename every such file on disk. The
 * stored display name (a document's `title`, a chat attachment's `filename`)
 * is untouched either way. (Profile photos no longer use this: their key is a
 * server-minted uuid, `UserService.requestAvatarUploadUrl`.)
 *
 * A `.` or `..` result is left for `assertSafeStoragePath` to refuse, and every
 * caller's extension allowlist rejects those first anyway. Only new keys are
 * built this way: an existing row keeps the key it was confirmed with.
 */
export function safeObjectFilename(filename: string): string {
  return posix
    .basename(filename)
    .replace(UNSAFE_OBJECT_KEY_CHAR, '_')
    .replace(/ +$/, '');
}

/**
 * The filename a saved copy takes: the last segment of the storage key, which
 * the upload mint already made safe (`safeObjectFilename`). Documents and
 * backwork pass it as `downloadAs` on the links that force a download.
 */
export function storedFilename(storagePath: string): string {
  return storagePath.slice(storagePath.lastIndexOf('/') + 1);
}

/**
 * The folder a channel's uploads go in: its chapter's (a council's, for one of
 * its channels). Two people at different chapters have a folder outside every
 * chapter's, so a chapter that is deleted takes none of the other one's files.
 */
export function chatFolder(channel: {
  id: string;
  chapter_id: string | null;
}): string {
  return channel.chapter_id === null
    ? `shared/${channel.id}/`
    : `chapters/${channel.chapter_id}/chat/${channel.id}/`;
}

/**
 * Where a chat photo's preview copy lives: `preview/preview.jpg` inside the
 * folder the original's upload URL minted ({@link chatFolder} and an id).
 * Photos' album uploads (#6263) keep theirs at the same place in their own
 * folder, so one client preview step serves both.
 *
 * One function for the mint, the claim check and the purge, so a preview is
 * bound to exactly one original. A key the mint builds is that folder plus one
 * segment (`safeObjectFilename` strips every `/`), so it never lands here. A
 * claim's `storage_path` is checked only against the channel prefix, though,
 * so a row can still name this path as its original; that is why the purge
 * asks `findSharedObjects` (which checks both columns) before deleting one.
 */
export function chatPreviewPathFor(storagePath: string): string {
  return `${posix.dirname(storagePath)}/preview/preview.jpg`;
}

/** The one content type a chat preview copy is uploaded as. */
export const CHAT_PREVIEW_CONTENT_TYPE = 'image/jpeg';

/**
 * Photos' album uploads (#6263), under `chapters/{chapterId}/photos/` with a
 * preview copy beside each (`chatPreviewPathFor`). Private; every read and
 * write is an API-signed URL, and the bucket pins image types and the size
 * cap (migration `20261129223009_photo_albums.sql`). A photo pulled from chat
 * stays chat's object and is never copied here.
 */
export const PHOTOS_BUCKET = 'photos';

/**
 * Chapter Documents' private bucket (`chapters/{chapterId}/documents/`), which
 * also holds a meeting's uploaded minutes (`minutesFilePrefix`). Every read
 * and write is an API-signed URL.
 */
export const DOCUMENTS_BUCKET = 'documents';

/**
 * Where the PDF copy of a Word, Excel or PowerPoint document is kept once
 * someone has opened it (#3889), in a folder beside the file; a backwork
 * draft's is kept the same way. No Documents or backwork confirm can claim it:
 * a minted path is that folder plus one segment. The copy needs no record of its own, because a file's bytes never change at its
 * path: a new version, from a member or from Drive, is stored at a new one.
 */
export function documentPreviewPath(storagePath: string): string {
  return `${posix.dirname(storagePath)}/preview/${posix.basename(storagePath)}.pdf`;
}

/**
 * Everything stored for one document's or backwork file: what to delete with it. The copy
 * is named whether or not there is one, since removing a missing object is no
 * error.
 */
export function documentObjectPaths(storagePath: string): string[] {
  return [storagePath, documentPreviewPath(storagePath)];
}

/**
 * Where a meeting's uploaded minutes are stored (#6313, no trailing slash):
 * `{prefix}/{upload id}/{file}`. One function for the upload, its check, and
 * the deletes when the file is replaced or removed or its minutes deleted.
 * Kept apart from `chapters/{chapterId}/documents/`, so a Documents confirm
 * can never claim one.
 */
export function minutesFilePrefix(
  chapterId: string,
  meetingId: string,
): string {
  // Lowercased, as the task-photo and service-proof prefixes are: a route's
  // uuid check is case-blind but storage keys are exact-case, so an
  // uppercase id would file where every later cleanup can't see.
  return `chapters/${chapterId.toLowerCase()}/minutes/${meetingId.toLowerCase()}`;
}

/**
 * Chat link preview images (#4806): the image of a page a member linked,
 * copied by the preview sweep so no member's client loads it from the site.
 * In the private `chat` bucket, signed per read as an attachment is, but
 * under a prefix of their own beside the channel's attachment prefix
 * (`chapters/<chapter>/chat/<channel>/`), which a member's attachment claim
 * is held to: no member can attach, and so delete, one. Each read writes a
 * fresh key, so a late read can never overwrite or delete a newer one.
 */
export const LINK_PREVIEW_BUCKET = 'chat';

export function linkPreviewImagePath(
  chapterId: string,
  channelId: string,
  messageId: string,
  nonce: string,
): string {
  return `chapters/${chapterId}/link-previews/${channelId}/${messageId}-${nonce}`;
}
