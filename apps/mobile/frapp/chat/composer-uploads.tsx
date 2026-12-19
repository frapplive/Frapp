import { Image } from "expo-image";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { COMPOSER_WORDS } from "@repo/validation";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";
import {
  color,
  composerAnatomy as anatomy,
  motion,
  radius,
  size,
  space,
} from "../theme";
import { useUi } from "../ui/provider";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";

const REMOVE_REACH = touchReach(size.icon, { width: size.icon });

/** A phone photo has no file name to read out, so it is "Photo 2". */
export const uploadName = (index: number) =>
  `${COMPOSER_WORDS.photo} ${index + 1}`;

/**
 * The photos waiting for the next send, inside the composer's box over the
 * words (#8179; Paul, 2026-12-17, after ChatGPT's, Gemini's and X's
 * composers), web's `ComposerUploads` on the phone. Each is a square with
 * its own remove on the corner. While it goes up it is grey, under the
 * scrim, with a ring in its middle that fills with what has gone up; once
 * it is in, the scrim and ring fade and the photo is at full brightness.
 * Send stays grey until every one is in (the shared composer model). One
 * that didn't upload shows the retry symbol in the ring's place, and a tap
 * tries it again.
 *
 * While the library or the camera is open, and while the phone copies the
 * photos out of it after it closes, one grey tile with its ring holds their
 * place at the end (`pending`; Paul, 2026-12-19: the pick was slow to show).
 * The photos take its place as they land.
 */
export function ComposerUploads({
  photos,
  pending = false,
  onRemove,
  onRetry,
}: {
  photos: readonly StagedPhoto[];
  /** Photos are on their way from the library or the camera. */
  pending?: boolean;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  const { reduceMotion } = useUi();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.row}
      // The corner's remove reaches past the tile; the row must not clip it.
      style={styles.unclipped}
      testID="composer-uploads"
    >
      {photos.map((photo, index) => {
        const name = uploadName(index);
        const uploading = photo.status === "uploading";
        const failed = photo.status === "failed";
        const percent = Math.round(photo.progress * 100);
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
              accessibilityHint={
                failed ? (photo.reason ?? undefined) : undefined
              }
              accessibilityState={{ busy: uploading }}
              accessibilityValue={
                uploading ? { min: 0, max: 100, now: percent } : undefined
              }
              disabled={!failed}
              onPress={() => onRetry(photo.key)}
              style={styles.tile}
            >
              <Image
                source={{ uri: photo.previewUri }}
                style={styles.picture}
                contentFit="cover"
                accessible={false}
              />
              {uploading || failed ? (
                <Animated.View
                  exiting={
                    reduceMotion
                      ? undefined
                      : FadeOut.duration(motion.standard.duration)
                  }
                  style={styles.grey}
                  testID={
                    failed ? "composer-upload-failed" : "composer-upload-going"
                  }
                >
                  {failed ? (
                    <Symbol name="retry" tint={color.text} />
                  ) : (
                    <UploadRing progress={photo.progress} />
                  )}
                </Animated.View>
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
                name={anatomy.glyph.remove}
                size="small"
                tint={color.text}
              />
            </Pressable>
          </View>
        );
      })}
      {pending ? (
        <Animated.View
          entering={
            reduceMotion ? undefined : FadeIn.duration(motion.standard.duration)
          }
          accessible
          accessibilityRole="image"
          accessibilityLabel={COMPOSER_WORDS.photosComing}
          accessibilityState={{ busy: true }}
          style={[styles.slot, styles.tile]}
          testID="composer-upload-pending"
        >
          <View style={styles.grey}>
            <WaitingRing still={reduceMotion} />
          </View>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

const RING = anatomy.uploadRing;
const LINE = anatomy.uploadRingLine;
const R = (RING - LINE) / 2;
const AROUND = 2 * Math.PI * R;

/**
 * The ring over a photo going up: a faint track and the share sent drawn
 * round it from the top, clockwise. Web's `UploadRing` draws the same.
 */
function UploadRing({ progress }: { progress: number }) {
  const shown = Math.min(1, Math.max(anatomy.uploadRingLeast, progress));
  return (
    <Svg
      width={RING}
      height={RING}
      viewBox={`0 0 ${RING} ${RING}`}
      testID="composer-upload-ring"
    >
      <Circle
        cx={RING / 2}
        cy={RING / 2}
        r={R}
        stroke={color.textOff}
        strokeWidth={LINE}
        fill="none"
      />
      <Circle
        cx={RING / 2}
        cy={RING / 2}
        r={R}
        stroke={color.text}
        strokeWidth={LINE}
        strokeLinecap="round"
        strokeDasharray={`${AROUND} ${AROUND}`}
        strokeDashoffset={AROUND * (1 - shown)}
        fill="none"
        // From the top, clockwise.
        transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
      />
    </Svg>
  );
}

/** The share of the waiting ring drawn: enough to read as it turns. */
const WAITING_SHARE = 0.25;

/**
 * The ring over the tile that holds a pick's place: a quarter of it, turning
 * once in `motion.signature`'s time until the photos land, since nothing has
 * gone up yet to fill it. Still, at a quarter, with Reduce Motion.
 */
function WaitingRing({ still }: { still: boolean }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    turn.value = withRepeat(
      withTiming(360, {
        duration: motion.signature.duration,
        easing: Easing.linear,
      }),
      -1,
    );
    return () => cancelAnimation(turn);
  }, [still, turn]);
  const turning = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value}deg` }],
  }));
  return (
    <Animated.View style={turning}>
      <UploadRing progress={WAITING_SHARE} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  unclipped: { overflow: "visible", flexGrow: 0 },
  row: {
    gap: anatomy.uploadGap,
    // Room for the corner's remove, which stands half outside the tile, and
    // the tiles' start level with the words under them.
    paddingTop: space[1.5],
    paddingRight: space[1.5],
    paddingLeft: anatomy.fieldStart - anatomy.inset,
  },
  slot: { width: anatomy.uploadTile, height: anatomy.uploadTile },
  tile: {
    width: anatomy.uploadTile,
    height: anatomy.uploadTile,
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
    overflow: "hidden",
  },
  picture: { width: "100%", height: "100%" },
  // Grey until it is in: the scrim over the photo, the ring or the retry
  // symbol in its middle.
  grey: {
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
