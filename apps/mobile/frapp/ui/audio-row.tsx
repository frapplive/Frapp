import { StyleSheet, Text, View } from "react-native";
import { MEETING_RECORDER_COPY, meetingRecorderClock } from "@repo/validation";
import { usePlayback } from "@/lib/minutes/playback/use-playback";
import { color, radius, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useAccent } from "@repo/ui/phone/around";

/**
 * A recording to play back in the new look (#7569): one play / pause, a
 * line of how far in, and the time, as Voice Memos lays out a recording's
 * row. Used for a meeting recording kept on this phone (#5289), which the
 * meeting's page offers to play before it is written out or deleted.
 * A screen reader steps the line fifteen seconds at a time. Draws nothing
 * where this build can't play audio.
 */
export function AudioRow({
  url,
  durationSeconds,
}: {
  url: string;
  durationSeconds: number;
}) {
  const accent = useAccent();
  const playback = usePlayback(url);
  if (!playback.available) return null;
  const whole = playback.duration ?? durationSeconds;
  const share = whole > 0 ? Math.min(1, playback.position / whole) : 0;
  const step = (by: number) =>
    playback.seek(Math.min(whole, Math.max(0, playback.position + by)));
  return (
    <View style={styles.row}>
      <IconButton
        symbol={playback.playing ? "pause" : "play"}
        label={
          playback.playing
            ? MEETING_RECORDER_COPY.pauseAudio
            : MEETING_RECORDER_COPY.playAudio
        }
        size="small"
        onPress={playback.toggle}
      />
      <View style={styles.body}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={MEETING_RECORDER_COPY.scrubAudio}
          accessibilityValue={{
            min: 0,
            max: Math.round(whole),
            now: Math.round(playback.position),
            text: meetingRecorderClock(playback.position),
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) =>
            step(
              event.nativeEvent.actionName === "increment"
                ? STEP_SECONDS
                : -STEP_SECONDS,
            )
          }
          style={styles.track}
        >
          {/* How far in, as a share of the line beside what is left. */}
          <View
            style={[
              styles.fill,
              { flexGrow: share, backgroundColor: accent.text },
            ]}
          />
          <View style={{ flexGrow: 1 - share }} />
        </View>
        <Text style={styles.time}>
          {`${meetingRecorderClock(playback.position)} / ${meetingRecorderClock(whole)}`}
        </Text>
        {playback.failed ? (
          <Text accessibilityRole="alert" style={[styles.time, styles.problem]}>
            {MEETING_RECORDER_COPY.audioGone}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** How far a screen reader's swipe moves through the recording. */
const STEP_SECONDS = 15;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    alignSelf: "stretch",
  },
  body: { flex: 1, gap: space[1] },
  track: {
    flexDirection: "row",
    height: space[1],
    borderRadius: radius.full,
    overflow: "hidden",
    backgroundColor: color.line,
  },
  fill: { height: space[1] },
  time: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  problem: { color: color.bad },
});
