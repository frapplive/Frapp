"use client";

import { useRef, type ReactNode } from "react";
import {
  MEETING_TRANSCRIPT_ACCEPT,
  readMeetingTranscriptFile,
} from "@repo/validation";
import { errorToast } from "../ui/toast";

/**
 * Upload a meeting transcript on the web (#8045 step 5): a hidden file input
 * that takes a `.txt`, `.vtt`, `.srt` or `.md` a video call exported, checks
 * and cleans it with the shared `readMeetingTranscriptFile` (the phone runs
 * the same), and hands its words on. A file it can't take is a toast; the
 * person picks again.
 */
export function useTranscriptPicker(onText: (text: string) => void): {
  /** Opens the browser's file picker. */
  open: () => void;
  /** The hidden input, rendered once anywhere. */
  input: ReactNode;
} {
  const ref = useRef<HTMLInputElement>(null);
  return {
    open: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="file"
        accept={MEETING_TRANSCRIPT_ACCEPT}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        data-testid="transcript-file"
        onChange={async (change) => {
          const input = change.currentTarget;
          const file = input.files?.[0];
          // The same file picked twice still fires.
          input.value = "";
          if (!file) return;
          const read = await readMeetingTranscriptFile({
            name: file.name,
            size: file.size,
            read: () => file.text(),
          });
          if (read.ok) onText(read.text);
          else
            errorToast({
              line: read.problem,
              track: "transcript-upload: read problem",
            });
        }}
      />
    ),
  };
}
