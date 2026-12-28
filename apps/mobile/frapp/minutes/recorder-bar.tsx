import { type ReactNode, useEffect } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import {
  RECORDING_SCREEN_WORDS,
  type useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import {
  CONTROL_WORDS,
  MEETING_NOTES_MAX_LENGTH,
  MEETING_RECORDER_COPY,
} from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import type { RecorderBarView } from "@repo/hooks/recorder-bar-view";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { Option, Round } from "@repo/ui/phone/bar-middle";
import { DropFoot, dropParts } from "../ui/drop-foot";
import { DropWords } from "../ui/drop-words";
import { Layer } from "@repo/ui/phone/layer";
import { SendButton } from "../ui/send-button";
import { Symbol } from "@repo/ui/phone/symbol";
import { BAR_WORD_MAX_SCALE } from "@repo/ui/phone/stands-on";
import { Level, LiveDot, StillLevel } from "./recorder-parts";

type RecorderProps = {
  view: RecorderBarView;
  /** The room's last readings (`useRecorderLevels`). */
  levels: readonly number[] | null;
  /** Opens the note box, where a note can be taken; absent where it can't. */
  onNote?: () => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  onSettings: () => void;
  /** Puts the refused microphone's bar away. */
  onDismiss: () => void;
};

/**
 * The recorder, as what the bar holds on a meeting's page while this phone
 * records it (#8045; Paul, 2026-12-15: the recorder in the header "takes
 * too much space", "put the recording at the bottom"), so it is where Start
 * minutes was a moment before.
 *
 * What it holds is `recorderBarView`'s kind
 * (`@repo/hooks/recorder-bar-view`): the clock, the room's level, a note and
 * Pause while it records; Resume and End meeting once paused; the same shape
 * greyed from the press until the microphone opens. When nothing is being
 * recorded and the officer didn't ask for that (another app holds the
 * microphone, it never opened, the phone refuses it), it says which, in the
 * warning colour, with the way on beside it. A taken microphone keeps End
 * meeting too: Resume can't succeed while the other app holds it, and what
 * was recorded must still be savable.
 *
 * Where Pause was, at the bar's end, only Resume takes its place, so a second
 * press there never ends the meeting: End meeting is the bar's main button
 * only where nothing was paused.
 */
export function recorderBar(
  props: RecorderProps,
): Pick<BarAsks, "holds" | "main"> {
  const { view, onEnd, onSettings } = props;
  const holds = <Recorder {...props} />;
  switch (view.kind) {
    case "stalled":
      return {
        holds,
        main: { label: RECORDING_SCREEN_WORDS.endMeeting, onPress: onEnd },
      };
    case "mic_off":
      return {
        holds,
        main: { label: RECORDING_SCREEN_WORDS.settings, onPress: onSettings },
      };
    default:
      return { holds };
  }
}

/**
 * The level is the first thing to give way on a narrow phone; every control
 * keeps its size.
 */
function Recorder({
  view,
  levels,
  onNote,
  onPause,
  onResume,
  onEnd,
  onDismiss,
}: RecorderProps) {
  switch (view.kind) {
    case "starting":
    case "recording": {
      const live = view.kind === "recording";
      return (
        <>
          <View style={styles.lead}>
            <LiveDot
              paused={!live}
              label={live ? undefined : MEETING_RECORDER_COPY.checking}
            />
            <Clock>{view.clock}</Clock>
          </View>
          <View style={styles.level}>
            {live ? <Level samples={levels} /> : <StillLevel />}
          </View>
          {/* Grey in their place until the microphone is open, so nothing
              moves when it is (Paul's pending rule). */}
          <View
            style={[styles.controls, !live && styles.held]}
            pointerEvents={live ? "auto" : "none"}
            accessibilityElementsHidden={!live}
            importantForAccessibility={live ? "auto" : "no-hide-descendants"}
          >
            {onNote ? (
              <Round
                symbol="edit"
                label={RECORDING_SCREEN_WORDS.addNote}
                onPress={onNote}
              />
            ) : null}
            <Round
              symbol="pause"
              label={RECORDING_SCREEN_WORDS.pause}
              onPress={onPause}
            />
          </View>
        </>
      );
    }
    case "paused":
    case "taken":
      return (
        <>
          {view.kind === "taken" ? (
            <Trouble
              title={RECORDING_SCREEN_WORDS.micInUse}
              meta={view.clock}
            />
          ) : (
            <View style={styles.lead}>
              <View
                accessible
                accessibilityLabel={RECORDING_SCREEN_WORDS.paused}
              >
                <Symbol name="pause" size="small" tint={color.textMuted} />
              </View>
              <Clock>{view.clock}</Clock>
            </View>
          )}
          <Option
            option={{
              label: RECORDING_SCREEN_WORDS.endMeeting,
              symbol: "done",
              onPress: onEnd,
            }}
          />
          <Round
            symbol="play"
            label={RECORDING_SCREEN_WORDS.resume}
            onPress={onResume}
          />
        </>
      );
    case "stalled":
      return (
        <View style={styles.fill}>
          <Trouble title={RECORDING_SCREEN_WORDS.micNotStarted} />
        </View>
      );
    case "mic_off":
      return (
        <>
          <View style={styles.fill}>
            <Trouble title={RECORDING_SCREEN_WORDS.micOff} />
          </View>
          {/* The way back to the page's own bar (Start minutes, Take
              attendance) for someone who won't change the setting. */}
          <Round
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            onPress={onDismiss}
          />
        </>
      );
  }
}

function Clock({ children }: { children: string }) {
  return (
    <Text accessibilityRole="timer" style={styles.clock}>
      {children}
    </Text>
  );
}

/** What is wrong, said once and read out when it appears. */
function Trouble({ title, meta }: { title: string; meta?: string }) {
  return (
    <View style={styles.trouble} accessibilityLiveRegion="polite">
      <Symbol name="problem" size="small" tint={color.warn} />
      <View style={styles.words}>
        <Text
          style={styles.title}
          numberOfLines={meta ? 1 : 2}
          maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
        >
          {title}
        </Text>
        {meta ? (
          <Text accessibilityRole="timer" style={styles.meta}>
            {meta}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The note box, over the keyboard (#8045; Paul,
 * 2026-12-15: the box in the list "doesn't expand" and slid behind the
 * keyboard). It opens from the bar's pencil or the list's Add a note, with
 * the keyboard already up. It grows with what is typed; Return is a new
 * line and the arrow saves the note, which lands in the list above with its
 * time. It stays open for the next note, as a chat's composer does, and
 * leaves with the keyboard, or by its X. What was typed and not saved stays in the box
 * for next time (`useRecordingScreen` holds it).
 *
 * While the recording goes on its foot still says so: the dot, the clock
 * and the level, or what is wrong, since the box covers the bar.
 */
export function NoteComposer({
  screen,
  view,
  levels,
  onAdded,
  onClose,
}: {
  screen: ReturnType<typeof useRecordingScreen>;
  /** The recorder's bar under the box, or null when nothing records. */
  view: RecorderBarView | null;
  levels: readonly number[] | null;
  /** A note was added to the list. */
  onAdded: () => void;
  onClose: () => void;
}) {
  // Android's back puts the keyboard away without the field losing focus.
  useEffect(() => {
    const hidden = Keyboard.addListener("keyboardDidHide", onClose);
    return () => hidden.remove();
  }, [onClose]);
  const ready = screen.draft.trim().length > 0;
  return (
    <Layer onBack={onClose}>
      <KeyboardAvoidingArea
        atScreenBottom
        pointerEvents="box-none"
        style={styles.fill}
      >
        <View pointerEvents="none" style={styles.fill} />
        <DropFoot
          start={
            <Round
              symbol="close"
              label={CONTROL_WORDS.close}
              track="Close note"
              onPress={onClose}
            />
          }
          over={<ComposerMark view={view} levels={levels} />}
          after={
            <SendButton
              testID="save-note"
              label={RECORDING_SCREEN_WORDS.saveNote}
              ready={ready}
              why={null}
              glyph="send"
              inert={!ready}
              onPress={() => {
                if (screen.add()) onAdded();
              }}
            />
          }
        >
          <DropWords
            autoFocus
            onBlur={onClose}
            value={screen.draft}
            empty={screen.draft.length === 0}
            onChangeText={screen.write}
            placeholder={RECORDING_SCREEN_WORDS.addNote}
            accessibilityLabel={RECORDING_SCREEN_WORDS.addNoteLabel}
            maxLength={MEETING_NOTES_MAX_LENGTH}
          />
        </DropFoot>
      </KeyboardAvoidingArea>
    </Layer>
  );
}

/** The recorder's state over the note being written, small. */
function ComposerMark({
  view,
  levels,
}: {
  view: RecorderBarView | null;
  levels: readonly number[] | null;
}): ReactNode {
  if (!view || view.kind === "mic_off") return null;
  if (view.kind === "taken" || view.kind === "stalled") {
    return (
      <View
        style={[dropParts.line, styles.mark]}
        accessibilityLiveRegion="polite"
      >
        <Symbol name="problem" size="small" tint={color.warn} />
        <Text style={styles.markTrouble} numberOfLines={1}>
          {view.kind === "taken"
            ? RECORDING_SCREEN_WORDS.micInUse
            : RECORDING_SCREEN_WORDS.micNotStarted}
        </Text>
      </View>
    );
  }
  const live = view.kind === "recording";
  return (
    <View style={[dropParts.line, styles.mark]}>
      <LiveDot
        paused={!live}
        label={
          view.kind === "starting" ? MEETING_RECORDER_COPY.checking : undefined
        }
      />
      <Clock>{view.clock}</Clock>
      {live ? <Level samples={levels} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // It never gives way: on a narrow phone the level beside it does, so the
  // clock is always whole.
  lead: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[2],
    flexShrink: 0,
  },
  // What room is left, the readings at its end beside the controls.
  level: { flex: 1, alignItems: "flex-end" },
  // What is wrong gives way instead: these bars have no level, and their
  // buttons (End meeting, Settings) are the way out, so the words shorten
  // at a large text size and the buttons stay whole.
  trouble: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[2],
    flexShrink: 1,
  },
  clock: {
    ...text("body", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  controls: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  held: { opacity: opacity.disabled },
  words: { flexShrink: 1 },
  title: { ...text("body", "semibold"), color: color.text },
  meta: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  mark: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.control,
  },
  markTrouble: { ...text("label", "semibold"), color: color.warn },
});
