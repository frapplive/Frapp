import { StyleSheet, Text } from "react-native";
import { CAMERA_ROLL_NAME, type SavablePhoto } from "@/lib/save-photos";
import type { SaveState, useSavePhotos } from "@/lib/use-save-photos";
import { color, radius, space, text } from "../theme";
import { Glass } from "./glass";
import type { PhotoAction } from "./photo-pages";

type Saver = ReturnType<typeof useSavePhotos>;

/**
 * Save, in a photo viewer's glass bar and menu (`PhotoPages` `actions`):
 * the action the chat, album and task viewers all have (#6770;
 * `spec/behavior/photos.md` § What a member sees and does, "Saving to the
 * phone"). None on a build without the media library. It is busy while its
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
    track: "Save photo",
    busy: saver.stateFor(saveKey)?.status === "saving",
    onPress: () => void saver.save(saveKey, photos),
  };
}

/**
 * Over the viewer's glass bar (`PhotoPages` `note`), in glass of its own so
 * it reads over a bright photo: how saving the photo shown went.
 */
export function PhotoSaveLine({ state }: { state: SaveState | null }) {
  if (!state?.message) return null;
  return (
    <Glass style={styles.pill}>
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.line, state.status === "failed" && styles.failed]}
      >
        {state.message}
      </Text>
    </Glass>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: radius.full,
    paddingHorizontal: space[3],
    paddingVertical: space[1.5],
  },
  line: { ...text("meta"), color: color.text },
  failed: { color: color.bad },
});
