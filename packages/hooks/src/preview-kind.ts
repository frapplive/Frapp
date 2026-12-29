import { isViewableImage } from "@repo/chat-core/attachments";
import { classifyFile } from "./document-library";

/** How a file is shown: drawn in place, or a notice that offers the file. */
export type PreviewKind = "pdf" | "image" | "none";

/**
 * Photos (chat's raster list: JPEG, PNG, GIF, WebP, BMP) and PDFs preview.
 * Everything else, Office files included, gets a notice: rendering those
 * needs a converter or an outside viewer, a privacy call tracked in #3889.
 * The type is `classifyFile`'s, the same one the File type filter groups by
 * (#3959): the declared type, or the stored extension's when none useful was
 * recorded. Guessing from a name is safe here because neither path loads the
 * file as a page: pdf.js parses bytes, and an `<img>` decodes or fails.
 *
 * The one rule for every viewer: the new look's on web (3C7, #7299) and on
 * the phone (3C8, #7300), and today's on web
 * (`components/documents/document-viewer.tsx`).
 */
export function previewKind(doc: {
  content_type?: string | null;
  storage_path?: string | null;
  meeting_id?: string | null;
}): PreviewKind {
  // By `type`, never `kind`: a declared type the classifier doesn't know is
  // grouped by its extension, but previews only as what was declared.
  const file = classifyFile(doc);
  if (file.type === "application/pdf") return "pdf";
  if (isViewableImage(file.type)) return "image";
  return "none";
}

/**
 * Whether a message's file is a PDF, which chat opens in the viewer Documents
 * uses. Its name stands in for the stored path, which chat isn't given.
 */
export function isPdfAttachment(file: {
  filename: string;
  content_type?: string | null;
}): boolean {
  return (
    previewKind({
      content_type: file.content_type,
      storage_path: file.filename,
    }) === "pdf"
  );
}

/**
 * The word a viewer's "can't be previewed" card names a kind by. An image
 * type the viewer doesn't draw (one outside chat's raster list) is still a
 * "Photo" to the library, and "Photos can't be previewed" would be untrue
 * beside the photos that do: it is a file, said plainly.
 */
export function previewLabel(doc: {
  content_type?: string | null;
  storage_path?: string | null;
}): string {
  const { label, kind } = classifyFile(doc);
  return kind === "image" ? "File" : label;
}
