import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SignetTokens } from "@repo/theme/signet";
import { MEETING_RECORDER_COPY, meetingRecorderClock } from "@repo/validation";
import { PauseGlyph, PlayGlyph } from "@/components/control-glyphs";
import { RoundControl } from "@/components/minutes/recorder-controls";
import { useChapterBranding } from "@/lib/chapter-branding";
import { usePlayback } from "@/lib/minutes/playback/use-playback";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * The meeting's recording, played back on its minutes while the officer
 * checks the draft (Paul, 2026-11-17: "Keep audio until minutes are
 * posted"), from the server's signed link, or from the file on this phone
 * where it couldn't be written out (#5289). One round play / pause, a track of how far in, and the time, as
 * Voice Memos and Otter lay out a recording's row. Draws nothing where this
 * build can't play audio.
 */
export function RecordingPlayer({
  url,
  durationSeconds,
}: {
  url: string;
  durationSeconds: number;
}) {
  const { tokens } = useFrappTheme();
  const { accent } = useChapterBranding();
  const styles = createStyles(tokens);
  const playback = usePlayback(url);
  const width = useRef(0);
  if (!playback.available) return null;

  const whole = playback.duration ?? durationSeconds;
  const share = whole > 0 ? Math.min(1, playback.position / whole) : 0;
  const seekTo = (x: number) => {
    if (width.current <= 0 || whole <= 0) return;
    playback.seek(Math.min(1, Math.max(0, x / width.current)) * whole);
  };
  const ink = tokens.color.text.foreground;
  return (
    <View style={styles.row}>
      <RoundControl
        label={
          playback.playing
            ? MEETING_RECORDER_COPY.pauseAudio
            : MEETING_RECORDER_COPY.playAudio
        }
        onPress={playback.toggle}
      >
        {playback.playing ? (
          <PauseGlyph color={ink} size={20} />
        ) : (
          <PlayGlyph color={ink} size={20} />
        )}
      </RoundControl>
      <View style={styles.body}>
        {/* Drag or tap along it to move through the recording; a screen
            reader steps it fifteen seconds at a time. */}
        <View
          style={styles.hit}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={MEETING_RECORDER_COPY.scrubAudio}
          accessibilityValue={{
            min: 0,
            max: Math.round(whole),
            now: Math.round(playback.position),
            text: meetingRecorderClock(playback.position),
          }}
          accessibilityActions={[
            { name: "increment" },
            { name: "decrement" },
          ]}
          onAccessibilityAction={(event) =>
            playback.seek(
              Math.min(
                whole,
                playback.position +
                  (event.nativeEvent.actionName === "increment"
                    ? SCRUB_STEP_SECONDS
                    : -SCRUB_STEP_SECONDS),
              ),
            )
          }
          onLayout={(event) => {
            width.current = event.nativeEvent.layout.width;
          }}
          onStartShouldSetResponder={() => whole > 0}
          onMoveShouldSetResponder={() => whole > 0}
          onResponderGrant={(event) => seekTo(event.nativeEvent.locationX)}
          onResponderMove={(event) => seekTo(event.nativeEvent.locationX)}
        >
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                { width: `${share * 100}%`, backgroundColor: accent },
              ]}
            />
          </View>
        </View>
        <Text style={styles.time}>
          {`${meetingRecorderClock(playback.position)} / ${meetingRecorderClock(whole)}`}
        </Text>
        {playback.failed ? (
          <Text style={[styles.time, styles.problem]}>
            {MEETING_RECORDER_COPY.audioGone}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** How far a screen reader's swipe moves through the recording. */
const SCRUB_STEP_SECONDS = 15;

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // A taller band to drag along than the 4pt line it draws.
    hit: {
      minHeight: 24,
      justifyContent: "center",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
    },
    body: {
      flex: 1,
      gap: tokens.spacing.xs,
    },
    track: {
      height: 4,
      borderRadius: 2,
      overflow: "hidden",
      backgroundColor: tokens.color.border.input,
    },
    fill: {
      height: 4,
    },
    time: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
      fontVariant: ["tabular-nums"],
    },
    problem: {
      color: tokens.color.semantic.destructiveText,
    },
  });
}
