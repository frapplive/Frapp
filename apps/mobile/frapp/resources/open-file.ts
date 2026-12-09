import { previewKind } from "@repo/hooks/preview-kind";
import { MAX_VIEWER_BYTES } from "@/lib/pdf-viewer/read-file";

/** What a tap on a file does on the phone. */
export type FileOpening = "minutes" | "viewer" | "share";

/**
 * A tap on a file in Resources (3C8, #7300): minutes open their meeting; a
 * photo opens in the viewer; a PDF opens there too when this build can draw
 * one and it isn't past `MAX_VIEWER_BYTES`. Everything else, and a PDF on a
 * store build without the WebView, goes to the share sheet as before.
 */
export function fileOpening(
  doc: {
    meeting_id?: string | null;
    content_type?: string | null;
    storage_path?: string | null;
    byte_size?: number | null;
  },
  { drawsPdf }: { drawsPdf: boolean },
): FileOpening {
  if (doc.meeting_id) return "minutes";
  const kind = previewKind(doc);
  if (kind === "image") return "viewer";
  if (kind === "pdf" && drawsPdf && (doc.byte_size ?? 0) <= MAX_VIEWER_BYTES) {
    return "viewer";
  }
  return "share";
}
