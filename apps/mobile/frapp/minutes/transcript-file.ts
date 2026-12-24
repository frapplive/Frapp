import { File } from "expo-file-system";
import {
  MEETING_TRANSCRIPT_MIME_TYPES,
  readMeetingTranscriptFile,
  type MeetingTranscriptFile,
} from "@repo/validation";
import { openFiles } from "@/lib/system-screens";

/**
 * Pick a meeting transcript on the phone (#8045 step 5) and read its words:
 * a `.txt`, `.vtt`, `.srt` or `.md` a video call exported. Null when the
 * person backed out of the picker. The checks and the clean-up are the
 * shared `readMeetingTranscriptFile`, the same web runs.
 */
export async function pickMeetingTranscript(): Promise<MeetingTranscriptFile | null> {
  const asset = await openFiles([...MEETING_TRANSCRIPT_MIME_TYPES]);
  if (!asset) return null;
  try {
    return await readMeetingTranscriptFile({
      name: asset.name ?? asset.uri,
      size: typeof asset.size === "number" ? asset.size : null,
      read: () => new File(asset.uri).text(),
    });
  } finally {
    try {
      new File(asset.uri).delete();
    } catch {
      // Cached copy cleanup is best-effort; nothing may escape finally.
    }
  }
}
