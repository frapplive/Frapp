import type { MinutesOpening } from "@repo/hooks";
import { previewKind } from "@repo/hooks/preview-kind";
import {
  LINK_ARRIVAL_PARAM,
  LINK_ARRIVAL_VALUE,
} from "@/lib/links/link-arrival";
import { MAX_VIEWER_BYTES } from "@/lib/pdf-viewer/read-file";
import { eventPath, meetingMinutesPath, minutesPath } from "../shell/places";

/** What a tap on a file does on the phone. */
export type FileOpening = "minutes" | "viewer" | "share";

/**
 * A tap on a file in Resources (3C8, #7300): minutes open their meeting; a
 * photo opens in the viewer; a PDF opens there too when this build can draw
 * one and it isn't past `MAX_VIEWER_BYTES`. Everything else, and a PDF on a
 * store build without the WebView, goes to the share sheet as before.
 */
/**
 * Whether the viewer draws this file: a photo always, a PDF when this build
 * can and its recorded size isn't past the cap. A PDF with no recorded size
 * is drawn, and `readPdfBase64` checks the downloaded size before reading.
 */
export function viewerDraws(
  doc: {
    content_type?: string | null;
    storage_path?: string | null;
    byte_size?: number | null;
  },
  { drawsPdf }: { drawsPdf: boolean },
): boolean {
  const kind = previewKind(doc);
  if (kind === "image") return true;
  return kind === "pdf" && drawsPdf && (doc.byte_size ?? 0) <= MAX_VIEWER_BYTES;
}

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
  return viewerDraws(doc, { drawsPdf }) ? "viewer" : "share";
}

/**
 * Where a tap on minutes goes on the phone (3C10, #7302;
 * `minutesOpening`): posted minutes on their meeting's screen (3B2), a
 * draft in the one-page editor (3B6), posted minutes with no event on their
 * own screen (#7809), and minutes not read yet on today's minutes screen.
 */
export function minutesOpeningRoute(opening: MinutesOpening): string {
  switch (opening.kind) {
    case "event":
      return eventPath(opening.eventId);
    case "editor":
      return minutesPath(opening.meetingId);
    case "meeting":
      return meetingMinutesPath(opening.meetingId);
    case "today":
      return `/minutes-details?id=${encodeURIComponent(opening.meetingId)}`;
  }
}

/**
 * Minutes known only by their id, not yet placed (an Ask source while the
 * minutes list is on its way, an event's attachment): today's address
 * marked as arriving by link, so its route reads them and hands them on to
 * their meeting's screen or the editor (`useMinutesLinkHandoff`), keeping
 * today's screen only for minutes with nowhere else to open.
 */
export function minutesArrivalRoute(meetingId: string): string {
  return `${minutesOpeningRoute({ kind: "today", meetingId })}&${LINK_ARRIVAL_PARAM}=${LINK_ARRIVAL_VALUE}`;
}
