import { MEETING_TRANSCRIPT_COPY } from "@repo/validation";
import { errorToast } from "../ui/toast";
import { pickMeetingTranscript } from "./transcript-file";

/**
 * Upload a meeting transcript's pick on the phone (#8045 step 5), for the
 * Start minutes menu and the start card alike: the cleaned words, or null
 * when the person backed out or the file was refused, which a top toast
 * says (the web's `useTranscriptPicker` does the same).
 */
export async function pickTranscriptText(): Promise<string | null> {
  const picked = await pickMeetingTranscript().catch(() => ({
    ok: false as const,
    problem: MEETING_TRANSCRIPT_COPY.unreadable,
  }));
  if (!picked) return null;
  if (!picked.ok) {
    errorToast({
      line: picked.problem,
      track: "pick-transcript: picked problem",
    });
    return null;
  }
  return picked.text;
}
