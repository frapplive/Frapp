import { StyleSheet, Text } from "react-native";
import { CAMERA_ROLL_NAME, type SavablePhoto } from "@/lib/save-photos";
import type { SaveState, useSavePhotos } from "@/lib/use-save-photos";
import { color, size, space, text } from "../theme";
import { IconButton } from "./button";

type Saver = ReturnType<typeof useSavePhotos>;

/**
 * Save in a photo viewer's top bar (`PhotoPages` `actions`), icon only,
 * beside the close: the control the chat, album and task viewers all draw
 * (#6770; `spec/behavior/photos.md` § What a member sees and does,
 * "Saving to the phone"). Nothing on a build without the media library. It
 * holds while its save runs.
 */
export function PhotoSaveAction({
  saver,
  saveKey,
  photos,
}: {
  saver: Saver;
  /** What the save is keyed by in `useSavePhotos`: the photo shown. */
  saveKey: string | null;
  photos: readonly SavablePhoto[];
}) {
  if (!saver.available || saveKey === null || photos.length === 0) return null;
  return (
    <IconButton
      symbol="download"
      label={`Save to ${CAMERA_ROLL_NAME}`}
      track="Save photo"
      held={saver.stateFor(saveKey)?.status === "saving"}
      onPress={() => void saver.save(saveKey, photos)}
    />
  );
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
