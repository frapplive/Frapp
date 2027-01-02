/**
 * Shared upload MIME / extension allowlists and the size caps: 25 MB for
 * every kind but three exceptions, `archive`, backwork's 100 MB
 * (`MAX_BACKWORK_UPLOAD_BYTES`) and a chat video's 100 MB
 * (`MAX_VIDEO_UPLOAD_BYTES`).
 *
 * One table per kind; MIME types, extensions, the HTML `accept` attribute, and
 * the size bound all derive from it. Application services, web upload pages,
 * and the chat composer import these helpers — they do not keep a second copy.
 *
 * Kinds:
 * - `image` — avatars and chapter logos (jpeg / png / gif / webp)
 * - `proof` — service-hour receipts (images + PDF)
 * - `task_photo` — a task's reference photo and its proof of completion
 *   (#4565): photos only, the same four types as `image`, kept as its own kind
 *   because the `tasks` bucket mirrors it and must not move when avatars do
 * - `document` — chapter files, backwork, and chat attachments (images + PDF +
 *   Office + text/csv)
 * - `video` — a video sent in chat (#3478): mp4, QuickTime and WebM. Chat
 *   takes `document` and `video`; no other surface takes `video`
 *
 * Documents, backwork, and chat share `document` on purpose. The live GIF bug
 * (Documents accepted `image/gif`; the structurally identical Backwork page
 * refused it client-side before the API was called) happened because those two
 * pages kept separate copies of the same list. `DOCUMENT_UPLOAD_SURFACES`
 * names the three callers that must stay on this kind; a regression test
 * pins `image/gif` on it.
 *
 * Legacy Office MIME types (`application/msword`, `application/vnd.ms-excel`,
 * `application/vnd.ms-powerpoint` — `.doc` / `.xls` / `.ppt`) stay on the
 * allowlist. The API and every matching storage bucket already accept them;
 * every web client's map/`accept` had omitted them. Completing the client is
 * the decision — dropping them server-side would reject files the buckets
 * still store and that API callers can already upload.
 *
 * SVG (`image/svg+xml`, `.svg`) is never on these lists. SVGs can embed
 * script; see `frapp-internal/security/file-uploads.mdx`.
 *
 * Bucket policies in `supabase/migrations/*.sql` must keep mirroring these
 * MIME lists (comment cross-references only on shipped migrations). Size is
 * **not** one number, and `supabase/config.toml`'s `[storage] file_size_limit`
 * is not `MAX_UPLOAD_BYTES`: it caps the **local stack** and overrides a higher
 * per-bucket column there. What the hosted projects enforce per object is not
 * measured here, and so is not claimed. See the `archive` kind,
 * `MAX_BACKWORK_UPLOAD_BYTES` and `MAX_VIDEO_UPLOAD_BYTES` below for the
 * three deliberately held off this cap; the per-bucket values are owned by
 * `spec/architecture/README.md` § 7 (Storage).
 *
 * ## What the bucket allowlist actually enforces
 *
 * Canonical statement. Other sites summarise in a sentence and link here
 * rather than repeating the detail — one canonical place per fact, per
 * `docs/internal/DOCUMENTATION_CONVENTIONS.md` § Where a fact lives. Restating
 * it is how a wrong status code reached nine sites in the first place.
 *
 * Measured against the **local** stack (storage-api 1.66.4) on a throwaway
 * bucket with `allowed_mime_types: ["image/png"]`:
 *
 * - A signed-URL PUT declaring a type outside the list is rejected with
 *   **HTTP 400**, carrying the body
 *   `{"statusCode":"415","error":"invalid_mime_type","message":"mime type
 *   text/html is not supported"}`. The `415` is a field *inside that body*,
 *   not the response status — reading it as the status is what put
 *   "answers 415" in nine comments across this repo. Eight are corrected; the
 *   ninth is a shipped migration comment, tracked in #1409.
 * - The list gates the **client-declared `Content-Type` header, never the
 *   bytes**. HTML uploaded while declaring `image/png` is accepted (200) and
 *   stored, and a signed download returns it as `image/png` with the markup
 *   intact.
 *
 * So the allowlist does not keep hostile bytes out of a bucket — it constrains
 * the type they are served as. What stops a browser rendering them is decided
 * per call on the *download* side: `getSignedDownloadUrl`'s `downloadAs`, or
 * `getSignedDownloadUrls`' `forceDownload`, sets `Content-Disposition:
 * attachment`, and the chat attachment path does force it
 * (`ChatAttachmentService.listMessageAttachments`, through `forceDownload`). A
 * URL minted **without** either carried neither that header nor
 * `X-Content-Type-Options: nosniff` in the capture above, so for those the
 * served type is all that is left.
 *
 * Deliberately **not** measured, and so not claimed anywhere: any hosted
 * Supabase environment (this capture is local only, and an edge layer is
 * exactly the sort of thing that adds response headers), and how any given
 * browser actually treats such a response.
 *
 * The application-layer check in each service therefore gates URL *issuance*
 * only. It is a real half of the pair — it turns a rejection into a readable
 * error rather than a failed PUT — but it is not a second enforcement point.
 * See `frapp-internal/security/file-uploads.mdx` and #1230.
 */

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "25 MB";

/**
 * The longest edge, in pixels, a profile photo or chapter logo is downscaled
 * to (#2912). Every client shrinks to it before the PUT, because the stored
 * object is what every 24-112px avatar and crest downloads: the largest render
 * site is web's 112px home crest (a council's since #5946), which needs
 * 336px at 3x, so 512 is sharp with room to spare, at tens of KB instead of a phone photo's megabytes.
 */
export const AVATAR_MAX_EDGE = 512;

/**
 * The longest edge, in pixels, a photo is uploaded at: a chat photo and a
 * photo for an Ask question on the phone, and an Ask photo on web too.
 *
 * A phone photo is 12 to 48 MP. Re-encoded at full size and quality 1.0, as
 * the HEIC transcode used to, it came to 4 MB and more, every byte of it sent
 * before the member saw anything happen. 2560 px is sharper than any screen
 * Frapp draws it on and keeps a photographed page of minutes legible when
 * zoomed, at a few hundred KB. Chat apps send smaller still.
 */
export const PHOTO_MAX_EDGE = 2560;

/**
 * Backwork's own ceiling, the one member-upload surface above
 * `MAX_UPLOAD_BYTES`. Scanned exams run large, and the owner set 100 MB per
 * file, the hosted projects' global storage limit (#3487; 50 MB until
 * 2026-11-06). It is a separate constant rather than a raise of
 * `MAX_UPLOAD_BYTES` for the same reason `archive` is: raising the shared cap
 * would raise it on every member upload. The `backwork` bucket's
 * `file_size_limit` mirrors it
 * (`supabase/migrations/20261106153000_backwork_bucket_100mb.sql`).
 */
export const MAX_BACKWORK_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_BACKWORK_UPLOAD_LABEL = "100 MB";

/**
 * A chat video's ceiling (#3478; updated in #8430, 2026-12-20, Paul: one
 * limit, 100 MB, with no cap on length). The size is its own constant for the
 * reason backwork's is: photos and PDFs in chat stay at `MAX_UPLOAD_BYTES`.
 * The `chat` bucket's `file_size_limit` mirrors it
 * (`supabase/migrations/20261208092804_chat_video.sql`), and since a bucket has
 * one limit, the API holds every other chat file to 25 MB itself, by reading
 * the stored object's size when a message claims it
 * (`ChatAttachmentService.checkStoredFiles`).
 */
export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_LABEL = "100 MB";

/** Largest signed 32-bit integer, matching the Postgres `integer` column. */
const MAX_PG_INTEGER = 2_147_483_647;

/**
 * A video's declared length to keep: any whole number of seconds from 1 up
 * (within the Postgres `integer` range), else `null`. One rule for the API,
 * which stores and stamps it, and for chat-core, which reads the stamp back.
 */
export function keptVideoSeconds(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_PG_INTEGER
    ? value
    : null;
}

/**
 * The backwork zip's caps (owner's rule, 2026-11-05): a zip is offered only
 * once a search or filter has narrowed the library, and holds at most this
 * many files and bytes, so nobody pulls a chapter's whole archive at once.
 * The API refuses more than `MAX_BACKWORK_ZIP_FILES` ids; the browser stops
 * a zip that passes `MAX_BACKWORK_ZIP_BYTES` as it downloads.
 */
export const MAX_BACKWORK_ZIP_FILES = 50;
export const MAX_BACKWORK_ZIP_BYTES = 250 * 1024 * 1024;
export const MAX_BACKWORK_ZIP_LABEL = "250 MB";

/**
 * Most backwork drafts one edit or publish call takes (#5208). A bulk upload
 * batch can run to hundreds of exams; the review table sends a bigger
 * selection in chunks of this size. The API works through a call one draft
 * at a time (a few queries each), so 50 keeps a call well inside the SDK's
 * 20-second write timeout.
 */
export const MAX_BACKWORK_DRAFT_BATCH = 50;

/**
 * The `archive` kind is NOT a member-upload surface.
 *
 * It lists what the private `chat-archive` bucket holds: the files that came
 * over with a chapter's Discord history. Nothing uploads there since the
 * import went (#8715); `document-file-kind.ts` reads the table, the widest
 * here, to name a stored file's type. The bucket's own limits
 * (`supabase/migrations/20260823124000_chat_archive_bucket.sql`) are wider than
 * every other bucket here — 100 MB and 33 types including video and audio,
 * because a Discord archive carries both and the live-chat 25 MB cap would drop
 * the most valuable attachments on the floor.
 *
 * It is kept OFF `MAX_UPLOAD_BYTES` and off the `document` list on purpose:
 * widening those to cover a one-off import would raise the ceiling on every
 * member upload in the product, which is exactly the trade that migration
 * rejected. SVG stays absent here too — an archive is not a reason to make an
 * exception for script-bearing markup.
 */

export type UploadKind =
  | "image"
  | "proof"
  | "task_photo"
  | "document"
  | "backwork"
  | "video"
  | "archive";

/**
 * Surfaces that must share the `document` kind. Adding a fourth member-upload
 * surface that is "the same as documents" means adding it here and using
 * `document` — not copying the list.
 */
export const DOCUMENT_UPLOAD_SURFACES = [
  "documents",
  "chat",
  // A meeting's uploaded minutes (#6313), stored in the documents bucket.
  "minutes",
] as const;

type MimeBinding = {
  mime: string;
  extensions: readonly string[];
};

const IMAGE_BINDINGS: readonly MimeBinding[] = [
  { mime: "image/jpeg", extensions: ["jpg", "jpeg"] },
  { mime: "image/png", extensions: ["png"] },
  { mime: "image/gif", extensions: ["gif"] },
  { mime: "image/webp", extensions: ["webp"] },
];

/**
 * The video types chat takes (#3478). A subset of what an imported archive
 * carries: `avi` and `mkv` play in no browser, so live chat never accepts
 * them. The `chat` bucket's list is `document` plus these.
 */
const VIDEO_BINDINGS: readonly MimeBinding[] = [
  { mime: "video/mp4", extensions: ["mp4"] },
  { mime: "video/quicktime", extensions: ["mov"] },
  { mime: "video/webm", extensions: ["webm"] },
];

const PDF_BINDING: MimeBinding = {
  mime: "application/pdf",
  extensions: ["pdf"],
};

/**
 * Media Discord carries that live chat does not accept. Mirrors the
 * `chat-archive` bucket's `allowed_mime_types`, which is the enforcement point
 * on that bucket — a signed-URL PUT of a type outside the list is rejected by
 * storage-api. See the module header for exactly what that rejection looks
 * like and what the list does and does not gate.
 */
const ARCHIVE_MEDIA_BINDINGS: readonly MimeBinding[] = [
  { mime: "image/bmp", extensions: ["bmp"] },
  { mime: "image/tiff", extensions: ["tif", "tiff"] },
  { mime: "image/avif", extensions: ["avif"] },
  { mime: "image/heic", extensions: ["heic"] },
  ...VIDEO_BINDINGS,
  { mime: "video/x-msvideo", extensions: ["avi"] },
  { mime: "video/x-matroska", extensions: ["mkv"] },
  { mime: "audio/mpeg", extensions: ["mp3"] },
  { mime: "audio/ogg", extensions: ["ogg", "oga"] },
  { mime: "audio/wav", extensions: ["wav"] },
  { mime: "audio/webm", extensions: ["weba"] },
  { mime: "audio/mp4", extensions: ["m4a"] },
  { mime: "audio/flac", extensions: ["flac"] },
  { mime: "text/markdown", extensions: ["md"] },
  { mime: "application/json", extensions: ["json"] },
  { mime: "application/zip", extensions: ["zip"] },
  { mime: "application/gzip", extensions: ["gz"] },
  { mime: "application/x-7z-compressed", extensions: ["7z"] },
];

const OFFICE_AND_TEXT_BINDINGS: readonly MimeBinding[] = [
  {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: ["docx"],
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: ["xlsx"],
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    extensions: ["pptx"],
  },
  { mime: "application/msword", extensions: ["doc"] },
  { mime: "application/vnd.ms-excel", extensions: ["xls"] },
  { mime: "application/vnd.ms-powerpoint", extensions: ["ppt"] },
  { mime: "text/plain", extensions: ["txt"] },
  { mime: "text/csv", extensions: ["csv"] },
];

interface KindTable {
  mimes: ReadonlySet<string>;
  extensions: ReadonlySet<string>;
  byExtension: Record<string, string>;
  accept: string;
  mimeList: readonly string[];
}

function freezeKind(bindings: readonly MimeBinding[]): KindTable {
  const mimes = new Set<string>();
  const extensions = new Set<string>();
  // No prototype: callers index it with a file's own extension, and a file
  // named `x.constructor` must read as unknown, not as `Object`.
  const byExtension: Record<string, string> = Object.create(null);
  const mimeList: string[] = [];

  for (const binding of bindings) {
    mimes.add(binding.mime);
    mimeList.push(binding.mime);
    for (const ext of binding.extensions) {
      extensions.add(ext);
      byExtension[ext] = binding.mime;
    }
  }

  return {
    mimes,
    extensions,
    byExtension,
    accept: [...extensions].map((ext) => `.${ext}`).join(","),
    mimeList,
  };
}

const KINDS: Record<UploadKind, KindTable> = {
  image: freezeKind(IMAGE_BINDINGS),
  proof: freezeKind([...IMAGE_BINDINGS, PDF_BINDING]),
  // Mirrored by the `tasks` bucket (20261113040005_task_photos.sql).
  task_photo: freezeKind(IMAGE_BINDINGS),
  document: freezeKind([
    ...IMAGE_BINDINGS,
    PDF_BINDING,
    ...OFFICE_AND_TEXT_BINDINGS,
  ]),
  // Class notes are often Markdown, which Documents doesn't take. Mirrored by
  // the `backwork` bucket (20270102010318_backwork_upload_sort.sql).
  backwork: freezeKind([
    ...IMAGE_BINDINGS,
    PDF_BINDING,
    ...OFFICE_AND_TEXT_BINDINGS,
    { mime: "text/markdown", extensions: ["md", "markdown"] },
  ]),
  // Mirrored, with `document`, by the `chat` bucket (20261208092804_chat_video.sql).
  video: freezeKind(VIDEO_BINDINGS),
  archive: freezeKind([
    ...IMAGE_BINDINGS,
    PDF_BINDING,
    ...OFFICE_AND_TEXT_BINDINGS,
    ...ARCHIVE_MEDIA_BINDINGS,
  ]),
};

/**
 * Not re-exported from the package: no product code needs the raw list. The
 * specs read it, and the `archive` spec holds it against its bucket migration.
 */
export function uploadMimeList(kind: UploadKind): readonly string[] {
  return KINDS[kind].mimeList;
}

export function contentTypeByExtension(
  kind: UploadKind,
): Readonly<Record<string, string>> {
  return KINDS[kind].byExtension;
}

/** Value for an `<input type="file" accept>` attribute. */
export function acceptAttribute(kind: UploadKind): string {
  return KINDS[kind].accept;
}

/**
 * Lowercase extension without a leading dot. Empty when `filename` has no
 * usable extension (no dot, or nothing but whitespace after the last one).
 *
 * Trimmed, as the allowlist's lookup is: the API builds storage keys from this
 * value, and a raw `jpg\u00a0` (or ` jpg`, after the dot) that passed the
 * allowlist as `jpg` minted a key storage refuses (#3066).
 */
export function fileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot < 0) return "";
  return filename
    .slice(dot + 1)
    .trim()
    .toLowerCase();
}

/**
 * Accepts a filename (`notes.gif`), a dotted extension (`.gif`), or a bare
 * extension (`gif`). Empty string if there is nothing to match.
 */
export function normalizeExtension(filenameOrExt: string): string {
  const trimmed = filenameOrExt.trim();
  if (trimmed.length === 0) return "";
  if (!trimmed.includes(".")) return trimmed.toLowerCase();
  return fileExtension(trimmed);
}

export function isAllowedUploadExtension(
  kind: UploadKind,
  filenameOrExt: string,
): boolean {
  const ext = normalizeExtension(filenameOrExt);
  if (!ext) return false;
  return KINDS[kind].extensions.has(ext);
}

export function isAllowedUploadMime(
  kind: UploadKind,
  contentType: string,
): boolean {
  return KINDS[kind].mimes.has(contentType);
}

/**
 * `maxBytes` defaults to the shared member-upload cap. Backwork passes
 * `MAX_BACKWORK_UPLOAD_BYTES` and a chat video `MAX_VIDEO_UPLOAD_BYTES`;
 * nothing else should pass a value.
 */
export function isWithinUploadSizeLimit(
  byteLength: number,
  maxBytes: number = MAX_UPLOAD_BYTES,
): boolean {
  return (
    Number.isFinite(byteLength) && byteLength >= 0 && byteLength <= maxBytes
  );
}

/**
 * MIME to send with a signed-URL request. Prefers the extension map so a
 * browser that leaves `file.type` empty (common for legacy Office) still
 * produces the type the API and bucket expect.
 */
export function mimeForUploadFile(
  kind: UploadKind,
  file: { name: string; type: string },
): string | undefined {
  const ext = fileExtension(file.name);
  if (ext) {
    const fromExt = KINDS[kind].byExtension[ext];
    if (fromExt) return fromExt;
  }
  if (file.type && isAllowedUploadMime(kind, file.type)) return file.type;
  return undefined;
}

export type InspectedUpload =
  { ok: true; contentType: string } | { ok: false; reason: "type" | "size" };

/**
 * Client-side gate used by the web upload pages and the chat composer.
 * Type is checked first so a huge `.exe` is rejected as a disallowed type,
 * not as an oversized file.
 */
export function inspectUploadFile(
  kind: UploadKind,
  file: { name: string; type: string; size: number },
  maxBytes: number = MAX_UPLOAD_BYTES,
): InspectedUpload {
  const contentType = mimeForUploadFile(kind, file);
  if (!contentType || !isAllowedUploadExtension(kind, file.name)) {
    return { ok: false, reason: "type" };
  }
  if (!isWithinUploadSizeLimit(file.size, maxBytes)) {
    return { ok: false, reason: "size" };
  }
  return { ok: true, contentType };
}
