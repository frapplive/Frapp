import {
  MAX_UPLOAD_LABEL,
  inspectUploadFile,
  readSignedUpload,
} from "@repo/validation";
import { putSignedUpload } from "./put-signed-upload";

/*
  A chapter document's bytes from a browser, for both of web's trees: the
  signed-URL flow blocks SVG and executables, and kind `document` in
  `@repo/validation` is shared with Backwork and chat so the three cannot
  drift. Moved here from `apps/web/lib/documents/document-upload.ts` for the
  new Resources (cutover 3C6, #7298), which may not read web's `lib/`.

  Each string names the verdict, because it can be the whole inline error
  under the file field rather than a toast body under a title that named it.
*/

/**
 * Why a file was refused. `zipRefusal` is what a zip is told instead, where
 * the screen has somewhere to send it (today's Import a folder, #5331).
 */
export function uploadRejectionDescription(
  reason: "type" | "size",
  filename: string,
  zipRefusal?: string,
): string {
  if (reason === "size") {
    return `That file is too large. Chapter documents accept files up to ${MAX_UPLOAD_LABEL}.`;
  }
  if (zipRefusal && /\.zip$/i.test(filename)) return zipRefusal;
  return "That file type is not allowed. Chapter documents accept PDFs, Office files, text, CSV, and common images (no SVG).";
}

/**
 * A chapter document's file, checked against the shared allowlist before any
 * link is asked for: its content type, or the words that refuse it.
 */
export function inspectDocumentFile(
  file: { name: string; type: string; size: number },
  zipRefusal?: string,
): { ok: true; contentType: string } | { ok: false; description: string } {
  const inspected = inspectUploadFile("document", file);
  if (!inspected.ok) {
    return {
      ok: false,
      description: uploadRejectionDescription(
        inspected.reason,
        file.name,
        zipRefusal,
      ),
    };
  }
  return { ok: true, contentType: inspected.contentType };
}

/**
 * The bytes step every document upload shares (a new file, #3642, and a new
 * version, #6055): ask for a signed link with `requestTicket`, PUT the file
 * to it, and answer with the storage path the caller's confirm sends. The
 * confirm itself differs, so it stays with the caller.
 */
export async function putDocumentFile(
  file: Blob,
  contentType: string,
  requestTicket: () => Promise<unknown>,
): Promise<string> {
  const { signedUrl, storagePath } = readSignedUpload(await requestTicket());
  await putSignedUpload({
    signedUrl,
    body: file,
    contentType,
    upsert: true,
    describeRejection: () =>
      "The file didn't upload. Check its size and try again.",
  });
  return storagePath;
}

/**
 * A readable title from a file name: the extension dropped, separators turned
 * to spaces, the first letter capitalized and the rest left as typed, so
 * "fall-2026-bylaws-revision.pdf" reads "Fall 2026 bylaws revision" and
 * "IFC_Risk_Policy.docx" keeps its acronym as "IFC Risk Policy". Every
 * upload on web titles a file this way unless someone types a title.
 */
export function titleFromFilename(name: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const spaced = stem
    .replace(/[_]+/g, " ")
    // A hyphen is a separator unless it sits between two digits, where it is
    // part of a date ("10-12") and stays.
    .replace(/(?<!\d)-|-(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!spaced) return name;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
