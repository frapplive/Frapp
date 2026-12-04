/**
 * The part of `expo-media-library/legacy` the app uses, declared
 * structurally: a `typeof import("expo-media-library")` here would put the
 * package back in the web graph (`spec/ui/mobile/README.md` § Run paths).
 */
export interface MediaLibraryPermission {
  granted: boolean;
  /** False once the member has said no and the OS won't ask again. */
  canAskAgain: boolean;
}

export interface MediaLibraryModule {
  /**
   * `writeOnly: true` asks only to add to the library: iOS's "Add Photos
   * Only" prompt, and on Android 12 and below the storage write. Android 13
   * and up needs no permission to add a photo, and answers granted.
   */
  requestPermissionsAsync: (
    writeOnly?: boolean,
    granularPermissions?: readonly ("audio" | "photo" | "video")[],
  ) => Promise<MediaLibraryPermission>;
  /** Copies a local file into the camera roll (Photos on iOS). */
  saveToLibraryAsync: (localUri: string) => Promise<void>;
}
