import { useEffect, useState } from "react";
import {
  MAX_MEETING_RECORDING_SECONDS,
  type MeetingRecorderCopy,
} from "@repo/validation";
import {
  canWriteOut,
  recordingLimitLine,
  recordingRowView,
  type RecordingRowView,
  type RowAction,
  type RowButton,
} from "./recorder-row-view";
import { useMeetingRecorder } from "./recorder-session";
import {
  useRemoveMeetingRecording,
  type MeetingRecordingState,
} from "./use-meetings";

/** A question put before something that can't be taken back. */
export interface RecorderQuestion {
  title: string;
  body: string;
  confirmLabel: string;
  destructive?: boolean;
}

/** How the recorder behaves on the device it runs on. */
export interface RecorderPlace {
  /** The device's own words (`MEETING_RECORDER_COPY`, or the web's). */
  copy: MeetingRecorderCopy;
  /**
   * Whether a recording that can't be written out is made anyway, to stay on
   * the device and be listened back to (#5289). The phone does; the web
   * records only what it can send (#8011).
   */
  keeps: boolean;
  /** Asks a yes or no question in the app's own dialog. */
  confirm: (question: RecorderQuestion) => Promise<boolean>;
  /** Opens the device's settings for Frapp, where it can. */
  openSettings?: () => void;
}

/**
 * Recording one meeting, with no look of its own
 * (`spec/behavior/meetings.md` § Recording in the app): what the recorder
 * offers for this meeting, and what each of its buttons does, for the
 * recorder on the meeting's page (`recorder-page.ts`, #8045).
 *
 * Record asks the recording notice first. The notice is the screen's to
 * draw, so `record` only settles what it will start, and the notice's Record
 * calls `start`, which is null while Record is unavailable.
 */
export interface RecorderRow {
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
  /**
   * Record: asks the AI question where it is owed and settles what the
   * notice will start. False when nothing may be recorded after all (a No to
   * that question, on a device that keeps nothing).
   */
  record: () => Promise<boolean>;
  /**
   * What the recording notice's Record does, once the officer has read it.
   * Null while nothing may be recorded here.
   */
  start: (() => void) | null;
  /**
   * Why a recording made now couldn't be written out, when it is the AI limit
   * (#8890): said before Record, or as why there is none. Null otherwise.
   */
  limit: string | null;
  /**
   * A recording on the device to play back: one kept there on purpose
   * (#5289), or one the server refused (#8890). Null where none can play.
   */
  keptFile: { uri: string; seconds: number } | null;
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
  openOther,
  place,
}: {
  /** What the device it runs on can do, and its words. */
  place: RecorderPlace;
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
   * device holds: a microphone that is open always has its Stop on screen.
   */
  server: MeetingRecordingState | null;
  /**
   * The officer may record this meeting now. Where the server can't write a
   * recording out, Record keeps the audio on the device, or isn't offered
   * where the device keeps none (`RecorderPlace.keeps`).
   */
  mayRecord: boolean;
  /** Asks the AI question when the officer hasn't answered it. */
  ensureConsent: () => Promise<boolean>;
  /** Opens the meeting another recording is for ("Recording another meeting"). */
  openOther: (meetingId: string) => void;
}): RecorderRow {
  const { copy, keeps, confirm } = place;
  const { state, recorder } = useMeetingRecorder();
  const remove = useRemoveMeetingRecording();
  const writable = canWriteOut(server);
  // Settled when Record is tapped: the officer's answer to the AI question
  // can still turn a recording that would have been written out into one
  // kept on the phone.
  const [onPhone, setOnPhone] = useState(!writable);
  const kept =
    state.phase === "kept" && state.subject.meetingId === meetingId
      ? (recorder?.keptFile() ?? null)
      : null;

  const view = recordingRowView(meetingId, state, server ?? NO_RECORD, {
    writable,
    keptUntil: kept?.until ?? null,
    keeps,
    copy,
  });
  // A build that can't record still shows what the web uploaded, and
  // nothing new is recorded where the officer may not record.
  const canRecord = !!recorder && mayRecord && (keeps || writable);
  const offered = (button: RowButton | null) =>
    button &&
    (canRecord || button.does !== "record") &&
    (place.openSettings || button.does !== "open_settings")
      ? button
      : null;
  const primary = offered(view.primary);
  const actions = view.actions.filter((action) => offered(action));

  // A recording kept past its days goes before its row is drawn (#5289);
  // the launch and the return to the foreground check too.
  const keptPhase = state.phase === "kept";
  useEffect(() => {
    if (keptPhase) void recorder?.expire();
  }, [keptPhase, recorder]);

  /** The AI question, when it is owed: whether the officer said yes. */
  async function consented(): Promise<boolean> {
    if (server?.blocked !== "consent_required") return true;
    try {
      return await ensureConsent();
    } catch {
      return false;
    }
  }

  async function record(): Promise<boolean> {
    if (!canRecord) return false;
    recorder?.clearRefusal();
    // Asked only when owed, so the notice is live at once otherwise. A No
    // still records where the device keeps the audio (#5289).
    const owed = writable && server?.blocked === "consent_required";
    const writtenOut = writable && (!owed || (await consented()));
    if (!writtenOut && !keeps) return false;
    setOnPhone(!writtenOut);
    return true;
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
    const yes = await confirm({
      title: asks?.title ?? copy.stopTitle,
      body:
        state.phase === "recording" && state.subject.keepOnPhone
          ? copy.stopBodyOnPhone
          : copy.stopBody,
      confirmLabel: asks?.confirmLabel ?? copy.stop,
    });
    if (yes) await recorder?.stop();
    return yes;
  }

  async function run(does: RowAction) {
    switch (does) {
      case "record":
        await record();
        return;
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
        const yes = await confirm({
          title: copy.deleteTitle,
          body: copy.deleteBody,
          confirmLabel: copy.delete,
          destructive: true,
        });
        if (yes) await recorder?.discard();
        return;
      }
      case "open_settings":
        return place.openSettings?.();
      case "open_other":
        if (state.phase !== "idle") {
          openOther(state.subject.meetingId);
        }
        return;
      case "stop_transcribing": {
        const yes = await confirm({
          title: copy.stopTranscribingTitle,
          body: copy.stopTranscribingBody,
          confirmLabel: copy.stopTranscribing,
          destructive: true,
        });
        if (yes)
          await remove.mutateAsync({ id: meetingId }).catch(() => undefined);
        return;
      }
    }
  }

  const maxSeconds = server?.max_seconds ?? MAX_MEETING_RECORDING_SECONDS;

  return {
    view,
    primary,
    actions,
    run,
    record,
    finish,
    busy: remove.isPending,
    limit: mayRecord ? recordingLimitLine(server, keeps, copy) : null,
    keptFile:
      kept &&
      state.phase === "kept" &&
      (state.subject.keepOnPhone ||
        (keeps && state.reason === "upload_refused"))
        ? { uri: kept.uri, seconds: state.seconds }
        : null,
    start:
      recorder && canRecord
        ? () =>
            void recorder.start(
              {
                meetingId,
                ...(eventId !== undefined ? { eventId } : {}),
                eventName,
                maxSeconds,
                ...(onPhone ? { keepOnPhone: true as const } : {}),
              },
              true,
            )
        : null,
  };
}

/**
 * How loud the room is, 0 to 1, from a dBFS reading: the 50 dB above -60 is
 * where a voice across a table moves, so quiet reads low and a voice near the
 * microphone fills the bar. The phone's and the browser's one scale.
 */
export function recorderLevelOf(dbfs: number): number {
  if (!Number.isFinite(dbfs)) return 0;
  return Math.min(1, Math.max(0, (dbfs + 60) / 50));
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
export function useRecorderLevels(
  live: boolean,
  /** The device's own reading (`RecorderDevice.level`), or null. */
  read: (() => number | null) | null,
): readonly number[] | null {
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
