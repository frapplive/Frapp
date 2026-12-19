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
import { can } from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import {
  recorderBarLive,
  recorderBarView,
} from "@/lib/minutes/recorder/bar-view";
import type { MeetingRecorderController } from "@/lib/minutes/recorder/controller";
import { recorderMeetingId } from "@/lib/minutes/recorder/machine";
import { useConnection } from "@/lib/connection/use-connection";
import {
  recorderLine,
  recordingStatus,
  writeOutSettled,
} from "@/lib/minutes/recorder/row-view";
import { useMeetingRecorder } from "@/lib/minutes/recorder/session";
import {
  useRecorderLevels,
  useRecorderRow,
} from "@/lib/minutes/recorder/use-recorder-row";
import { color, size, space, text } from "../theme";
import { useMeetGate } from "../ask/meet-sheet";
import { RecordingNotes } from "../minutes/notes";
import { NoteComposer, RecorderBar } from "../minutes/recorder-bar";
import { RecordAsk, StatusRow } from "../minutes/recorder-parts";
import { eventPath, minutesPath } from "../shell/places";
import { AudioRow } from "../ui/audio-row";
import { Button } from "../ui/button";
import { LinkButton } from "../ui/section-header";
import { useUi } from "../ui/provider";
import { actionToastMillis, dismissToast, toast } from "../ui/toast";

export interface EventRecorder {
  /**
   * The page's bar while the recorder holds it: the recorder itself from
   * the press on Record until the recording stops, or the note box over the
   * keyboard. Undefined otherwise, and the page's own bar shows.
   */
  bar: ReactNode | undefined;
  /**
   * This phone is starting, recording, saving or sending this meeting's
   * recording: nothing else starts its minutes meanwhile.
   */
  holding: boolean;
  /**
   * This meeting's recording is on its way to minutes: this phone holds it
   * (starting, recording, saving, sending or kept), or the status row says
   * it is being sent or drafted. While the meeting is on, nothing is left
   * to start meanwhile, so the page's bar offers no Start minutes (Paul,
   * 2026-12-16, #7990).
   */
  underWay: boolean;
  /** This phone is recording the meeting now. */
  recording: boolean;
  /**
   * The notes taken with the recording, for the Notes tab: while it
   * records, and after it while something in them isn't saved.
   */
  notes: ReactNode | undefined;
  /**
   * Above the tabs, once the recording has stopped: one row for where it
   * stands on its way to the draft, a recording kept on the phone with its
   * way on, or why a start was refused.
   */
  status: ReactNode | undefined;
  /** The notice and the AI question Record asks, drawn on the page. */
  sheets: ReactNode;
  /**
   * Record this meeting here. The notice opens at the press; `minutes` is
   * the meeting's minutes being started or found meanwhile (null when they
   * couldn't be, which whoever started them has said).
   */
  record: (minutes: Promise<string | null>) => void;
}

/**
 * Recording a meeting from its own page (Paul, 2026-12-15: recording lives
 * on the event page, not a screen of its own; #8045: and at its foot, not
 * in its header). The recorder is the page's bar (`RecorderBar`) from the
 * press on Record: grey while the microphone opens, then the clock, the
 * room's level, a note and Pause; paused, Resume and End meeting. Notes
 * are typed in a box that takes the bar's place over the keyboard
 * (`NoteComposer`) and land in the Notes tab; they stay there after the
 * recording stops while a typed note or one that didn't save is left. Once
 * it has stopped the bar is the page's again, and one status row above the
 * tabs says where it stands on its way to the draft.
 *
 * Record never waits unseen. The notice opens at the press; its Record is
 * grey until the minutes exist and the meeting's reads say whether the
 * recording is written out or kept on this phone (#5289). A meeting that
 * can't be recorded from here closes the notice and says why.
 *
 * The same hook serves minutes with no event, on their own page
 * (`minutes-editor.tsx`), so a recording always has its controls where its
 * mark leads. The rules are `useRecorderRow`'s, which today's minutes
 * screen draws too: a recording started here and one started there are the
 * same recording.
 */
export function useEventRecorder({
  eventId,
  eventName,
  draftId,
  notesShown,
  onViewNotes,
}: {
  /** The meeting's event, or null for minutes that have none. */
  eventId: string | null;
  eventName: string;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
  /** Whether the page is showing the recording's notes now. */
  notesShown: () => boolean;
  /** Shows them: where a note saved from another tab leads. */
  onViewNotes: () => void;
}): EventRecorder {
  const router = useRouter();
  const { state, recorder } = useMeetingRecorder();
  const { screenReader } = useUi();
  const [asked, setAsked] = useState<string | null>(null);
  // The viewer's own draft on this meeting, even an empty one, so the
  // recorder is back on the page when it is opened again.
  const own = useMeetings({
    eventId: eventId ?? undefined,
    enabled: !!eventId,
  }).data?.find((row) => row.status === "draft");
  // A recording this phone holds for this page says which minutes it is
  // for by itself: its bar, its line and its ways on never wait on a read
  // (no connection, an event since deleted).
  const held =
    state.phase !== "idle" &&
    (eventId
      ? state.subject.eventId === eventId
      : !!draftId && state.subject.meetingId === draftId)
      ? state.subject.meetingId
      : null;
  const meetingId = asked ?? held ?? draftId ?? own?.id ?? null;
  const heldId = recorderMeetingId(state);
  const heldHere = heldId !== null && heldId === meetingId;
  const ours = heldHere && state.phase !== "idle" ? state : null;
  const view = recorderBarView(state, meetingId);

  const meeting = useMeeting(meetingId);
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const ai = useAiSurfaces();
  const draft = meeting.data?.status === "draft" && meeting.data.can_edit;
  const reads = !!draft && ai.meetingNotes;
  const recordingRead = useMeetingRecording(meetingId, { enabled: reads });
  const server = (reads ? recordingRead.data : null) ?? null;
  const { ensureConsent, consentSheet, asking } = useMeetGate();
  const row = useRecorderRow({
    meetingId: meetingId ?? "",
    eventId,
    eventName,
    server,
    mayRecord:
      !!draft &&
      can("meetings:record", permissions) &&
      writeOutSettled(ai, reads ? recordingRead : null),
    ensureConsent,
    // Another meeting's recording is on that meeting's page.
    openOther: (other) =>
      router.push(
        state.phase !== "idle" && state.subject.eventId
          ? eventPath(state.subject.eventId)
          : minutesPath(other),
      ),
  });
  const levels = useRecorderLevels(recorderBarLive(view));
  const screen = useRecordingScreen(meetingId ?? "");
  const draftRead = useMeetingDraft(meetingId ?? "", {
    enabled: reads && server?.status === "ready",
  });
  const { isOffline } = useConnection();
  const steps = meetingId
    ? recordingStatus(meetingId, state, server, {
        drafting: draftRead.data?.status === "drafting",
        offline: isOffline,
      })
    : null;

  // Record: the notice is open from the press. `press` names the press it
  // is open for, so an answer that comes back after Not now, or after a
  // second press, is dropped. `decide` is that press waiting for the
  // meeting's reads: the effect below answers it with why the meeting can't
  // be recorded from here, or null when it can. `settled` says its
  // recording is settled (written out or kept here), which is when the
  // notice's Record is live.
  const press = useRef(0);
  const decide = useRef<((refusal: string | null) => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [settled, setSettled] = useState(false);
  const [presses, setPresses] = useState(0);
  const close = () => {
    press.current += 1;
    decide.current = null;
    setOpen(false);
    setSettled(false);
  };
  const primary = row.primary?.does ?? null;
  // Every read Record depends on has answered, either way.
  const answered =
    !!meetingId &&
    !meeting.isPending &&
    // A read that failed has answered too: Record says it can't, and why.
    (permissions !== undefined || permissionsRead.isError) &&
    ai.ready &&
    (!reads || !recordingRead.isPending);
  const why = row.view.text;
  // The row as the latest reads make it: the press's own closure is from
  // before the meeting was known.
  const run = useRef(row.run);
  useEffect(() => {
    run.current = row.run;
  });
  useEffect(() => {
    const answer = decide.current;
    if (!answer || !meetingId) return;
    if (primary === "record") {
      decide.current = null;
      answer(null);
    } else if (answered) {
      // It can't be recorded from here (another meeting is being recorded,
      // a recording is already kept, the minutes are posted, no permission).
      decide.current = null;
      answer(why || RECORDING_SCREEN_WORDS.cantRecord);
    }
  }, [presses, meetingId, primary, answered, why]);
  const record = async (minutes: Promise<string | null>) => {
    press.current += 1;
    const mine = press.current;
    decide.current = null;
    setSettled(false);
    setOpen(true);
    const id = await minutes.catch(() => null);
    if (press.current !== mine) return;
    if (!id) {
      close();
      return;
    }
    const refusal = await new Promise<string | null>((resolve) => {
      decide.current = resolve;
      setAsked(id);
      setPresses((count) => count + 1);
    });
    if (press.current !== mine) return;
    if (refusal !== null) {
      close();
      toast({ line: refusal, track: "event-recorder: refusal" });
      return;
    }
    await run.current("record");
    if (press.current !== mine) return;
    setSettled(true);
  };

  // A note saved while another tab is open says so, with the way to it. One
  // that didn't save says so on its own row, and to a screen reader.
  // `telling` holds how many notes were already in trouble when the note
  // was added: only a new one calls the toast off, so a note refused an
  // hour ago doesn't silence every note after it.
  const telling = useRef<number | null>(null);
  const troubled = screen.notes.filter(
    (note) => note.state === "failed" || note.state === "refused",
  ).length;
  useEffect(() => {
    if (telling.current === null) return;
    if (troubled > telling.current) {
      telling.current = null;
      return;
    }
    if (screen.notes.some((note) => note.state === "waiting")) return;
    telling.current = null;
    toast({
      line: RECORDING_SCREEN_WORDS.noteSaved,
      action: { label: RECORDING_SCREEN_WORDS.viewNote, onAction: onViewNotes },
    });
  });

  // The note box, over the keyboard, in the bar's place.
  const [composing, setComposing] = useState(false);
  const canNote = screen.canNote;
  const compose = canNote ? () => setComposing(true) : undefined;

  // A refused microphone leaves with the page: the bar that said so is not
  // the only way to the meeting's minutes the next time it is opened.
  const refused = useRef(false);
  const micOff = view?.kind === "mic_off";
  useEffect(() => {
    refused.current = micOff;
  }, [micOff]);
  useEffect(
    () => () => {
      if (refused.current) recorder?.clearRefusal();
    },
    [recorder],
  );

  const bar =
    composing && canNote ? (
      <NoteComposer
        screen={screen}
        view={view}
        levels={levels}
        onAdded={() => {
          if (!notesShown()) telling.current = troubled;
        }}
        onClose={() => setComposing(false)}
      />
    ) : view ? (
      <RecorderBar
        view={view}
        levels={levels}
        onNote={compose}
        onPause={() => void row.run("pause")}
        onResume={() => void row.run("resume")}
        onEnd={() => {
          if (screenReader) {
            // Five seconds is too short to reach an Undo by screen reader.
            void row.finish({
              title: RECORDING_SCREEN_WORDS.endTitle,
              confirmLabel: RECORDING_SCREEN_WORDS.endMeeting,
            });
          } else if (recorder) void endMeeting(recorder);
        }}
        onDismiss={() => recorder?.clearRefusal()}
        onSettings={() => {
          // Back from Settings the bar is Start minutes again, and Record
          // asks the phone once more.
          recorder?.clearRefusal();
          void row.run("open_settings");
        }}
      />
    ) : undefined;

  // Why a start was refused, when the bar doesn't say it (no room, no
  // notification permission, the recorder didn't open).
  const line = recorderLine(state, meetingId, row.view);
  const problem = line?.problem && !view ? line.text : null;
  // A recording kept on this phone, or one that didn't go: its line, its
  // sound where it stays on the phone, and its ways on (Try again, Write it
  // out, Delete), each asking first where it can't be undone.
  const kept = heldHere && ours?.phase === "kept";
  // Record is Start minutes' own; another meeting's recording is said when
  // Record is pressed.
  // Waiting for a connection: it goes by itself once there is one, so no
  // Upload or Try again that could only fail meanwhile.
  const waiting = steps?.kind === "offline";
  const button =
    (kept || problem) &&
    row.primary &&
    row.primary.does !== "record" &&
    !(waiting && row.primary.does === "upload")
      ? row.primary
      : null;
  const quiet =
    !view && (heldHere || steps)
      ? row.actions.filter(
          (action) =>
            action.does !== "record" &&
            action.does !== "open_other" &&
            !(waiting && action.does === "upload"),
        )
      : [];
  const status =
    steps || problem || kept || quiet.length > 0 ? (
      <View style={styles.status}>
        {steps ? <StatusRow status={steps} /> : null}
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        {kept && row.view.text && !waiting ? (
          <Text style={styles.line}>{row.view.text}</Text>
        ) : null}
        {kept && row.keptFile ? (
          <AudioRow
            url={row.keptFile.uri}
            durationSeconds={row.keptFile.seconds}
          />
        ) : null}
        {button || quiet.length > 0 ? (
          <View style={styles.actions}>
            {button ? (
              <Button
                track="event-recorder: button label"
                size="base"
                label={button.label}
                pending={row.busy}
                onPress={() => void row.run(button.does)}
              />
            ) : null}
            {quiet.map((action) => (
              <LinkButton
                track="event-recorder: stop sending"
                key={action.does}
                label={
                  action.does === "cancel_upload"
                    ? RECORDING_SCREEN_WORDS.stopSending
                    : action.label
                }
                disabled={row.busy}
                onPress={() => void row.run(action.does)}
              />
            ))}
          </View>
        ) : null}
      </View>
    ) : undefined;

  const live = ours?.phase === "recording";
  const notes =
    (live && canNote) ||
    (screen.unsaved && (canNote || screen.notes.length > 0)) ? (
      <RecordingNotes screen={screen} onAdd={compose} />
    ) : undefined;

  return {
    bar,
    holding:
      !!ours &&
      (ours.phase === "starting" ||
        ours.phase === "recording" ||
        ours.phase === "saving" ||
        ours.phase === "uploading"),
    underWay: !!ours || steps !== null,
    recording: !!live,
    notes,
    status,
    sheets: (
      <>
        <RecordAsk
          // The AI question is a sheet of its own: the notice steps aside
          // for it, and is back with the answer.
          open={open && !asking}
          onClose={close}
          notice={settled ? row.notice : null}
        />
        {consentSheet}
      </>
    ),
    record: (minutes) => {
      // This meeting's start is already under way: a second press would
      // only wait behind it (#7990). Another meeting's start is not this
      // press's: it goes on, and is told why it can't record.
      if (state.phase === "starting" && heldHere) return;
      void record(minutes);
    },
  };
}

/**
 * End meeting (#8045): no question. The recording pauses at once, the bar
 * leaves, and "Meeting ended" drops from the top with Undo for the five
 * seconds the controller waits before it stops and sends
 * (`MeetingRecorderController.end`). The toast goes when the recording
 * stops, wherever the officer is by then, so its Undo is never offered for
 * a recording already sent.
 */
async function endMeeting(recorder: MeetingRecorderController): Promise<void> {
  // As long as the toast stays: longer where Android's "Time to take
  // action" asks.
  await recorder.end(await actionToastMillis());
  const now = recorder.getState();
  if (now.phase !== "recording" || now.paused !== "ending") return;
  const id = toast({
    line: RECORDING_SCREEN_WORDS.meetingEnded,
    action: {
      label: RECORDING_SCREEN_WORDS.undo,
      onAction: () => void recorder.undoEnd(),
    },
  });
  const off = recorder.subscribe(() => {
    const next = recorder.getState();
    if (next.phase === "recording" && next.paused === "ending") return;
    off();
    dismissToast(id);
  });
}

const styles = StyleSheet.create({
  status: { gap: space[2], paddingHorizontal: size.screenInset },
  problem: { ...text("body"), color: color.bad },
  line: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[4],
  },
});
