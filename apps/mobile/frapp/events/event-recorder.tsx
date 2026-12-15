import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useMeeting,
  useMeetingDraft,
  useMeetingRecording,
  useMeetings,
  useMyPermissions,
} from "@repo/hooks";
import {
  RECORDING_SCREEN_WORDS,
  useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import { can, EVENT_AGENDA_ITEM_MAX } from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import {
  recorderLine,
  recordingPipeline,
  writeOutSettled,
} from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import {
  useRecorderLevels,
  useRecorderRow,
} from "@/lib/minutes/recorder/use-recorder-row";
import { color, size, space, text } from "../theme";
import { useMeetGate } from "../ask/meet-sheet";
import { Level, LiveDot, NoticeSheet, Steps } from "../minutes/recorder-parts";
import { recordingPath } from "../shell/places";
import { Button, IconButton } from "../ui/button";
import { AddLine, Sortable } from "../ui/sortable";

export interface EventRecorder {
  /**
   * The recorder, in the header's title slot while this phone records the
   * meeting or sends its recording: the meeting's name is already on the
   * page under it (Paul, 2026-12-15). Undefined otherwise.
   */
  header: ReactNode | undefined;
  /** This phone is recording the meeting, or sending its recording. */
  holding: boolean;
  /** Recording now: the notes taken with it, for the Notes tab. */
  notes: ReactNode | undefined;
  /**
   * Above the tabs: the steps from Save to the draft, a problem with the
   * microphone, or a recording kept on the phone with its way on.
   */
  status: ReactNode | undefined;
  /** The notice and the AI question Record asks, drawn on the page. */
  sheets: ReactNode;
  /** Record this meeting here: the notice, then the recorder in the header. */
  record: (meetingId: string) => void;
}

/**
 * Recording a meeting from its own page (Paul, 2026-12-15: recording lives
 * on the event page, not a screen of its own). The recorder takes the
 * header's title slot (Voice Memos' and Otter's live bar): a breathing dot,
 * the clock, the room's level and one Pause; paused, the level goes and
 * Resume and Save take its room; once saved, how much is sent. Notes taken
 * meanwhile sit in the Notes tab, each a one-line box only once tapped.
 *
 * The rules are `useRecorderRow`'s, the same the recording screen draws, so
 * both read one recorder: a recording started here and one started
 * elsewhere are the same recording.
 */
export function useEventRecorder({
  eventId,
  eventName,
  draftId,
}: {
  eventId: string;
  eventName: string;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
}): EventRecorder {
  const router = useRouter();
  const { state } = useMeetingRecorder();
  const [asked, setAsked] = useState<string | null>(null);
  // The viewer's own draft on this meeting, even an empty one, so the
  // recorder is back in the header when the page is opened again.
  const own = useMeetings({ eventId, enabled: !!eventId }).data?.find(
    (row) => row.status === "draft",
  );
  const meetingId = asked ?? draftId ?? own?.id ?? null;
  const heldId = recorderMeetingId(state);
  const heldHere = heldId !== null && heldId === meetingId;
  const ours = heldHere && state.phase !== "idle" ? state : null;
  const live = ours?.phase === "recording" ? ours : null;
  const paused = live?.paused != null;
  const uploading = ours?.phase === "uploading" ? ours : null;

  const meeting = useMeeting(meetingId);
  const permissions = useMyPermissions().data?.permissions as
    | readonly string[]
    | undefined;
  const ai = useAiSurfaces();
  const draft = meeting.data?.status === "draft" && meeting.data.can_edit;
  const recordingRead = useMeetingRecording(meetingId, {
    enabled: !!draft && ai.meetingNotes,
  });
  const server = (draft && ai.meetingNotes ? recordingRead.data : null) ?? null;
  const { ensureConsent, consentSheet } = useMeetGate();
  const row = useRecorderRow({
    meetingId: meetingId ?? "",
    eventName,
    server,
    mayRecord:
      !!draft &&
      can("meetings:record", permissions) &&
      writeOutSettled(ai, ai.meetingNotes ? recordingRead : null),
    ensureConsent,
    openOther: (other) => router.push(recordingPath(other, null)),
  });
  const levels = useRecorderLevels(!!live && !paused);
  const screen = useRecordingScreen(meetingId ?? "", null);
  const draftRead = useMeetingDraft(meetingId ?? "", {
    enabled: !!draft && ai.meetingNotes && server?.status === "ready",
  });
  const steps = meetingId
    ? recordingPipeline(meetingId, state, server, {
        drafting: draftRead.data?.status === "drafting",
      })
    : null;

  // Record asks the notice once the meeting's reads say it may: a press
  // waits for its minutes to start and load, then asks. Where it can't be
  // recorded from here, its recording screen says why.
  const wanted = useRef(false);
  const [presses, setPresses] = useState(0);
  const primary = row.primary?.does ?? null;
  const loaded = !!meetingId && meeting.isSuccess;
  useEffect(() => {
    if (!wanted.current || !meetingId) return;
    if (primary === "record") {
      wanted.current = false;
      void row.run("record");
    } else if (loaded && primary !== null) {
      wanted.current = false;
      router.push(recordingPath(meetingId, eventId));
    }
    // row.run reads the latest reads through its closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presses, meetingId, primary, loaded]);

  const header = live ? (
    <View style={styles.recorder}>
      <LiveDot paused={paused} />
      <Text accessibilityRole="timer" style={styles.clock}>
        {row.view.clock}
      </Text>
      {paused ? null : <Level samples={levels} compact />}
      <IconButton
        size="base"
        symbol={paused ? "play" : "pause"}
        label={
          paused ? RECORDING_SCREEN_WORDS.resume : RECORDING_SCREEN_WORDS.pause
        }
        onPress={() => void row.run(paused ? "resume" : "pause")}
      />
      {paused ? (
        <Button
          size="base"
          variant="main"
          label={RECORDING_SCREEN_WORDS.save}
          onPress={() => void row.finish()}
        />
      ) : null}
    </View>
  ) : uploading ? (
    <View style={styles.recorder}>
      <Text
        accessibilityLiveRegion="polite"
        style={styles.clock}
        numberOfLines={1}
      >
        {RECORDING_SCREEN_WORDS.sending(
          uploading.total > 0
            ? Math.floor((uploading.sent / uploading.total) * 100)
            : 0,
        )}
      </Text>
    </View>
  ) : undefined;

  const line = recorderLine(state, meetingId, row.view);
  const problem = line?.problem ? line.text : null;
  const getting = line && !line.problem ? line.text : null;
  // A recording kept on this phone, or one that didn't go: its line and its
  // way on (Try again, Write it out), as the recording screen gives them.
  const kept = heldHere && ours?.phase === "kept";
  const status =
    steps || problem || getting || kept ? (
      <View style={styles.status}>
        {steps ? (
          <Steps
            steps={steps}
            seconds={
              ours && "seconds" in ours
                ? ours.seconds
                : (server?.duration_seconds ?? null)
            }
          />
        ) : null}
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        {getting ? (
          <Text accessibilityLiveRegion="polite" style={styles.line}>
            {getting}
          </Text>
        ) : null}
        {kept && row.view.text ? (
          <Text style={styles.line}>{row.view.text}</Text>
        ) : null}
        {kept && row.primary ? (
          <View style={styles.actions}>
            <Button
              size="base"
              label={row.primary.label}
              pending={row.busy}
              onPress={() => void row.run(row.primary!.does)}
            />
          </View>
        ) : null}
      </View>
    ) : undefined;

  const notes =
    live && screen.canNote ? (
      <View style={styles.notes}>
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
          <Text accessibilityLiveRegion="polite" style={styles.line}>
            {screen.status}
          </Text>
        ) : null}
      </View>
    ) : undefined;

  return {
    header,
    holding: !!live || !!uploading || ours?.phase === "saving",
    notes,
    status,
    sheets: (
      <>
        <NoticeSheet notice={row.notice} />
        {consentSheet}
      </>
    ),
    record: (id) => {
      // A start for this meeting is already under way: a second press
      // would wait unseen and open the notice by itself once that start
      // ends (#7990).
      if (state.phase === "starting" && heldId === id) return;
      wanted.current = true;
      setAsked(id);
      setPresses((count) => count + 1);
    },
  };
}

const styles = StyleSheet.create({
  recorder: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    minHeight: size.control,
  },
  clock: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  status: { gap: space[2] },
  problem: { ...text("body"), color: color.bad },
  line: { ...text("meta"), color: color.textMuted },
  actions: { flexDirection: "row" },
  notes: { gap: space[2] },
  time: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
