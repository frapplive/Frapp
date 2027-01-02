import { requireOptionalNativeModule } from "expo";
import type { VideoPlaybackModule } from "./video-playback-types";

/**
 * iOS/Android half of the video loader split; see `lib/video-playback.tsx`.
 * A build from before the package was added has no native module, and the
 * package's entry calls `requireNativeModule`, which throws without one, so
 * it is not required at all there.
 */
export function requireVideoPlayback(): VideoPlaybackModule | null {
  if (requireOptionalNativeModule("ExpoVideo") == null) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-video") as VideoPlaybackModule;
}
