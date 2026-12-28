import { color, composerAnatomy, motion, size, space } from "@repo/theme/phone";
import { COMPOSER_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useUi } from "../around/around.phone";
import { LandingRing, useLanding } from "../landing/landing.phone";
import { phoneLook } from "../look/phone";
import { PictureMark } from "../picture-mark/picture-mark.phone";
import { pressTag } from "../press-name/press-name.phone";
import { ProgressRing } from "../progress/progress.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { waitingPictureLook } from "./waiting-picture.look";
import {
  RING,
  uploadDrawn,
  type UploadTilesProps,
  waitingGifDrawn,
  type WaitingGifProps,
  type WaitingUpload,
} from "./waiting-picture.model";

const ui = phoneLook(waitingPictureLook);
const FADE = motion.standard.duration;
const REMOVE_REACH = touchReach(size.icon, { width: size.icon });

/**
 * The photos and files waiting for the next send, inside the message box over
 * the words (#8179; Paul, 2026-12-17, after ChatGPT's, Gemini's and X's
 * boxes), in a row that scrolls sideways inside the glass, never past its
 * rounded edge (Paul, 2026-12-21). While one goes up it is grey, with a ring
 * in its middle that fills with what has gone up; once it is in, both fade.
 * Send stays grey until every one is in (the shared composer model).
 *
 * While the library or the camera is open, and while the phone copies the
 * photos out of it after it closes, one grey tile with its ring at its start
 * holds their place at the end (`pending`; Paul, 2026-12-19: the pick was
 * slow to show). The ring stays still, as every wait does.
 */
export function UploadTiles({
  uploads,
  pending = false,
  onRemove,
  onRetry,
}: UploadTilesProps & {
  /** Photos are on their way from the library or the camera. */
  pending?: boolean;
}) {
  const { reduceMotion } = useUi();
  const holding = ui("place", { of: "square" });
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.room}
      style={styles.strip}
    >
      {uploads.map((upload) => (
        <UploadTile
          key={upload.key}
          upload={upload}
          onRemove={() => onRemove(upload.key)}
          onRetry={onRetry && (() => onRetry(upload.key))}
        />
      ))}
      {pending ? (
        <Animated.View
          {...holding}
          entering={reduceMotion ? undefined : FadeIn.duration(FADE)}
          accessible
          accessibilityRole="image"
          accessibilityLabel={COMPOSER_WORDS.photosComing}
          accessibilityState={{ busy: true }}
        >
          <View {...ui("frame", { of: "square" })}>
            <View {...ui("cover")}>
              <ProgressRing share={composerAnatomy.uploadRingLeast} {...RING} />
            </View>
          </View>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

function UploadTile({
  upload,
  onRemove,
  onRetry,
}: {
  upload: WaitingUpload;
  onRemove: () => void;
  onRetry?: () => void;
}) {
  const { reduceMotion } = useUi();
  const drawn = uploadDrawn(upload, onRetry !== undefined);
  const frame = ui("frame", { of: "square" });
  // One press however it stands, so its picture and a screen reader's place on
  // it stay as it goes from sending to failed and back.
  return (
    <View {...ui("place", { of: "square" })}>
      <Pressable
        {...frame}
        accessibilityRole={drawn.retry ? "button" : "image"}
        accessibilityLabel={drawn.retry ? drawn.retrySays : drawn.says}
        accessibilityHint={(drawn.retry && upload.reason) || undefined}
        accessibilityState={{ busy: drawn.going }}
        accessibilityValue={
          drawn.going ? { min: 0, max: 100, now: drawn.percent } : undefined
        }
        disabled={!drawn.retry}
        onPress={onRetry}
      >
        {upload.picture ? (
          <Image
            source={{ uri: upload.picture }}
            style={styles.picture}
            contentFit="cover"
            accessible={false}
          />
        ) : (
          <View {...ui("file")}>
            <Symbol name="attachment" size="small" tint={color.textMuted} />
            <Text {...ui("fileName")} numberOfLines={1}>
              {drawn.says}
            </Text>
          </View>
        )}
        {drawn.covered ? (
          <Animated.View
            {...ui("cover")}
            exiting={reduceMotion ? undefined : FadeOut.duration(FADE)}
          >
            {drawn.going ? (
              <ProgressRing share={drawn.share} {...RING} />
            ) : drawn.retry ? (
              <Symbol name="retry" tint={color.bad} />
            ) : null}
          </Animated.View>
        ) : null}
        {upload.length ? (
          <PictureMark says="length" words={upload.length} />
        ) : null}
      </Pressable>
      <PictureRemove
        label={drawn.removeSays}
        track="composer-uploads: remove"
        onPress={onRemove}
      />
    </View>
  );
}

/** The remove on a waiting picture's corner. */
function PictureRemove({
  label,
  track,
  disabled = false,
  onPress,
}: {
  label: string;
  /** Its recorded name (`press-name`): the label names the picture. */
  track: string;
  /** While it is on its way with Send. */
  disabled?: boolean;
  onPress: () => void;
}) {
  const at = (pressed: boolean) =>
    ui("remove", { press: pressed ? "down" : undefined });
  return (
    <Pressable
      {...pressTag(track)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={REMOVE_REACH}
      onPress={onPress}
      style={({ pressed }) => [at(pressed).style, styles.corner]}
    >
      <Symbol
        name={composerAnatomy.glyph.remove}
        size="small"
        tint={color.text}
      />
    </Pressable>
  );
}

/**
 * The GIF waiting inside the message box until Send (#8565; Paul,
 * 2026-12-21). It waits as a photo does: the whole picture at its own shape,
 * where a photo's tile starts, in the same hairline and with the same remove.
 * A tap on it picks another in its place. `children` is the picture, playing
 * or held still.
 */
export function WaitingGif({
  card,
  picture,
  popKey,
  sending,
  still,
  onLand,
  onChange,
  onRemove,
  children,
}: WaitingGifProps & {
  /** Runs once as it lands: the words field takes the focus. */
  onLand?: () => void;
  children: ReactNode;
}) {
  const { pop, glow } = useLanding({ card, popKey, onLand });
  const {
    size: shape,
    changeSays,
    removeSays,
  } = waitingGifDrawn({ card, picture });
  const place = ui("place", {
    of: "whole",
    now: sending ? "sending" : undefined,
  });
  const frame = ui("frame", { of: "whole" });
  return (
    <View style={styles.room}>
      {/* Its landing fades it in, so what dims it is a view of its own. */}
      <Animated.View style={pop}>
        <View {...place}>
          <LandingRing glow={glow} around="tile" />
          <Pressable
            {...pressTag("composer-gif: change")}
            {...frame}
            accessibilityRole="button"
            accessibilityLabel={changeSays}
            accessibilityValue={
              picture.title ? { text: picture.title } : undefined
            }
            disabled={sending || !onChange}
            onPress={onChange}
            style={[frame.style, shape]}
          >
            {children}
            {still ? (
              <PictureMark says="kind" words={MESSAGE_WORDS.gifBadge} />
            ) : null}
          </Pressable>
          <PictureRemove
            label={removeSays}
            track="composer-gif: remove"
            disabled={sending}
            onPress={onRemove}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, overflow: "hidden" },
  // Clear of the glass's round corners, with room for a corner's remove,
  // which stands half outside its picture.
  room: {
    flexDirection: "row",
    gap: space[2],
    paddingTop: space[4],
    paddingHorizontal: space[4],
    paddingBottom: space[2],
  },
  picture: { width: "100%", height: "100%" },
  corner: { top: -space[1.5], right: -space[1.5] },
});
