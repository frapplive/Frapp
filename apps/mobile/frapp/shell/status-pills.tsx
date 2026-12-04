import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { MEETING_RECORDER_COPY, connectionIndicator } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { recordingBarView } from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import { color, layer, opacity, radius, size, space, text } from "../theme";

/** Where the minutes of a meeting open today; meetings' own stage rebuilds it. */
const MINUTES_PATH = "/minutes-details";

/**
 * What the app has to say over every new screen, as a pill at the top of
 * the window: the connection, when it is not fine, and the recording, for
 * as long as this phone records a meeting (`spec/behavior/meetings.md`
 * § Recording notice). They are the new tree's drawing of the current
 * app's two pills (`components/network-banner.tsx`,
 * `components/minutes/recording-bar.tsx`), which step aside under `/x`:
 * the same rules (`connectionIndicator`, `recordingBarView`), solid
 * floating layers in the new tokens. They take no layout, so nothing moves
 * when one comes or goes.
 *
 * The connection pill draws the short label, and a press opens the whole
 * sentence in place (a press again closes it), which is its name for a
 * screen reader: the phone's form of web's connection mark and the
 * sentence it opens (`spec/ui/resilience/connection-state.md`
 * § One indicator).
 *
 * A press on the recording opens that meeting's minutes, where the controls
 * are. That is today's screen until meetings are rebuilt (Stage 3), the
 * one current screen the new tree opens; back returns to the new one.
 */
export function StatusPills() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ id?: string | string[] }>();
  const { state } = useMeetingRecorder();
  const connection = connectionIndicator(
    useConnection().state,
    useOpenChatTransport(),
  );
  // Which sentence is open: a new thing to say shows closed again.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const said = connection?.description ?? null;
  const sentenceOpen = said !== null && openFor === said;
  const recording = recordingBarView(state);
  const meetingId = recorderMeetingId(state);
  const openId = Array.isArray(params.id) ? params.id[0] : params.id;
  const showsRecording =
    recording !== null &&
    meetingId !== null &&
    !(pathname === MINUTES_PATH && openId === meetingId);
  if (!connection && !showsRecording) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { top: insets.top + space[1] }]}
    >
      {connection ? (
        <Pressable
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityLabel={connection.description}
          accessibilityState={{ expanded: sentenceOpen }}
          onPress={() => setOpenFor(sentenceOpen ? null : said)}
          style={({ pressed }) => [
            styles.pill,
            sentenceOpen && styles.pillOpen,
            pressed && styles.pressed,
          ]}
        >
          <View
            style={[
              styles.dot,
              connection.tone === "danger" ? styles.dotBad : styles.dotWarn,
            ]}
          />
          <Text
            style={[styles.words, sentenceOpen && styles.sentence]}
            numberOfLines={sentenceOpen ? undefined : 1}
          >
            {sentenceOpen ? connection.description : connection.label}
          </Text>
        </Pressable>
      ) : null}
      {showsRecording ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording.description}
          accessibilityHint={MEETING_RECORDER_COPY.barHint}
          onPress={() =>
            router.push({ pathname: MINUTES_PATH, params: { id: meetingId } })
          }
          style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
        >
          <View
            style={[
              styles.dot,
              recording.dot === "live" ? styles.dotBad : styles.dotWarn,
            ]}
          />
          <Text style={styles.words} numberOfLines={1}>
            {recording.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    zIndex: layer.toast,
    elevation: layer.toast,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    maxWidth: "100%",
    minHeight: size.controlSmall,
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
  },
  // Open on its sentence: a rounded panel, since the words wrap.
  pillOpen: { borderRadius: radius.group, paddingVertical: space[2] },
  sentence: { flexShrink: 1 },
  pressed: { opacity: opacity.pressed },
  dot: {
    width: size.unreadDot,
    height: size.unreadDot,
    borderRadius: radius.full,
  },
  dotBad: { backgroundColor: color.bad },
  dotWarn: { backgroundColor: color.warn },
  words: {
    ...text("small"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
