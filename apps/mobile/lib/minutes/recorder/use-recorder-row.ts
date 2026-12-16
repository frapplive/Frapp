import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { useRouter } from "expo-router";
import {
  useRemoveMeetingRecording,
  type MeetingRecordingState,
} from "@repo/hooks";
import {
  MAX_MEETING_RECORDING_SECONDS,
  MEETING_RECORDER_COPY,
} from "@repo/validation";
import { confirmAlert } from "@/lib/minutes/meetings-on";
import { meetingRecorderDevice } from "./device";
import { recorderMeetingId } from "./machine";
import {
  canWriteOut,
  recordingRowView,
  type RecordingRowView,
  type RowAction,
  type RowButton,
} from "./row-view";
import { useMeetingRecorder } from "./session";

/**
 * Recording one meeting from the phone, with no look of its own
 * (`spec/behavior/meetings.md` § Recording in the app): what the recorder
 * offers for this meeting, and what each of its buttons does. Both apps'
 * trees draw it: today's minutes screen (`components/minutes/recorder.tsx`,
 * `useMeetingRecorderRow`) and the new look's recorder on the meeting's
 * page (`frapp/events/event-recorder.tsx`, #8045), so both of the phone's
 * trees read the same rules.
 *
 * Record asks the recording notice first. The notice is the screen's to
 * draw (a sheet in each tree), so Record only counts up `notice.asked`,
 * and the notice's Start recording calls `notice.start`. `notice` is null
 * while Record is unavailable, and the count reads 0 then, so a screen opens
 * the notice only when the count passes the highest it has already shown.
 */
export interface RecorderRow {
  /** Whether the screen draws the recorder at all. */
  shown: boolean;
  view: RecordingRowView;
  /** The one full-width button the recorder wants, or null. */
  primary: RowButton | null;
  actions: RowButton[];
  run: (does: RowAction) => Promise<void>;
  /**
   * Stop, after asking: whether it stopped (Cancel leaves it recording).
   * A button that calls stopping something else passes its own name, so the
   * question asks what was pressed.
   */
  finish: (asks?: { title: string; confirmLabel: string }) => Promise<boolean>;
  busy: boolean;
  /** The recording notice, which Record opens. */
  notice: RecorderNotice | null;
  /** A recording kept on this phone to play back (#5289), else null. */
  keptFile: { uri: string; seconds: number } | null;
}

export interface RecorderNotice {
  /** Goes up each time Record asks for the notice: open it then. */
  asked: number;
  /** The recording will stay on this phone: the notice says so. */
  onPhone: boolean;
  /** The longest recording the server takes. */
  maxSeconds: number;
  /** The officer was told, ticked the box and pressed Start recording. */
  start: () => void;
}

/** Where a recording is written while the server has said nothing. */
const NO_RECORD = {
  status: "none" as const,
  duration_seconds: null,
  failure_message: null,
  transcript: null,
};

export function useRecorderRow({
  meetingId,
  eventId,
  eventName,
  server,
  mayRecord,
  ensureConsent,
  autoRecord = false,
  openOther,
}: {
  meetingId: string;
  /**
   * The meeting's event, whose page holds the recorder in the new look
   * (#8045); null for minutes with none. Today's minutes screen leaves it
   * out, and its recordings open by their minutes.
   */
  eventId?: string | null;
  eventName: string;
  /**
   * The server's record of this meeting's recording, or null when it has
   * none to give (AI off on this server, the read is out or failed, or the
   * minutes are posted). The recorder still shows for a recording this
   * phone holds: a microphone that is open always has its Stop on screen.
   */
  server: MeetingRecordingState | null;
  /**
   * The officer may record this meeting now. Where the server can't write a
   * recording out, Record keeps the audio on this phone (#5289).
   */
  mayRecord: boolean;
  /** Asks the AI question when the officer hasn't answered it. */
  ensureConsent: () => Promise<boolean>;
  /** Ask to record as soon as it can, once. */
  autoRecord?: boolean;
  /**
   * Opens the meeting another recording is for ("Recording another
   * meeting"): today's minutes screen unless the caller says otherwise.
   */
  openOther?: (meetingId: string) => void;
}): RecorderRow {
  const router = useRouter();
  const { state, recorder } = useMeetingRecorder();
  const remove = useRemoveMeetingRecording();
  const writable = canWriteOut(server);
  // Settled when Record is tapped: the officer's answer to the AI question
  // can still turn a recording that would have been written out into one
  // kept on the phone.
  const [onPhone, setOnPhone] = useState(!writable);
  const [asked, setAsked] = useState(0);
  const kept =
    state.phase === "kept" && state.subject.meetingId === meetingId
      ? (recorder?.keptFile() ?? null)
      : null;

  const view = recordingRowView(meetingId, state, server ?? NO_RECORD, {
    writable,
    keptUntil: kept?.until ?? null,
  });
  // A build that can't record still shows what the web uploaded, and
  // nothing new is recorded where the officer may not record.
  const canRecord = !!recorder && mayRecord;
  const offered = (button: RowButton | null) =>
    button && (canRecord || button.does !== "record") ? button : null;
  const primary = offered(view.primary);
  const actions = view.actions.filter((action) => offered(action));

  // A recording kept past its days goes before its row is drawn (#5289);
  // the launch and the return to the foreground check too.
  const keptPhase = state.phase === "kept";
  useEffect(() => {
    if (keptPhase) void recorder?.expire();
  }, [keptPhase, recorder]);

  const autoAsked = useRef(false);
  const autoReady = autoRecord && canRecord && primary?.does === "record";
  useEffect(() => {
    if (!autoReady || autoAsked.current) return;
    autoAsked.current = true;
    void record();
    // record() reads the latest server state through the closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReady]);

  /** The AI question, when it is owed: whether the officer said yes. */
  async function consented(): Promise<boolean> {
    if (server?.blocked !== "consent_required") return true;
    try {
      return await ensureConsent();
    } catch {
      return false;
    }
  }

  async function record() {
    if (!canRecord) return;
    recorder?.clearRefusal();
    // A No on the AI question still records, kept on this phone (#5289).
    // Asked only when owed, so the notice opens at once otherwise.
    const owed = writable && server?.blocked === "consent_required";
    setOnPhone(!(writable && (!owed || (await consented()))));
    setAsked((count) => count + 1);
  }

  /** Write it out (#5289), or a first upload: the AI question first. */
  async function upload() {
    if (
      state.phase === "kept" &&
      state.subject.keepOnPhone &&
      !(await consented())
    ) {
      return;
    }
    return recorder?.upload();
  }

  async function finish(asks?: {
    title: string;
    confirmLabel: string;
  }): Promise<boolean> {
    const yes = await confirmAlert({
      title: asks?.title ?? MEETING_RECORDER_COPY.stopTitle,
      body:
        state.phase === "recording" && state.subject.keepOnPhone
          ? MEETING_RECORDER_COPY.stopBodyOnPhone
          : MEETING_RECORDER_COPY.stopBody,
      confirmLabel: asks?.confirmLabel ?? MEETING_RECORDER_COPY.stop,
    });
    if (yes) await recorder?.stop();
    return yes;
  }

  async function run(does: RowAction) {
    switch (does) {
      case "record":
        return record();
      case "pause":
        return recorder?.pause();
      case "resume":
        return recorder?.resume();
      case "stop":
        await finish();
        return;
      case "upload":
        return upload();
      case "cancel_upload":
        return recorder?.cancelUpload();
      case "delete": {
        const yes = await confirmAlert({
          title: MEETING_RECORDER_COPY.deleteTitle,
          body: MEETING_RECORDER_COPY.deleteBody,
          confirmLabel: MEETING_RECORDER_COPY.delete,
          destructive: true,
        });
        if (yes) await recorder?.discard();
        return;
      }
      case "open_settings":
        return void Linking.openSettings().catch(() => undefined);
      case "open_other":
        if (state.phase !== "idle") {
          if (openOther) openOther(state.subject.meetingId);
          else {
            router.push({
              pathname: "/minutes-details",
              params: { id: state.subject.meetingId },
            });
          }
        }
        return;
      case "stop_transcribing": {
        const yes = await confirmAlert({
          title: MEETING_RECORDER_COPY.stopTranscribingTitle,
          body: MEETING_RECORDER_COPY.stopTranscribingBody,
          confirmLabel: MEETING_RECORDER_COPY.stopTranscribing,
          destructive: true,
        });
        if (yes)
          await remove.mutateAsync({ id: meetingId }).catch(() => undefined);
        return;
      }
    }
  }

  const shown =
    canRecord ||
    recorderMeetingId(state) !== null ||
    (!!server && !(!recorder && server.status === "none"));
  const maxSeconds = server?.max_seconds ?? MAX_MEETING_RECORDING_SECONDS;

  return {
    shown,
    view,
    primary,
    actions,
    run,
    finish,
    busy: remove.isPending,
    keptFile:
      kept && state.phase === "kept" && state.subject.keepOnPhone
        ? { uri: kept.uri, seconds: state.seconds }
        : null,
    notice:
      recorder && canRecord
        ? {
            asked,
            onPhone,
            maxSeconds,
            start: () =>
              void recorder.start(
                {
                  meetingId,
                  ...(eventId !== undefined ? { eventId } : {}),
                  eventName,
                  maxSeconds,
                  ...(onPhone ? { keepOnPhone: true as const } : {}),
                },
                true,
              ),
          }
        : null,
  };
}

/** How many readings the level shows, newest last. */
export const RECORDER_LEVEL_SAMPLES = 18;
/** How often the level is read: often enough to move with a voice. */
const LEVEL_EVERY_MS = 120;
const QUIET: readonly number[] = new Array<number>(RECORDER_LEVEL_SAMPLES).fill(
  0,
);

/**
 * The room's loudness over the last two seconds, 0 to 1 each, newest last
 * (Voice Memos' waveform), read from the recorder itself
 * (`RecorderDevice.level`) while `live`; flat otherwise. `null` where the
 * recorder gives no reading (an older build), for the screen to show a
 * plain working sign instead.
 */
export function useRecorderLevels(live: boolean): readonly number[] | null {
  const read = meetingRecorderDevice()?.level ?? null;
  const [samples, setSamples] = useState<readonly number[]>(QUIET);
  useEffect(() => {
    if (!live || !read) return;
    const timer = setInterval(() => {
      const level = read() ?? 0;
      setSamples((before) => [...before.slice(1), level]);
    }, LEVEL_EVERY_MS);
    return () => {
      clearInterval(timer);
      // Flat again for the next time it records.
      setSamples(QUIET);
    };
  }, [live, read]);
  if (!read) return null;
  return live ? samples : QUIET;
}
