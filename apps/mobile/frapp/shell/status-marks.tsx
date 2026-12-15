import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import {
  CONNECTION_SYMBOLS,
  CONTROL_WORDS,
  type ConnectionIndicator,
  MEETING_RECORDER_COPY,
  PRESIDENCY_CLAIM_WORDS,
  RESTART_TO_UPDATE_WORDS,
  connectionIndicator,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { recordingBarView } from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import { useRolePreview } from "@/lib/role-preview-store";
import { useRestartToUpdate } from "@/lib/updates/update-ready";
import { color, layer, size, space, text } from "../theme";
import { Beside, type Box, openBeside } from "../ui/beside";
import { Button } from "../ui/button";
import { HeaderMarks, useHeaderHostsMarks } from "../ui/header-marks";
import { useAccent } from "../ui/provider";
import { StatusMark } from "../ui/status-mark";
import { RECORDING_MEETING_PARAM, recordingPath, SHELL_PATHS } from "./places";
import { PresidencyClaimSheet } from "./presidency-claim";
import { RolePreviewBar } from "./role-preview-bar";

// Today's minutes screen, where the recording's mark still steps aside
// while legacy exists (its own recorder row is on screen there).
const LEGACY_MINUTES_PATH = "/minutes-details";

type Marks = {
  connection: ConnectionIndicator | null;
  recording: {
    description: string;
    live: boolean;
    meetingId: string;
  } | null;
  presidency: ReturnType<typeof usePresidencyClaim>;
  update: ReturnType<typeof useRestartToUpdate>;
};

/**
 * What the app has to say over every new screen, each by today's rule:
 * the connection when it is not fine (`connectionIndicator`), the
 * recording for as long as this phone records a meeting
 * (`recordingBarView`; `spec/behavior/meetings.md` § Recording notice),
 * a vacant presidency to the officer who may claim it
 * (`usePresidencyClaim`, #7517), and an over-the-air update once it has
 * downloaded (`lib/updates/update-ready.ts`, #7103).
 */
function useMarks(): Marks {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{
    id?: string | string[];
    [RECORDING_MEETING_PARAM]?: string | string[];
  }>();
  const { state } = useMeetingRecorder();
  const connection = connectionIndicator(
    useConnection().state,
    useOpenChatTransport(),
  );
  const view = recordingBarView(state);
  const meetingId = recorderMeetingId(state);
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  // The mark steps aside where that meeting's own controls are on screen.
  const onItsScreen =
    (pathname === LEGACY_MINUTES_PATH && first(params.id) === meetingId) ||
    (pathname === SHELL_PATHS.recording &&
      first(params[RECORDING_MEETING_PARAM]) === meetingId);
  const recording =
    view !== null && meetingId !== null && !onItsScreen
      ? { description: view.description, live: view.dot === "live", meetingId }
      : null;
  return {
    connection,
    recording,
    presidency: usePresidencyClaim(),
    update: useRestartToUpdate(),
  };
}

function hasMarks(marks: Marks): boolean {
  return (
    marks.connection !== null ||
    marks.recording !== null ||
    marks.presidency.eligible ||
    marks.update.shown
  );
}

/**
 * Hands every header the app's status marks (`HeaderMarks`), which each
 * draws before its menu (Paul's pick, 2026-12-15: "Symbol beside the
 * menu", and "Every status pill" moves to it). They replaced the pills
 * that floated over the top of every new screen, which covered a
 * conversation's title once its header became glass.
 *
 * The connection's sentence is announced once here as it changes, rather
 * than by each header that draws the mark, so a screen reader hears it
 * once however many screens are mounted.
 */
export function StatusMarksProvider({ children }: { children: ReactNode }) {
  const marks = useMarks();
  const any = hasMarks(marks);
  const said = marks.connection?.description ?? null;
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  // The row reads the marks itself, so a recording's clock or a changed
  // sentence redraws the row, not every header.
  const row = useMemo(() => (any ? <StatusMarkRow /> : null), [any]);
  return <HeaderMarks.Provider value={row}>{children}</HeaderMarks.Provider>;
}

/**
 * The marks in a row, most pressing nearest the menu: an update, the
 * presidency, the recording, then the connection.
 */
export function StatusMarkRow() {
  const marks = useMarks();
  const router = useRouter();
  const accent = useAccent();
  const [claiming, setClaiming] = useState(false);
  const update = useRef<View>(null);
  const connection = useRef<View>(null);
  const [updateAt, setUpdateAt] = useState<Box | null>(null);
  const [sentenceAt, setSentenceAt] = useState<Box | null>(null);
  const { presidency, recording } = marks;
  // A bubble open on something that has gone, or changed, closes.
  const said = marks.connection?.description ?? null;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const sentenceOpen = sentenceAt !== null && said !== null && openFor === said;
  return (
    <View style={styles.row}>
      {marks.update.shown ? (
        <>
          <StatusMark
            ref={update}
            symbol="restart"
            tint={accent.text}
            label={RESTART_TO_UPDATE_WORDS.restart}
            expanded={updateAt !== null}
            onPress={() => openBeside(update.current, setUpdateAt)}
          />
          <Beside
            at={updateAt}
            label={RESTART_TO_UPDATE_WORDS.restart}
            onClose={() => setUpdateAt(null)}
          >
            <View style={styles.choices}>
              <Button
                size="base"
                label={CONTROL_WORDS.dismiss}
                accessibilityLabel={`${CONTROL_WORDS.dismiss}. ${RESTART_TO_UPDATE_WORDS.dismissHint}`}
                onPress={() => {
                  setUpdateAt(null);
                  marks.update.dismiss();
                }}
              />
              <Button
                size="base"
                variant="main"
                symbol="restart"
                label={RESTART_TO_UPDATE_WORDS.restart}
                onPress={marks.update.restart}
              />
            </View>
          </Beside>
        </>
      ) : null}
      {presidency.eligible ? (
        <>
          <StatusMark
            symbol="problem"
            tint={color.warn}
            label={PRESIDENCY_CLAIM_WORDS.title}
            hint={PRESIDENCY_CLAIM_WORDS.claim}
            onPress={() => setClaiming(true)}
          />
          {claiming ? (
            <PresidencyClaimSheet
              open
              onClose={() => setClaiming(false)}
              presidency={presidency}
            />
          ) : null}
        </>
      ) : null}
      {recording ? (
        <StatusMark
          symbol="mic"
          tint={recording.live ? color.bad : color.warn}
          label={recording.description}
          hint={MEETING_RECORDER_COPY.barHint}
          onPress={() => router.push(recordingPath(recording.meetingId, null))}
        />
      ) : null}
      {marks.connection ? (
        <>
          <StatusMark
            ref={connection}
            symbol={CONNECTION_SYMBOLS[marks.connection.tone]}
            tint={marks.connection.tone === "danger" ? color.bad : color.warn}
            label={marks.connection.description}
            expanded={sentenceOpen}
            onPress={() => {
              setOpenFor(said);
              openBeside(connection.current, setSentenceAt);
            }}
          />
          <Beside
            at={sentenceOpen ? sentenceAt : null}
            label={marks.connection.label}
            onClose={() => setSentenceAt(null)}
          >
            <Text style={styles.sentence}>{marks.connection.description}</Text>
          </Beside>
        </>
      ) : null}
    </View>
  );
}

/**
 * What the shell draws over every new screen and every open layer: the
 * View as bar while an officer previews a role (#7552; a mode, so a bar,
 * not a mark), and the status marks floating at the top corner while no
 * header in front draws them (a screen with no header, or one still
 * coming in), so they are never missing.
 */
export function StatusLayer() {
  const insets = useSafeAreaInsets();
  const previewing = useRolePreview() !== null;
  const hosted = useHeaderHostsMarks();
  const any = hasMarks(useMarks());
  const floats = any && !hosted;
  if (!previewing && !floats) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, { top: insets.top + space[1] }]}
    >
      {previewing ? <RolePreviewBar /> : null}
      {floats ? (
        <View pointerEvents="box-none" style={styles.corner}>
          <StatusMarkRow />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  choices: { flexDirection: "row", alignItems: "center", gap: space[2] },
  sentence: {
    ...text("small"),
    color: color.text,
    maxWidth: size.hoverWord,
    padding: space[1.5],
  },
  layer: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    zIndex: layer.toast,
    elevation: layer.toast,
  },
  corner: { alignSelf: "flex-end" },
});
