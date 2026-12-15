import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, StyleSheet, Text, View } from "react-native";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { MEETING_RECORDER_NOTICE, meetingRecorderClock } from "@repo/validation";
import type { PipelineStep } from "@/lib/minutes/recorder/row-view";
import type { RecorderNotice } from "@/lib/minutes/recorder/use-recorder-row";
import { color, motion, opacity, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { useUi } from "../ui/provider";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";

/**
 * The recorder's pieces, drawn wherever a recording is (#7282, #7947): on
 * the recording screen and in a meeting page's header while this phone
 * records it (Paul, 2026-12-15).
 */

const full = opacity.shown;
const dim = opacity.disabled;
/** The header's level: the last readings, so it fits beside the clock. */
const COMPACT_SAMPLES = 8;

/**
 * The recording notice (`spec/behavior/meetings.md` § Recording notice),
 * the new tree's sheet of today's: the rule, the words to read out, what
 * happens to the recording, and the tick that the room was told, before
 * Start recording. Each time Record asks, it opens untold.
 */
export function NoticeSheet({ notice }: { notice: RecorderNotice | null }) {
  const [open, setOpen] = useState(false);
  const [told, setTold] = useState(false);
  // The highest count it has opened for: only a new press opens it, never
  // Record coming back after a moment unavailable (the count reads 0 then).
  const [seen, setSeen] = useState(0);
  if (notice && notice.asked > seen) {
    setSeen(notice.asked);
    setOpen(true);
    setTold(false);
  }
  if (!notice) return null;
  const words = notice.onPhone
    ? MEETING_RECORDER_NOTICE.onPhone
    : MEETING_RECORDER_NOTICE;
  return (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      label={MEETING_RECORDER_NOTICE.heading}
    >
      <View style={styles.notice}>
        <Text accessibilityRole="header" style={styles.noticeTitle}>
          {MEETING_RECORDER_NOTICE.heading}
        </Text>
        <Text style={styles.noticeText}>{MEETING_RECORDER_NOTICE.rule}</Text>
        <View style={styles.script}>
          <Text style={styles.status}>
            {MEETING_RECORDER_NOTICE.scriptLabel}
          </Text>
          <Text style={styles.noticeText}>{words.script}</Text>
        </View>
        <Text style={styles.status}>
          {`${words.whatHappens} ${MEETING_RECORDER_NOTICE.standards}`}
        </Text>
        <Text style={styles.status}>
          {MEETING_RECORDER_NOTICE.limit(notice.maxSeconds)}
        </Text>
        <Checkbox checked={told} onCheckedChange={setTold}>
          {MEETING_RECORDER_NOTICE.confirmLabel}
        </Checkbox>
        <Button
          variant="main"
          label={MEETING_RECORDER_NOTICE.start}
          unmet={told ? null : MEETING_RECORDER_NOTICE.unconfirmedWord}
          onPress={() => {
            setOpen(false);
            notice.start();
          }}
        />
      </View>
    </Sheet>
  );
}

/** Recording: a red dot that breathes; paused: grey and still. */
export function LiveDot({ paused }: { paused: boolean }) {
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
        paused
          ? RECORDING_SCREEN_WORDS.paused
          : RECORDING_SCREEN_WORDS.recording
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
 * The steps from the end of a recording to its draft, ticked off as they
 * finish (Paul, 2026-11-17: "Show me, not tell me"): a check for a step
 * done, a moving sign on the one running, a hollow ring for one to come.
 */
export function Steps({
  steps,
  seconds,
}: {
  steps: readonly PipelineStep[];
  seconds: number | null;
}) {
  return (
    <View style={styles.steps} accessibilityLiveRegion="polite">
      {steps.map((step) => (
        <View key={step.key} style={styles.step}>
          <View style={styles.stepMark}>
            {step.state === "done" ? (
              <Symbol name="check" tint={color.text} />
            ) : step.state === "active" ? (
              <ActivityIndicator size="small" color={color.text} />
            ) : (
              <View style={styles.stepWaiting} />
            )}
          </View>
          <Text
            style={[
              styles.stepLabel,
              step.state === "waiting" && styles.stepLabelWaiting,
            ]}
          >
            {step.key === "recorded" && step.state === "done" && seconds
              ? `${step.label} · ${meetingRecorderClock(seconds)}`
              : step.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The line that shows sound is coming in (R7Phones 6): the last two
 * seconds' loudness as bars that rise with a voice. Where the recorder
 * gives no reading, a still line, since the clock already moves.
 */
export function Level({
  samples,
  compact = false,
}: {
  samples: readonly number[] | null;
  /** The header's: its last few readings, a control tall. */
  compact?: boolean;
}) {
  const shown = compact && samples ? samples.slice(-COMPACT_SAMPLES) : samples;
  const tall = compact ? size.control : size.controlLarge;
  return (
    <View
      style={[styles.level, compact && styles.levelCompact]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {(shown ?? []).map((level, index) => (
        <View
          key={index}
          style={[
            styles.bar,
            { height: size.dot + level * (tall - size.dot) },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  liveDot: {
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    backgroundColor: color.bad,
  },
  liveDotPaused: { backgroundColor: color.textMuted },
  steps: { alignSelf: "stretch", gap: space[3], paddingTop: space[2] },
  step: { flexDirection: "row", alignItems: "center", gap: space[3] },
  stepMark: {
    width: size.icon,
    height: size.icon,
    alignItems: "center",
    justifyContent: "center",
  },
  stepWaiting: {
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.textFaint,
  },
  stepLabel: { ...text("body"), color: color.text },
  stepLabelWaiting: { color: color.textMuted },
  level: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    height: size.controlLarge,
  },
  levelCompact: { height: size.control },
  bar: {
    width: size.dot,
    borderRadius: radius.chip,
    backgroundColor: color.text,
  },
  status: { ...text("meta"), color: color.textMuted },
  notice: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[4],
  },
  noticeTitle: { ...text("heading"), color: color.text },
  noticeText: { ...text("body"), color: color.text },
  script: {
    gap: space[1],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    padding: space[3],
  },
});
