/**
 * The Google Drive file a link names (#5434; `spec/behavior/chapter-docs.md`
 * § Google Drive file by link): for the API, which copies it into Documents,
 * and for both apps, which offer that only on a link this takes.
 */

export type ParsedDriveFileLink =
  | { kind: "file"; fileId: string; resourceKey: string | null }
  | { kind: "folder" }
  | null;

const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;

/**
 * The file a pasted Google link names, with its `resourcekey` when the link
 * carries one. Takes Docs, Sheets, Slides and Drive file links
 * (`docs.google.com/<type>/d/<id>/…`, `drive.google.com/file/d/<id>/…`,
 * `drive.google.com/open?id=<id>`, `…/uc?id=<id>`, with `/u/<n>/`), and a
 * bare id. A Drive folder link answers `folder`; anything else, including a
 * "published to the web" link (`/d/e/…`, whose id isn't the file's), null.
 */
export function parseDriveFileLink(input: string): ParsedDriveFileLink {
  const value = input.trim();
  if (DRIVE_ID.test(value)) {
    return { kind: "file", fileId: value, resourceKey: null };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (
    url.hostname !== "drive.google.com" &&
    url.hostname !== "docs.google.com"
  ) {
    return null;
  }
  const rawKey = url.searchParams.get("resourcekey");
  const resourceKey = rawKey && /^[A-Za-z0-9_-]+$/.test(rawKey) ? rawKey : null;
  if (/\/folders\//.test(url.pathname)) return { kind: "folder" };
  const path = /\/d\/([A-Za-z0-9_-]{10,})(?:\/|$)/.exec(url.pathname);
  if (path) return { kind: "file", fileId: path[1]!, resourceKey };
  const id = url.searchParams.get("id");
  if (
    url.hostname === "drive.google.com" &&
    /^\/(?:u\/\d+\/)?(?:open|uc)$/.test(url.pathname) &&
    id &&
    DRIVE_ID.test(id)
  ) {
    return { kind: "file", fileId: id, resourceKey };
  }
  return null;
}

/**
 * The picture of a Drive file at Google's own thumbnail address, for when the
 * file's page names none, or null for a link that is not to one file. A
 * `drive.google.com` file page never names one; Docs, Sheets and Slides pages
 * do. A file the public can't open, or of a kind Drive draws no picture of,
 * answers an error page there. The API reads it through the guarded fetcher,
 * never a client.
 */
export function driveFileThumbnailUrl(link: string): string | null {
  const parsed = parseDriveFileLink(link);
  if (parsed?.kind !== "file") return null;
  const url = new URL("https://drive.google.com/thumbnail");
  url.searchParams.set("id", parsed.fileId);
  // The whole first page, as a JPEG: cropped by Drive, it is the page's middle,
  // and a document's name is at its top.
  url.searchParams.set("sz", "w1200-rj");
  if (parsed.resourceKey) {
    url.searchParams.set("resourcekey", parsed.resourceKey);
  }
  return url.toString();
}
