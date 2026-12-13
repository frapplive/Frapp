import { Image } from "expo-image";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { COMPOSER_WORDS } from "@repo/validation";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";
import { color, composerAnatomy, opacity, radius, size, space } from "../theme";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";

/** A waiting photo's square, as web draws it above the field. */
const TILE = space[16];
const REMOVE_REACH = touchReach(size.icon, { width: size.icon });

/** A phone photo has no file name to read out, so it is "Photo 2". */
export const stagedPhotoName = (index: number) =>
  `${COMPOSER_WORDS.photo} ${index + 1}`;

/**
 * The photos waiting above the field (R6Composer, web's `WaitingFile`): each
 * as a square with its own remove on the corner, dim in place while it goes
 * up, with no spinner (P4.2). One that didn't upload shows the retry symbol
 * over it, and a tap tries it again; the channel's hook holds the send until
 * it is retried or removed, and says so under the field.
 */
export function StagedPhotos({
  photos,
  onRemove,
  onRetry,
}: {
  photos: readonly StagedPhoto[];
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  if (photos.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      // The corner's remove reaches past the tile; the strip must not clip it.
      style={styles.unclipped}
    >
      {photos.map((photo, index) => {
        const name = stagedPhotoName(index);
        const uploading = photo.status === "uploading";
        const failed = photo.status === "failed";
        return (
          <View key={photo.key} style={styles.slot}>
            <Pressable
              accessibilityRole={failed ? "button" : "image"}
              accessibilityLabel={
                failed
                  ? COMPOSER_WORDS.uploadFailed(name)
                  : uploading
                    ? COMPOSER_WORDS.uploading(name)
                    : name
              }
              accessibilityHint={failed ? (photo.reason ?? undefined) : undefined}
              accessibilityState={{ busy: uploading }}
              disabled={!failed}
              onPress={() => onRetry(photo.key)}
              style={[styles.tile, uploading && styles.dim]}
            >
              <Image
                source={{ uri: photo.previewUri }}
                style={styles.picture}
                contentFit="cover"
                accessible={false}
              />
              {failed ? (
                <View style={styles.failed}>
                  <Symbol name="retry" tint={color.text} />
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={COMPOSER_WORDS.removeFile(name)}
              hitSlop={REMOVE_REACH}
              onPress={() => onRemove(photo.key)}
              style={({ pressed }) => [styles.remove, pressed && styles.held]}
            >
              <Symbol
                name={composerAnatomy.glyph.remove}
                size="small"
                tint={color.text}
              />
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  unclipped: { overflow: "visible", flexGrow: 0 },
  strip: {
    gap: space[3],
    // Room for the corner's remove, which stands half outside the tile.
    paddingTop: space[2],
    paddingRight: space[2],
  },
  slot: { width: TILE, height: TILE },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
    overflow: "hidden",
  },
  dim: { opacity: opacity.away },
  picture: { width: "100%", height: "100%" },
  failed: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.scrim,
  },
  remove: {
    position: "absolute",
    top: -space[1.5],
    right: -space[1.5],
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    alignItems: "center",
    justifyContent: "center",
  },
  held: { backgroundColor: color.fillActive },
});
