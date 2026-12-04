import { createIsolatedModule } from "./isolated-module";
import { requireMediaLibrary } from "./media-library-module";
import type { MediaLibraryModule } from "./media-library-types";

export type {
  MediaLibraryModule,
  MediaLibraryPermission,
} from "./media-library-types";

/**
 * Isolation module for `expo-media-library`, which saves a chapter photo to
 * the phone's camera roll (`lib/save-photos.ts`).
 *
 * The package came with app version 0.17.0. A build from before it has no
 * native module, and the web export can't evaluate it, so it is reached only
 * through this file, behind the platform split in `media-library-module.ts` /
 * `media-library-module.native.ts`, and without it no Save control is drawn.
 */
const mediaLibrary = createIsolatedModule<MediaLibraryModule>({
  packageName: "expo-media-library",
  whenUnavailable: "photos can't be saved to the camera roll.",
  load: requireMediaLibrary,
});

export const loadMediaLibrary = mediaLibrary.load;
export const setMediaLibraryLoaderForTests = mediaLibrary.setLoaderForTests;
