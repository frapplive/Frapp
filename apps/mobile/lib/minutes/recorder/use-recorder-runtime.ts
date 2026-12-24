import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  useRecorderRuntime,
  type RecorderHost,
} from "@repo/hooks/recorder-runtime";
import { createRecorderStore } from "@repo/hooks/recorder-store";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { useLatestTrack } from "@/lib/use-latest-track";
import { meetingRecorderDevice } from "./device";
import {
  clearRecordingPausedNotice,
  notifyRecordingPaused,
} from "./paused-notice";
import { reportRecorder } from "./report";

/** The phone, as the shared recorder runtime runs on it. */
const phone: RecorderHost = {
  platform: Platform.OS === "android" ? "android" : "ios",
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  store: createRecorderStore(AsyncStorage),
  notes: AsyncStorage,
  report: reportRecorder,
  // The microphone taken while Frapp isn't on screen is said by the phone's
  // own notice (#8045), which goes once it is back.
  onLost: (subject) => {
    if (AppState.currentState !== "active") void notifyRecordingPaused(subject);
  },
  onSettled: () => void clearRecordingPausedNotice(),
  watchScreen: (listener) => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") listener("away");
      else if (next === "active") listener("back");
    });
    return () => subscription.remove();
  },
};

/**
 * The phone's meeting recorder, bound to whoever is signed in
 * (`@repo/hooks/recorder-runtime`). Mounted once, in `AppRuntime`, so a
 * recording outlives every screen.
 */
export function useMeetingRecorderRuntime(): void {
  const { userId, chapterId } = useAuthSession();
  const { isOffline } = useConnection();
  // Read when each report is sent: a recording outlives the chapter's
  // opt-out answer arriving, and a captured `track` would be the no-op.
  const track = useLatestTrack();
  useRecorderRuntime({
    host: phone,
    device: meetingRecorderDevice,
    userId,
    chapterId,
    isOffline,
    track,
  });
}
