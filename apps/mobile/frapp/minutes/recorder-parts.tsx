import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { MEETING_RECORDER_COPY } from "@repo/validation";
import type { RecordingStatus } from "@/lib/minutes/recorder/row-view";
import {
  RECORDER_LEVEL_SAMPLES,
  type RecorderNotice,
} from "@/lib/minutes/recorder/use-recorder-row";
import { color, motion, opacity, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { useUi } from "../ui/provider";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";

/**
 * The recorder's pieces, drawn wherever a recording is (#7282, #7947): in
 * the bar at the foot of a meeting's page while this phone records it, and
 * in the page's status once it has stopped (#8045).
 */

const full = opacity.shown;
const dim = opacity.disabled;

/**
 * The recording notice on the phone (`spec/behavior/meetings.md` §
 * Recording notice; Paul, 2026-12-15, #8045: "Shorten it as drawn"): one
 * question, the one thing recording does to everyone else, Not now and
 * Record. Pressing Record is the officer's word that the room knows.
 *
 * It opens at the press on Record, before the meeting's reads say whether
 * the recording will be written out or stay on this phone (Paul: five to
 * ten seconds with nothing on screen). Until they do (`notice` is null)
 * Record is grey in its place: a recording that could be written out is
 * never started as one kept on the phone (#5289).
 */
export function RecordAsk({
  open,
  onClose,
  notice,
}: {
  open: boolean;
  onClose: () => void;
  /** What Record will start, once the meeting's reads have settled it. */
  notice: RecorderNotice | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} label={RECORDING_SCREEN_WORDS.askTitle}>
      <View style={styles.notice}>
        <Text accessibilityRole="header" style={styles.noticeTitle}>
          {RECORDING_SCREEN_WORDS.askTitle}
        </Text>
        <Text style={styles.noticeText}>{RECORDING_SCREEN_WORDS.askLine}</Text>
        <View style={styles.noticeActions}>
          <Button label={RECORDING_SCREEN_WORDS.notNow} onPress={onClose} />
          <Button
            variant="main"
            symbol="mic"
            label={RECORDING_SCREEN_WORDS.record}
            pending={!notice}
            onPress={() => {
              if (!notice) return;
              onClose();
              notice.start();
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}

/** Recording: a red dot that breathes; paused: grey and still. */
export function LiveDot({
  paused,
  label,
}: {
  paused: boolean;
  /** Said in place of Recording or Paused: a start under way. */
  label?: string;
}) {
  const { reduceMotion } = useUi();
  const [fade] = useState(() => new Animated.Value(full));
  useEffect(() => {
    if (paused || reduceMotion) {
      fade.setValue(full);
      return;
    }
    // A slow breath, the signature class's pace each way.
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, {
          toValue: dim,
          duration: motion.signature.duration,
          useNativeDriver: true,
        }),
        Animated.timing(fade, {
          toValue: full,
          duration: motion.signature.duration,
          useNativeDriver: true,
        }),
      ]),
    );
    breathe.start();
    return () => breathe.stop();
  }, [fade, paused, reduceMotion]);
  return (
    <Animated.View
      accessible
      accessibilityLabel={
        label ??
        (paused
          ? RECORDING_SCREEN_WORDS.paused
          : RECORDING_SCREEN_WORDS.recording)
      }
      style={[
        styles.liveDot,
        paused && styles.liveDotPaused,
        { opacity: fade },
      ]}
    />
  );
}

/**
 * Where a stopped recording stands, as one row (#8045; Paul, 2026-12-15,
 * "as drawn"): a symbol and one line, and beneath it, while the minutes
 * are drafted, that a notification comes when they are ready (the server's
 * "Minutes drafted" push; there is no second one).
 */
export function StatusRow({ status }: { status: RecordingStatus }) {
  const words = MEETING_RECORDER_COPY.status;
  const line =
    status.kind === "sending"
      ? words.sending(status.percent)
      : status.kind === "drafting"
        ? words.drafting
        : words.offline;
  return (
    <View
      style={styles.statusRow}
      accessibilityLiveRegion="polite"
      // Said when the step changes, not at every percent of the send.
      accessible
      accessibilityLabel={
        status.kind === "sending"
          ? words.sending(null)
          : status.kind === "drafting"
            ? `${words.drafting}. ${words.draftingNote}`
            : words.offline
      }
    >
      <Symbol
        name={
          status.kind === "sending"
            ? "upload"
            : status.kind === "drafting"
              ? "minutes"
              : "cloudOff"
        }
        tint={color.textMuted}
      />
      <View style={styles.statusWords}>
        <Text style={styles.statusLine}>{line}</Text>
        {status.kind === "drafting" ? (
          <Text style={styles.statusNote}>{words.draftingNote}</Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The line that shows sound is coming in (R7Phones 6): the last two
 * seconds' loudness as bars that rise with a voice. Where the recorder
 * gives no reading, nothing, since the clock already moves.
 *
 * It is the first thing in the recorder bar to give way on a narrow phone:
 * the newest readings stay, and the ones that don't fit are left out whole
 * (see `styles.level`), never cut through.
 */
export function Level({ samples }: { samples: readonly number[] | null }) {
  const newestFirst = [...(samples ?? [])].reverse();
  return (
    <View
      style={styles.level}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {newestFirst.map((level, index) => (
        <View key={newestFirst.length - index} style={styles.slot}>
          <View
            style={[
              styles.bar,
              { height: size.dot + level * (size.control - size.dot) },
            ]}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * Where the level would be while nothing is being recorded (starting,
 * paused): a still, faint line of the same dots, so the bar keeps its
 * shape and nothing on it moves.
 */
export function StillLevel() {
  return (
    <View
      style={styles.level}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {STILL.map((key) => (
        <View key={key} style={styles.slot}>
          <View style={[styles.bar, styles.barStill]} />
        </View>
      ))}
    </View>
  );
}

const STILL = Array.from({ length: RECORDER_LEVEL_SAMPLES }, (_, index) => index);

const styles = StyleSheet.create({
  liveDot: {
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    backgroundColor: color.bad,
  },
  liveDotPaused: { backgroundColor: color.textMuted },
  statusRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingTop: space[2],
  },
  statusWords: { flex: 1, gap: space[0.5] },
  statusLine: { ...text("body"), color: color.text },
  statusNote: { ...text("meta"), color: color.textMuted },
  // One row a control tall, filled from the right with the newest reading
  // first. A reading that doesn't fit wraps to a second row, which the
  // strip's height hides, so a narrow bar shows fewer bars and no cut one.
  level: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    alignContent: "flex-start",
    columnGap: space[1],
    height: size.control,
    flexShrink: 1,
    overflow: "hidden",
  },
  // Each reading's place is a row tall, so every row of the strip is.
  slot: { height: size.control, justifyContent: "center" },
  barStill: { height: size.dot, backgroundColor: color.textFaint },
  bar: {
    width: size.dot,
    borderRadius: radius.chip,
    backgroundColor: color.text,
  },
  notice: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[4],
  },
  noticeTitle: { ...text("heading"), color: color.text },
  noticeText: { ...text("body"), color: color.textMuted },
  noticeActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
    paddingTop: space[2],
  },
});
