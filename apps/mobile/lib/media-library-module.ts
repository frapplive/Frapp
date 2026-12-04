import type { MediaLibraryModule } from "./media-library-types";

/**
 * Web / default half of the media-library loader split (`lib/media-library.ts`).
 * Same reason as `webview-module.ts`: `expo export --platform web` evaluates a
 * `require` at bundle time, and the package requires its native module at
 * import. This file never names the package.
 */
export function requireMediaLibrary(): MediaLibraryModule | null {
  return null;
}
