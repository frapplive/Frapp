import { Linking } from "react-native";
import type { RecorderPlace } from "@repo/hooks/recorder-row";
import { MEETING_RECORDER_COPY } from "@repo/validation";
import { confirmAlert } from "@/lib/minutes/meetings-on";

/** The phone, as the shared recorder speaks and asks on it. */
export const recorderPlace: RecorderPlace = {
  copy: MEETING_RECORDER_COPY,
  // Where a recording can't be written out, the phone keeps it (#5289).
  keeps: true,
  confirm: confirmAlert,
  openSettings: () => void Linking.openSettings().catch(() => undefined),
};
