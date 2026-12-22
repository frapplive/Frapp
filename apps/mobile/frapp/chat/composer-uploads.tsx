import { Image } from "expo-image";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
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
import { pressTag } from "../ui/press-name";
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
 * photos out of it after it closes, one grey tile with its ring at its start
 * holds their place at the end (`pending`; Paul, 2026-12-19: the pick was
 * slow to show). The ring stays still, as every wait does (design system
 * §7). The photos take its place as they land.
 */
export function ComposerUploads({
  photos,
  pending = false,
  edge = "own",
  onRemove,
  onRetry,
}: {
  photos: readonly StagedPhoto[];
  /**
   * Where the strip clips. `box`: out to the chat box's edges, over its inset
   * (`top` as well when it is the box's first part, in the box's own top
   * corners). `own`: at its own edges, for a box laid out otherwise (Ask's).
   */
  edge?: "box" | "box-top" | "own";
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
      contentContainerStyle={[
        styles.row,
        edge !== "own" && styles.rowBox,
        edge === "box-top" && styles.rowBoxTop,
      ]}
      // The photos scroll inside the box, never past its rounded edge (Paul,
      // 2026-12-21). The row's padding holds each corner's remove.
      style={[
        styles.strip,
        edge !== "own" && styles.stripBox,
        edge === "box-top" && styles.stripBoxTop,
      ]}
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
              style={[styles.slot, styles.frame]}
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
            <PictureRemove
              label={COMPOSER_WORDS.removeFile(name)}
              track="composer-uploads: remove"
              onPress={() => onRemove(photo.key)}
            />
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
          style={[styles.slot, styles.frame]}
          testID="composer-upload-pending"
        >
          <View style={styles.grey}>
            <UploadRing progress={0} />
          </View>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

/** The remove on the corner of a picture waiting in the box: a photo, a GIF. */
export function PictureRemove({
  label,
  track,
  disabled = false,
  onPress,
}: {
  label: string;
  /** Its recorded name (`press-name.ts`): the label names the picture. */
  track: string;
  /** While it is on its way with Send. */
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={REMOVE_REACH}
      onPress={onPress}
      style={({ pressed }) => [styles.remove, pressed && styles.held]}
    >
      <Symbol name={anatomy.glyph.remove} size="small" tint={color.text} />
    </Pressable>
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

const styles = StyleSheet.create({
  strip: { flexGrow: 0, overflow: "hidden" },
  // Out over the chat box's inset to its edges, and its top corners.
  stripBox: { marginHorizontal: -anatomy.inset },
  stripBoxTop: {
    marginTop: -anatomy.inset,
    borderTopLeftRadius: radius[anatomy.corner],
    borderTopRightRadius: radius[anatomy.corner],
  },
  row: {
    gap: anatomy.uploadGap,
    // Room for the corner's remove, which stands half outside the tile, and
    // the tiles' start level with the words under them.
    paddingTop: space[1.5],
    paddingRight: space[1.5],
    paddingLeft: anatomy.fieldStart - anatomy.inset,
  },
  rowBox: {
    paddingRight: anatomy.inset + space[1.5],
    paddingLeft: anatomy.fieldStart,
  },
  rowBoxTop: { paddingTop: anatomy.inset + space[1.5] },
  slot: { width: anatomy.uploadTile, height: anatomy.uploadTile },
  frame: {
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

/** The room round a picture waiting in the box, and its frame: a GIF's too. */
export const waitingPicture = { room: styles.row, frame: styles.frame };
