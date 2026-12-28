import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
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
import { recorderMeetingId } from "@repo/hooks/recorder-machine";
import { recordingBarView } from "@repo/hooks/recorder-row-view";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import { useRolePreview } from "@/lib/role-preview-store";
import { useRestartToUpdate } from "@/lib/updates/update-ready";
import { color, layer, opacity, size, space, text } from "@repo/theme/phone";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { Button } from "@repo/ui/phone/button";
import { HeaderMarks, useHeaderHostsMarks } from "@repo/ui/phone/header-marks";
import { useAccent } from "@repo/ui/phone/around";
import { StatusMark } from "../ui/status-mark";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { eventPath, minutesPath, SHELL_PATHS } from "./places";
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
    /** Where its controls are: the meeting's page, or its minutes. */
    path: string;
    /** Which of the two, to a screen reader. */
    hint: string;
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
  const params = useGlobalSearchParams<{ id?: string | string[] }>();
  const { state } = useMeetingRecorder();
  const connection = connectionIndicator(
    useConnection().state,
    useOpenChatTransport(),
  );
  const view = recordingBarView(state);
  const meetingId = recorderMeetingId(state);
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  // The event whose page holds the recorder (#8045); minutes with no
  // event, and a recording begun before the page held it, open by their
  // minutes, whose own page holds it then.
  const eventId =
    state.phase !== "idle" ? (state.subject.eventId ?? null) : null;
  // The mark steps aside where that meeting's own controls are on screen.
  const onItsScreen =
    (pathname === LEGACY_MINUTES_PATH && first(params.id) === meetingId) ||
    (eventId !== null
      ? pathname === SHELL_PATHS.event && first(params.id) === eventId
      : pathname === SHELL_PATHS.minutes && first(params.id) === meetingId);
  const recording =
    view !== null && meetingId !== null && !onItsScreen
      ? {
          description: view.description,
          live: view.dot === "live",
          path: eventId !== null ? eventPath(eventId) : minutesPath(meetingId),
          hint:
            eventId !== null
              ? RECORDING_SCREEN_WORDS.markHint
              : MEETING_RECORDER_COPY.barHint,
        }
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
 * Hands every header the app's status mark (`HeaderMarks`), which it
 * draws beside its menu (Paul's pick, 2026-12-15: "Symbol beside the
 * menu", and "Every status pill" moves to it). It replaced the pills that
 * floated over the top of every new screen, which covered a
 * conversation's title once its header became glass.
 *
 * The connection's sentence is announced once here as it changes, rather
 * than by each header that draws the mark, so a screen reader hears it
 * once however many screens are mounted. While an officer previews a
 * role, the View as bar would cover a header's mark, so the mark floats
 * under the bar instead (`StatusLayer`).
 */
export function StatusMarksProvider({ children }: { children: ReactNode }) {
  const marks = useMarks();
  const any = hasMarks(marks);
  const previewing = useRolePreview() !== null;
  const said = marks.connection?.description ?? null;
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  // The mark reads the states itself, so a recording's clock or a changed
  // sentence redraws the mark, not every header.
  const mark = useMemo(
    () => (any && !previewing ? <StatusMarkSlot /> : null),
    [any, previewing],
  );
  return <HeaderMarks.Provider value={mark}>{children}</HeaderMarks.Provider>;
}

type Item = {
  key: "recording" | "connection" | "presidency" | "update";
  symbol: SymbolName;
  tint: string;
  /** Its words: the mark's name, and its line in the list. */
  words: string;
  hint?: string;
  /** What a press on it does, when it goes somewhere rather than opening its words. */
  go?: () => void;
};

/**
 * One mark, however many states there are, so a header never gives more
 * than one button's room to them and its title never gives way to a row
 * of them. It wears the most pressing state's symbol: a recording (the
 * microphone is on), then the connection, then a vacant presidency, then
 * an update. A second state shows as a dot in its colour on the round's
 * edge. A press on a lone recording or presidency goes where it lives; any
 * other press opens the states beside the mark, each on its own line with
 * what it offers.
 */
function StatusMarkSlot() {
  const marks = useMarks();
  const router = useRouter();
  const accent = useAccent();
  const [claiming, setClaiming] = useState(false);
  const mark = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const { connection, presidency, recording, update } = marks;
  const items: Item[] = [];
  if (recording)
    items.push({
      key: "recording",
      symbol: "mic",
      tint: recording.live ? color.bad : color.warn,
      words: recording.description,
      hint: recording.hint,
      go: () => {
        setAt(null);
        router.push(recording.path);
      },
    });
  if (connection)
    items.push({
      key: "connection",
      symbol: CONNECTION_SYMBOLS[connection.tone],
      tint: connection.tone === "danger" ? color.bad : color.warn,
      words: connection.description,
    });
  if (presidency.eligible)
    items.push({
      key: "presidency",
      symbol: "problem",
      tint: color.warn,
      words: PRESIDENCY_CLAIM_WORDS.title,
      hint: PRESIDENCY_CLAIM_WORDS.claim,
      go: () => {
        setAt(null);
        setClaiming(true);
      },
    });
  if (update.shown)
    items.push({
      key: "update",
      symbol: "restart",
      tint: accent.text,
      words: RESTART_TO_UPDATE_WORDS.restart,
    });
  // What is open is what was pressed: a change to any state (a sentence
  // that flapped, an update that went quiet) closes it, so it never comes
  // back by itself over whatever the member has moved on to.
  const said = items.map((item) => `${item.key}:${item.words}`).join("|");
  const [openOn, setOpenOn] = useState(said);
  if (openOn !== said) {
    setOpenOn(said);
    setAt(null);
  }
  const lead = items[0];
  if (!lead) return null;
  const lone = items.length === 1;
  const sheet = claiming ? (
    <PresidencyClaimSheet
      open
      onClose={() => setClaiming(false)}
      presidency={presidency}
    />
  ) : null;
  return (
    <>
      <StatusMark
        ref={mark}
        symbol={lead.symbol}
        tint={lead.tint}
        also={lone ? undefined : items[1]?.tint}
        label={items.map((item) => item.words).join(". ")}
        hint={lone ? lead.hint : undefined}
        expanded={lone && lead.go ? undefined : at !== null}
        onPress={
          lone && lead.go ? lead.go : () => openBeside(mark.current, setAt)
        }
      />
      <Popover
        at={at}
        label={lone ? lead.words : undefined}
        onClose={() => setAt(null)}
      >
        <View style={styles.list}>
          {items.map((item) => (
            <View key={item.key} style={styles.item}>
              <StatusLine item={item} />
              {item.key === "update" ? (
                <View style={styles.choices}>
                  <Button
                    label={CONTROL_WORDS.dismiss}
                    says={`${CONTROL_WORDS.dismiss}. ${RESTART_TO_UPDATE_WORDS.dismissHint}`}
                    onPress={() => {
                      setAt(null);
                      update.dismiss();
                    }}
                  />
                  <Button
                    variant="main"
                    label={RESTART_TO_UPDATE_WORDS.restartButton}
                    track={RESTART_TO_UPDATE_WORDS.restart}
                    says={`${RESTART_TO_UPDATE_WORDS.restart}. ${RESTART_TO_UPDATE_WORDS.restartHint}`}
                    onPress={update.restart}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </Popover>
      {sheet}
    </>
  );
}

/** One state in the open list: its symbol and its words, a button when it goes somewhere. */
function StatusLine({ item }: { item: Item }) {
  const words = (
    <>
      <Symbol name={item.symbol} size="small" tint={item.tint} />
      <Text style={styles.words}>{item.words}</Text>
    </>
  );
  if (!item.go) return <View style={styles.line}>{words}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.words}
      accessibilityHint={item.hint}
      onPress={item.go}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      {words}
    </Pressable>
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
  // Under the View as bar, which would cover a header's mark, it floats.
  const floats = any && (previewing || !hosted);
  if (!previewing && !floats) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.layer, { top: insets.top + space[1] }]}
    >
      {previewing ? <RolePreviewBar /> : null}
      {floats ? (
        <View pointerEvents="box-none" style={styles.corner}>
          <StatusMarkSlot />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[2], padding: space[1.5], maxWidth: size.hoverWord },
  item: { gap: space[2] },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.touch,
  },
  pressed: { opacity: opacity.pressed },
  words: { ...text("small"), color: color.text, flexShrink: 1 },
  // Wraps, so large text stacks the buttons rather than pushing one out of
  // the bubble.
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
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
