import { useEffect } from "react";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import { toast } from "@repo/ui/phone/toast";

/**
 * "Recording again" when the microphone comes back after a call or another
 * app took it (#8045), on whatever screen the officer is on: the bar that
 * said "Mic in use" is only on the meeting's page. Mounted once, by the
 * shell.
 */
export function useRecorderToasts(): void {
  const { recorder } = useMeetingRecorder();
  useEffect(
    () =>
      recorder?.onSignal((signal) => {
        if (signal.kind === "again") {
          toast({ line: RECORDING_SCREEN_WORDS.recordingAgain });
        }
      }),
    [recorder],
  );
}
