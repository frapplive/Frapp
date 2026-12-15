import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useRouter } from "expo-router";
import {
  useMeeting,
  useMeetingDraft,
  useMeetingRecording,
  useMyPermissions,
} from "@repo/hooks";
import {
  RECORDING_SCREEN_WORDS,
  useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import {
  can,
  EVENT_AGENDA_ITEM_MAX,
  MEETING_RECORDER_NOTICE,
  meetingRecorderClock,
  recordingSentLabel,
} from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import {
  type PipelineStep,
  recordingPipeline,
  writeOutSettled,
} from "@/lib/minutes/recorder/row-view";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import {
  type RecorderNotice,
  useRecorderLevels,
  useRecorderRow,
} from "@/lib/minutes/recorder/use-recorder-row";
import { color, motion, opacity, radius, size, space, text } from "../theme";
import { eventPath, recordingPath } from "../shell/places";
import { useMeetGate } from "../ask/meet-sheet";
import { ActionBar } from "../ui/action-bar";
import { AudioRow } from "../ui/audio-row";
import { Button, IconButton } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Header } from "../ui/header";
import { useUi } from "../ui/provider";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, Skeleton, SkeletonLine } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * Recording a meeting on the phone (cutover 3B8, #7282; R7Phones 6): a
 * timer, a line that shows sound is coming in, the meeting and who is
 * shown it is being recorded, and the note-taker's own notes, each stamped
 * with its time, for what the recording will miss ("Kitchen crews vote: 31
 * to 5"). Pause and Finish sit together in the middle of the bar at its foot
 * (Paul, 2026-12-14, #7947): Pause a round icon, Finish the pill. A red dot
 * by the clock says it is live, with no word repeating the title. Finish
 * asks first, in the app's own dialog, then the screen stays to show the
 * four steps to a draft (recorded, uploaded, transcribed, drafted), the
 * upload as a ring that fills; Done goes back to the meeting whenever the
 * member likes, since the upload carries on without the screen (#7946).
 *
 * Pushed at `/x/recording?meeting=<minutes>` (`recordingPath`), from the
 * Minutes bar's Record (`&record=1`, which asks the recording notice at
 * once) and from the recording pill, whatever the recording's phase. Once
 * it isn't recording, the recorder row's own steps show here: a recording
 * kept on this phone plays back and has Delete and Write it out (which asks
 * Meet Frapp Intelligence first), and one uploading has Cancel (#7569). The recorder itself runs above the
 * screens (`lib/minutes/recorder`), so leaving here, locking the phone or
 * opening chat doesn't stop it; the pill shows it everywhere else.
 *
 * What only a phone can prove (the microphone, the lock screen, the level
 * line, the permission prompts) has not been seen on a device yet: its PR
 * lists the walkthrough a person owes it.
 */
export function RecordingScreen({
  meetingId,
  record = false,
  fromEvent = false,
}: {
  meetingId: string;
  record?: boolean;
  /** Pushed from the meeting's own page, so Back returns there. */
  fromEvent?: boolean;
}) {
  const router = useRouter();
  const meeting = useMeeting(meetingId);
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const ai = useAiSurfaces();
  const draft = meeting.data?.status === "draft" && meeting.data.can_edit;
  const recordingRead = useMeetingRecording(meetingId, {
    enabled: !!draft && ai.meetingNotes,
  });
  const server = (draft && ai.meetingNotes ? recordingRead.data : null) ?? null;
  // Write it out asks Meet Frapp Intelligence first where the officer hasn't
  // answered it (#7569), as today's minutes screen does; a No keeps the
  // recording on this phone (#5289), to write out or delete later.
  const { ensureConsent, consentSheet } = useMeetGate();
  const row = useRecorderRow({
    meetingId,
    eventName: meeting.data?.event_name ?? "",
    server,
    mayRecord:
      !!draft &&
      can("meetings:record", permissions) &&
      writeOutSettled(ai, ai.meetingNotes ? recordingRead : null),
    ensureConsent,
    autoRecord: record,
    // Another meeting's recording opens its own recording screen.
    openOther: (other) => router.replace(recordingPath(other, null)),
  });
  const screen = useRecordingScreen(meetingId, meeting.data?.event_id ?? null);
  const { state } = useMeetingRecorder();
  // A recording this phone holds for this meeting always has its controls
  // here, whatever the server says or hasn't said yet (no connection,
  // minutes posted from another device, transcription turned off): the pill
  // opens this screen for it, so it never waits on the meeting's read.
  const heldHere = recorderMeetingId(state) === meetingId;
  const ours = heldHere && state.phase !== "idle" ? state : null;
  const live = ours?.phase === "recording" ? ours : null;
  const paused = live?.paused != null;
  const levels = useRecorderLevels(!!live && !paused);

  // Finish: the screen stays, and draws the steps from the end of the
  // recording to its draft (#7947); Done goes back to the meeting: the page
  // this was pushed from, or, from the pill, the meeting's own page.
  const [finished, setFinished] = useState(false);
  const eventId = meeting.data?.event_id ?? null;
  const done = () => {
    if (fromEvent || !eventId) router.back();
    else router.replace(eventPath(eventId));
  };
  const draftRead = useMeetingDraft(meetingId, {
    enabled: finished && !!draft && ai.meetingNotes,
  });
  const drafting = draftRead.data?.status === "drafting";
  const pipeline = recordingPipeline(meetingId, state, server, { drafting });
  // Once the draft is in, the steps have nothing left to run: after a
  // Finish here they stay, all ticked, until Done.
  // The recorder lets go once the file is sent; until the read catches up,
  // the server is transcribing it, so the steps say so rather than falling
  // back to Record.
  const sentHere = finished && !ours;
  const { refetch } = recordingRead;
  useEffect(() => {
    if (sentHere) void refetch();
  }, [sentHere, refetch]);
  const steps =
    pipeline ??
    (sentHere && server?.status === "ready"
      ? ALL_DONE
      : sentHere && !!draft && ai.meetingNotes && server?.status !== "failed"
        ? TRANSCRIBING
        : null);
  const uploading = ours?.phase === "uploading" ? ours : null;
  const seconds =
    ours && "seconds" in ours
      ? ours.seconds
      : (server?.duration_seconds ?? null);

  // The rare steps in quiet words (Delete, Write it out, Stop
  // transcribing); stopping an upload is the bar's round cross.
  const quiet = row.actions.filter((action) => action.does !== "cancel_upload");

  if (meeting.isPending && !heldHere) {
    return (
      <Screen
        header={<Header lead="back" title={RECORDING_SCREEN_WORDS.title} />}
      >
        <Skeleton label={RECORDING_SCREEN_WORDS.title}>
          <SkeletonLine />
          <SkeletonLine />
        </Skeleton>
      </Screen>
    );
  }

  const bar = live ? (
    <ActionBar
      options={
        // One spot that turns from Pause to Resume, as old Frapp's did.
        <IconButton
          surface="inGlass"
          symbol={paused ? "play" : "pause"}
          label={
            paused
              ? RECORDING_SCREEN_WORDS.resume
              : RECORDING_SCREEN_WORDS.pause
          }
          onPress={() => void row.run(paused ? "resume" : "pause")}
        />
      }
      main={{
        label: RECORDING_SCREEN_WORDS.finish,
        onPress: () => {
          void row.finish().then((stopped) => {
            // Cancel on the question leaves it recording, and here.
            setFinished(stopped);
          });
        },
      }}
    />
  ) : steps ? (
    <ActionBar
      options={
        uploading ? (
          <IconButton
            surface="inGlass"
            symbol="close"
            label={RECORDING_SCREEN_WORDS.stopSending}
            onPress={() => void row.run("cancel_upload")}
          />
        ) : undefined
      }
      main={{ label: RECORDING_SCREEN_WORDS.done, onPress: done }}
    />
  ) : row.primary ? (
    <ActionBar
      main={{
        label: row.primary.label,
        onPress: () => void row.run(row.primary!.does),
        pending: row.busy,
      }}
    />
  ) : undefined;

  return (
    <Screen
      header={<Header lead="back" title={RECORDING_SCREEN_WORDS.title} />}
      bar={bar}
    >
      <View style={styles.body}>
        <View style={styles.stage}>
          {row.view.clock ? (
            <View style={styles.clockLine}>
              {live ? <LiveDot paused={paused} /> : null}
              <Text accessibilityRole="timer" style={styles.timer}>
                {row.view.clock}
              </Text>
            </View>
          ) : null}
          {live ? <Level samples={levels} /> : null}
          {uploading ? (
            <Ring
              progress={
                uploading.total > 0 ? uploading.sent / uploading.total : 0
              }
              line={recordingSentLabel(uploading.sent, uploading.total)}
            />
          ) : null}
          {screen.subject ? (
            <Text style={styles.subject}>{screen.subject}</Text>
          ) : null}
          {live && screen.shownTo ? (
            <Text style={styles.subject}>{screen.shownTo}</Text>
          ) : null}
          {!live && row.keptFile ? (
            <AudioRow
              url={row.keptFile.uri}
              durationSeconds={row.keptFile.seconds}
            />
          ) : null}
          {steps ? <Steps steps={steps} seconds={seconds} /> : null}
          {/* One line, only where no picture says it: a kept recording, a
              refusal, the offer to record, or, while live, a problem (a
              call took the microphone, or it never opened). Never a
              narration of the steps. */}
          {row.view.text && (live ? row.view.tone === "problem" : !steps) ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.line,
                row.view.tone === "problem" && styles.problem,
              ]}
            >
              {row.view.text}
            </Text>
          ) : null}
          {!live && quiet.length > 0 ? (
            <View style={styles.actions}>
              {quiet.map((action) => (
                <LinkButton
                  key={action.does}
                  label={action.label}
                  disabled={row.busy}
                  onPress={() => void row.run(action.does)}
                />
              ))}
            </View>
          ) : null}
        </View>
        {screen.canNote ? (
          <View>
            <SectionHeader
              title={RECORDING_SCREEN_WORDS.notes}
              count={screen.notes.length > 0 ? screen.notes.length : undefined}
            />
            <Sortable
              label={RECORDING_SCREEN_WORDS.notes}
              movable={false}
              onMove={() => {}}
              rows={screen.notes.map((note, index) => ({
                key: `${index}-${note.time}`,
                label: `${note.time} ${note.text}`,
                title: note.text,
                lead: <Text style={styles.time}>{note.time}</Text>,
              }))}
            >
              <AddLine
                label={RECORDING_SCREEN_WORDS.addNoteLabel}
                placeholder={RECORDING_SCREEN_WORDS.addNote}
                maxLength={EVENT_AGENDA_ITEM_MAX}
                ruled={screen.notes.length > 0}
                onAdd={(line) => screen.add(line)}
              />
            </Sortable>
            {screen.status ? (
              <Text accessibilityLiveRegion="polite" style={styles.status}>
                {screen.status}
              </Text>
            ) : null}
          </View>
        ) : null}
        {!row.shown && !live ? (
          <EmptyLine line={RECORDING_SCREEN_WORDS.cantRecord} />
        ) : null}
      </View>
      <NoticeSheet notice={row.notice} />
      {consentSheet}
    </Screen>
  );
}

/**
 * The recording notice (`spec/behavior/meetings.md` § Recording notice),
 * the new tree's sheet of today's: the rule, the words to read out, what
 * happens to the recording, and the tick that the room was told, before
 * Start recording. Each time Record asks, it opens untold.
 */
function NoticeSheet({ notice }: { notice: RecorderNotice | null }) {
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

/** Sent, and the server is writing it out. */
const TRANSCRIBING: PipelineStep[] = recordingPipeline(
  "",
  { phase: "idle", refusal: null },
  { status: "transcribing" },
  { drafting: false },
)!;

/** The four steps, all ticked: the draft is in. */
const ALL_DONE: PipelineStep[] = recordingPipeline(
  "",
  { phase: "idle", refusal: null },
  { status: "ready" },
  { drafting: true },
)!.map((step) => ({ ...step, state: "done", progress: null }));

/**
 * Live, by the clock: a red dot that breathes while it records and holds
 * still, grey, while paused. It stands in for the word, so a screen reader
 * hears "Recording" or "Paused" from it.
 */
const full = opacity.shown;
const dim = opacity.disabled;

function LiveDot({ paused }: { paused: boolean }) {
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

/** The upload, as a ring that fills, its share inside and its size under. */
function Ring({ progress, line }: { progress: number; line: string }) {
  const share = Math.max(0, Math.min(1, progress));
  const percent = Math.floor(share * 100);
  const across = RING;
  const middle = across / 2;
  const r = middle - RING_STROKE / 2;
  const round = 2 * Math.PI * r;
  return (
    <View
      style={styles.ring}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View>
        <Svg width={across} height={across}>
          <Circle
            cx={middle}
            cy={middle}
            r={r}
            stroke={color.fillActive}
            strokeWidth={RING_STROKE}
            fill="none"
          />
          <Circle
            cx={middle}
            cy={middle}
            r={r}
            stroke={color.text}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${round} ${round}`}
            strokeDashoffset={round * (1 - share)}
            fill="none"
            transform={`rotate(-90 ${middle} ${middle})`}
          />
        </Svg>
        <View style={styles.ringMiddle}>
          <Text style={styles.ringPercent}>{`${percent}%`}</Text>
        </View>
      </View>
      <Text style={styles.subject}>{line}</Text>
    </View>
  );
}

/**
 * The steps from the end of a recording to its draft, ticked off as they
 * finish (Paul, 2026-11-17: "Show me, not tell me"): a check for a step
 * done, a moving sign on the one running, a hollow ring for one to come.
 */
function Steps({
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
function Level({ samples }: { samples: readonly number[] | null }) {
  return (
    <View
      style={styles.level}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {(samples ?? []).map((level, index) => (
        <View
          key={index}
          style={[
            styles.bar,
            { height: size.dot + level * (size.controlLarge - size.dot) },
          ]}
        />
      ))}
    </View>
  );
}

const RING = size.uploadRing;
const RING_STROKE = size.uploadRingStroke;

const styles = StyleSheet.create({
  body: { gap: space[6] },
  stage: {
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingTop: space[4],
  },
  clockLine: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  liveDot: {
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    backgroundColor: color.bad,
  },
  liveDotPaused: { backgroundColor: color.textMuted },
  timer: {
    ...text("timer"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  ring: { alignItems: "center", gap: space[2], paddingVertical: space[2] },
  ringMiddle: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  ringPercent: {
    ...text("heading"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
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
  bar: {
    width: size.dot,
    borderRadius: radius.chip,
    backgroundColor: color.text,
  },
  subject: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[5],
    justifyContent: "center",
  },
  line: { ...text("body"), color: color.textMuted, textAlign: "center" },
  problem: { color: color.bad },
  time: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  status: {
    ...text("meta"),
    color: color.textMuted,
  },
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
