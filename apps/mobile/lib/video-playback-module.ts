import type { VideoPlaybackModule } from "./video-playback-types";

/**
 * Web / default half of the video loader split (`lib/video-playback.tsx`).
 * Same reason as `media-library-module.ts`: `expo export --platform web`
 * evaluates a `require` at bundle time. This file never names the package,
 * so the phone app's web preview draws a video as a file.
 */
export function requireVideoPlayback(): VideoPlaybackModule | null {
  return null;
}
