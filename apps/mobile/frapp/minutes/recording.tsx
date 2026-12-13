import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMeeting, useMeetingRecording, useMyPermissions } from "@repo/hooks";
import {
  RECORDING_SCREEN_WORDS,
  useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import {
  can,
  EVENT_AGENDA_ITEM_MAX,
  MEETING_RECORDER_NOTICE,
} from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import { writeOutSettled } from "@/lib/minutes/recorder/row-view";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import {
  type RecorderNotice,
  useRecorderLevels,
  useRecorderRow,
} from "@/lib/minutes/recorder/use-recorder-row";
import { color, radius, size, space, text } from "../theme";
import { eventPath, recordingPath } from "../shell/places";
import { useMeetGate } from "../ask/meet-sheet";
import { ActionBar } from "../ui/action-bar";
import { AudioRow } from "../ui/audio-row";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, Skeleton, SkeletonLine } from "../ui/states";

/**
 * Recording a meeting on the phone (cutover 3B8, #7282; R7Phones 6): a
 * timer, a line that shows sound is coming in, the meeting and who is
 * shown it is being recorded, and the note-taker's own notes, each stamped
 * with its time, for what the recording will miss ("Kitchen crews vote: 31
 * to 5"). Pause and Finish sit in the bar at its foot; Finish asks first,
 * then the recording uploads and the screen goes back to the meeting.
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
  const ours =
    state.phase !== "idle" && state.subject.meetingId === meetingId
      ? state
      : null;
  const live = ours?.phase === "recording" ? ours : null;
  const paused = live?.paused != null;
  const levels = useRecorderLevels(!!live && !paused);

  // Finish: once the recording has stopped, back to the meeting, where its
  // upload and the drafting steps show (3B5).
  const finishing = useRef(false);
  const [finished, setFinished] = useState(false);
  const eventId = meeting.data?.event_id ?? null;
  useEffect(() => {
    if (finished && finishing.current && !live) {
      finishing.current = false;
      // Back to the meeting, where its upload and drafting show: the page
      // this was pushed from, or, from the pill, the meeting's own page.
      if (fromEvent || !eventId) router.back();
      else router.replace(eventPath(eventId));
    }
  }, [finished, live, router, fromEvent, eventId]);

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
        <Button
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
            if (stopped) finishing.current = true;
            setFinished(stopped);
          });
        },
      }}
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
          {live ? (
            <Chip
              label={
                paused
                  ? RECORDING_SCREEN_WORDS.paused
                  : RECORDING_SCREEN_WORDS.recording
              }
              tone={paused ? "plain" : "on"}
            />
          ) : null}
          {row.view.clock ? (
            <Text accessibilityRole="timer" style={styles.timer}>
              {row.view.clock}
            </Text>
          ) : null}
          {live ? <Level samples={levels} /> : null}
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
          {!live && row.view.text ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.line,
                row.view.tone === "problem" && styles.problem,
              ]}
            >
              {[row.view.title, row.view.text].filter(Boolean).join(". ")}
            </Text>
          ) : null}
          {!live && row.actions.length > 0 ? (
            <View style={styles.actions}>
              {row.actions.map((action) => (
                <Button
                  key={action.does}
                  label={action.label}
                  pending={row.busy}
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
          unmet={told ? null : MEETING_RECORDER_NOTICE.unconfirmed}
          onPress={() => {
            setOpen(false);
            notice.start();
          }}
        />
      </View>
    </Sheet>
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

const styles = StyleSheet.create({
  body: { gap: space[6] },
  stage: {
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingTop: space[4],
  },
  timer: {
    ...text("timer"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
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
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2], justifyContent: "center" },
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
