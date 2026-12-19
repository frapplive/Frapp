import { StyleSheet, Text } from "react-native";
import { CAMERA_ROLL_NAME, type SavablePhoto } from "@/lib/save-photos";
import type { SaveState, useSavePhotos } from "@/lib/use-save-photos";
import { color, size, space, text } from "../theme";
import type { PhotoAction } from "./photo-pages";

type Saver = ReturnType<typeof useSavePhotos>;

/**
 * Save, in a photo viewer's glass bar and menu (`PhotoPages` `actions`):
 * the action the chat, album and task viewers all have (#6770;
 * `spec/behavior/photos.md` § What a member sees and does, "Saving to the
 * phone"). None on a build without the media library. It holds while its
 * save runs.
 */
export function savePhotoAction(
  saver: Saver,
  /** What the save is keyed by in `useSavePhotos`: the photo shown. */
  saveKey: string | null,
  photos: readonly SavablePhoto[],
): PhotoAction | null {
  if (!saver.available || saveKey === null || photos.length === 0) return null;
  return {
    symbol: "download",
    label: `Save to ${CAMERA_ROLL_NAME}`,
    held: saver.stateFor(saveKey)?.status === "saving",
    onPress: () => void saver.save(saveKey, photos),
  };
}

/** Under the viewer's top bar (`PhotoPages` `note`): how saving the photo shown went. */
export function PhotoSaveLine({ state }: { state: SaveState | null }) {
  if (!state?.message) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.line, state.status === "failed" && styles.failed]}
    >
      {state.message}
    </Text>
  );
}

const styles = StyleSheet.create({
  line: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  failed: { color: color.bad },
});
