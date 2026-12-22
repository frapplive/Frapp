import { File } from "expo-file-system";
import { downloadRemoteFile } from "@/lib/share-remote-file";

interface PdfFile {
  exists: boolean;
  size: number;
  base64(): Promise<string>;
  delete(): void;
}

/**
 * The PDF's bytes, as base64, for the viewer page (3C8, #7300): downloaded
 * from the signed link into the cache, read, and the cached copy deleted.
 * Null when it couldn't be downloaded or read (an expired link, no network),
 * and `"too-large"` past `MAX_VIEWER_BYTES`.
 *
 * Downloading writes the bytes to disk whatever the link serves them as, so
 * the file is never shown as a page (`chapter-docs.md` § Two links); the
 * page parses the bytes with pdf.js.
 */
export async function readPdfBase64(
  file: { key: string; url: string },
  open: (uri: string) => PdfFile = (uri) => new File(uri),
  download: typeof downloadRemoteFile = downloadRemoteFile,
): Promise<string | "too-large" | null> {
  const saved = await download(
    { key: file.key, url: file.url, name: "file.pdf" },
    "documents-view",
  );
  if (!saved) return null;
  let cached: PdfFile | undefined;
  try {
    cached = open(saved.uri);
    // A row with no recorded size is checked here, before it is read.
    if (cached.exists && cached.size > MAX_VIEWER_BYTES) return "too-large";
    return await cached.base64();
  } catch {
    return null;
  } finally {
    try {
      cached?.delete();
    } catch {
      // Cached copy cleanup is best-effort; never mask the read result.
    }
  }
}

/**
 * The largest PDF the phone draws (#7300): past it, a tap hands the file to
 * the share sheet as before. Base64 over the bridge and pdf.js's copy of
 * the bytes hold several times the file in memory, which an older Android
 * phone can't spare for a large scan.
 */
export const MAX_VIEWER_BYTES = 50 * 1024 * 1024;
