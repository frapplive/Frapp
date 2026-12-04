import { requireOptionalNativeModule } from "expo";
import type { MediaLibraryModule } from "./media-library-types";

/**
 * iOS/Android half of the media-library loader split; see
 * `lib/media-library.ts`. A build from before the package was added has no
 * native module, and the package's entry calls `requireNativeModule`, which
 * throws without one, so it is not required at all there.
 */
export function requireMediaLibrary(): MediaLibraryModule | null {
  if (requireOptionalNativeModule("ExpoMediaLibrary") == null) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-media-library/legacy") as MediaLibraryModule;
}
