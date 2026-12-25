import {
  ResumableUploadError,
  isNetworkFailure,
  uploadResumable,
  type ResumableSource,
  type ResumableUploadTarget,
} from "./resumable-upload";
import { codeOf, statusOf } from "@repo/api-sdk";
import {
  MEETING_RECORDER_FILE_NAME,
  MEETING_RECORDER_FORMAT,
  MEETING_RECORDER_KEEP_DAYS,
  MEETING_RECORDER_STOP_FREE_BYTES,
  MIN_MEETING_RECORDING_SECONDS,
  meetingRecorderSeconds,
  meetingRecorderSpaceNeeded,
} from "@repo/validation";
import {
  IDLE,
  recorderReducer,
  type KeptReason,
  type PauseReason,
  type RecorderEvent,
  type RecorderProblem,
  type RecorderState,
  type RecordingSubject,
} from "./recorder-machine";
import { recordUpload, recordUploadFailure } from "./upload-record";

/**
 * Runs the meeting recorder (`spec/behavior/meetings.md` § Recording in the
 * app): it owns the one recording a device can hold, from the press on
 * Record to the moment the server has the file. `recorder-machine.ts` decides
 * what each state is; this class does the work between them and never decides
 * what the screen says. The phone runs it over its own recorder, the web over
 * the browser's (#8011), so a meeting is recorded by the same rules on both.
 * Where a comment below says "the phone", read "the device": most of these
 * rules were learned on one.
 *
 * It lives above the screens (`recorder-session.ts`), because a two-hour recording
 * must outlast the officer leaving the minutes screen to read chat. Every
 * thing it touches is handed in (`RecorderDevice`, `RecorderStore`,
 * `RecorderApi`, the clock), so its spec walks a whole meeting, a call, a
 * full disk, a dead app and a bad connection without a phone.
 *
 * What makes a recording survive:
 * - The file's place on the phone is written down the moment recording
 *   starts, with the length so far every fifteen seconds. A relaunch finds
 *   it (`restore`) whatever state the app died in.
 * - Nothing but Delete, or the server confirming it has the file, removes
 *   the file. A failed upload goes back to `kept` and can be tried again,
 *   carrying on from what Storage already holds.
 * - The server's upload path is the web's (`POST /v1/meetings/:id/recording`,
 *   a signed resumable upload, then `/uploaded`). The officer confirmed the
 *   notice before recording could start, which is what `notice_confirmed`
 *   reports.
 */

export interface RecorderIdentity {
  userId: string;
  chapterId: string;
}

/** What the phone remembers about its one recording, across restarts. */
export interface StoredRecording {
  v: 1;
  userId: string;
  chapterId: string;
  subject: RecordingSubject;
  uri: string;
  /** When recording started, in milliseconds. */
  startedAt: number;
  /** The recorded length, as last written down. */
  seconds: number;
  /** `recording` on a relaunch means the app died with the microphone open. */
  stage: "recording" | "kept";
  reason: KeptReason;
  /**
   * The upload begun for this file, so a relaunch carries on with it rather
   * than starting over (#7946). Signed for this one object, for two hours.
   */
  upload?: StoredUpload;
  /**
   * End meeting was pressed and its Undo runs until then, in milliseconds
   * (#8045). A relaunch that finds it was ended by the officer: the
   * recorder died with the app, so the file is sent as stopped.
   */
  endingUntil?: number;
}

/** An upload begun for the kept file, as the phone remembers it. */
export interface StoredUpload {
  meetingId: string;
  size: number;
  /** When the server signed it, in milliseconds. */
  at: number;
  target: RecorderUploadTarget;
  /**
   * The file was handed to the phone's uploader at least once, so Storage
   * may already hold all of it: ask the server before sending again.
   */
  handedOff: boolean;
}

export interface RecorderStore {
  /**
   * Every recording the phone remembers, whoever made it. Rejects when the
   * phone's storage can't be read, which is not the same as holding none.
   */
  all: () => Promise<StoredRecording[]>;
  save: (recording: StoredRecording) => Promise<void>;
  /** Forget the recording of this member in this chapter. */
  clear: (identity: RecorderIdentity) => Promise<void>;
}

/** The phone: its microphone, its recorder and its disk. */
export interface RecorderDevice {
  /** Asks for the microphone if it hasn't been answered yet. */
  microphone: () => Promise<"granted" | "denied" | "none">;
  /**
   * Whether a recording can keep going with the screen off. Android needs
   * its notification allowed for that and asks here; iOS always can.
   */
  backgroundAllowed: () => Promise<boolean>;
  /** Free space in bytes, or null when the phone won't say. */
  freeBytes: () => number | null;
  /**
   * Opens the microphone and starts writing a new file, telling `onStep`
   * as each native call answers, so a start that hangs says where (#7990).
   */
  begin: (onStep?: (step: BeginStep) => void) => Promise<{ uri: string }>;
  pause: () => void;
  resume: () => void;
  /**
   * What the recorder says now, or null when there is none. `since`: when
   * sound really stopped, in milliseconds, where the device knows it was
   * before this reading (a laptop that slept reads as stopped only once it
   * wakes, #8011).
   */
  status: () => {
    isRecording: boolean;
    seconds: number;
    since?: number;
  } | null;
  /**
   * How loud the room is now, 0 to 1, or null while nothing is being
   * written. Read by the recorder bar's level (#5288), never by the
   * controller.
   */
  level?: () => number | null;
  /** Closes the file and gives the microphone back. */
  finish: () => Promise<void>;
  /** Told when recording ended without `finish`: the notification's Stop, an error. */
  onEnded: (listener: () => void) => () => void;
  /** Where a remembered file is now, or null when it is gone. */
  locate: (uri: string) => string | null;
  /** A file's size, or null when it isn't there. */
  fileSize: (uri: string) => number | null;
  /**
   * How long a file runs, where the device writes that down as it records.
   * Absent on the phone, whose files are measured by their size
   * (`meetingRecorderSeconds`: one constant bitrate, no length inside).
   */
  fileSeconds?: (uri: string) => number | null;
  /**
   * The name and type a file is sent under, where it isn't the phone's
   * (`MEETING_RECORDER_FORMAT`): a browser picks its own (#8011).
   */
  fileFormat?: (uri: string) => { fileName: string; mimeType: string };
  remove: (uri: string) => void;
  /** The file as something the uploader can read a piece at a time. */
  source: (uri: string, size: number) => ResumableSource;
  /**
   * Sends the whole file with the phone's own uploader (#7946), which keeps
   * going with the screen locked or Frapp in the background: an iOS
   * background session, which goes on even while the app is suspended. Resolves with
   * the answer, whatever its status; rejects when the connection failed or
   * `signal` stopped it. Absent where the phone has none (tests, web), and
   * the controller then sends the file in pieces from JavaScript.
   */
  sendFile?: (
    uri: string,
    url: string,
    options: {
      contentType: string;
      onProgress: (sent: number, total: number) => void;
      signal: AbortSignal;
    },
  ) => Promise<{ status: number; body: string }>;
  /** Deletes every recording file on the phone except these. */
  purge: (keepUris: readonly string[]) => void;
}

export interface RecorderUploadTarget extends ResumableUploadTarget {
  uploadId: string;
}

/** The server, as the web's upload step uses it. */
export interface RecorderApi {
  supabaseUrl: string;
  start: (
    meetingId: string,
    file: {
      file_name: string;
      mime_type: string;
      size_bytes: number;
      duration_seconds: number;
      notice_confirmed: true;
    },
  ) => Promise<RecorderUploadTarget>;
  /** The file is in storage: transcribe it. */
  confirm: (meetingId: string, uploadId: string) => Promise<void>;
  /** Drop an upload this phone gave up on. */
  abandon: (meetingId: string, uploadId: string) => Promise<void>;
  /** A refusal in plain words, or null for a generic line. */
  describe: (error: unknown) => string | null;
}

export interface RecorderClock {
  now: () => number;
  /** Calls `tick` every `ms` until the returned function is called. */
  every: (ms: number, tick: () => void) => () => void;
}

const systemClock: RecorderClock = {
  now: () => Date.now(),
  every: (ms, tick) => {
    const timer = setInterval(tick, ms);
    return () => clearInterval(timer);
  },
};

const TICK_MS = 1000;
/** How often the length so far is written down. */
const REMEMBER_EVERY_TICKS = 15;
/** How often free space is checked while recording. */
const SPACE_EVERY_TICKS = 30;
/** How often a recorder a call paused is asked to carry on. */
const RETRY_RESUME_EVERY_TICKS = 5;
/** Seconds a fresh recording's clock may sit at zero before it is a stall. */
const STALL_TICKS = 4;
/**
 * Seconds a recorder that says it is recording may go without its clock
 * moving before that is told (`clock_stuck`). Past a stall's four, because
 * iOS holds the clock for a moment after a call hands the microphone back.
 * `spec/behavior/observability.md` § Recorder Telemetry and
 * `spec/behavior/meetings.md` § Recording in the app state it as ten
 * seconds, so change it there too.
 */
const CLOCK_STUCK_TICKS = 10;
/**
 * How long the microphone may stay taken before it is told as its own event
 * (`interruption_long`): on 2026-12-15 a meeting recorded 1:38 of its 18
 * minutes and nothing said so (#8045). The same two specs state it as a
 * minute, so change it there too.
 */
const LONG_INTERRUPTION_MS = 60_000;
/**
 * How long one step of a start may sit without the next before the start is
 * given up on (#7990; `spec/behavior/meetings.md` § Recording in the app
 * states both waits, so change it there too). Long enough for a cold recorder to prepare, short
 * enough that a meeting loses little. A guess until phones report.
 */
export const START_HUNG_MS = 8_000;
/**
 * The same while the phone may be showing a permission question (the
 * microphone, Android's notification): someone reading it is not a hang.
 */
export const PERMISSION_WAIT_MS = 30_000;
/** The steps after which the phone may be asking its member something. */
const ASKING_STEPS: readonly StartStep[] = ["mic_asked", "mic_answered"];
/** A signed upload is good for two hours; one older than this starts over. */
const UPLOAD_TARGET_LIFE_MS = 90 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * How long End meeting's Undo stays (#8045; `spec/behavior/meetings.md` §
 * Recording in the app states it, so change it there too): the toast's own
 * five seconds.
 */
export const END_UNDO_MS = 5_000;
/**
 * The shortest interruption written into the notes as a gap ("Not recorded
 * 4:14 to 4:16 PM"): shorter ones are the moment iOS takes to hand the
 * microphone back.
 */
const GAP_LINE_MS = 5_000;
/**
 * How long to wait before each new try at a send the connection dropped,
 * while Frapp is open (#7946). Past the last, it waits for Frapp to come
 * back to the foreground or open again, which try at once.
 */
const SEND_AGAIN_AFTER_MS = [5_000, 15_000, 30_000, 60_000, 120_000];
/** Kept for these reasons, the file goes without a tap once it can. */
const SENDS_BY_ITSELF: readonly KeptReason[] = ["stopped", "upload_failed"];

const ignore = () => undefined;

/** One recording's tally of the time it wasn't recording. */
function newRun() {
  return {
    interruptedAt: null as number | null,
    interruptedMs: 0,
    interruptions: 0,
    /** Times the recorder was asked to carry on since the microphone went. */
    tries: 0,
    /** This interruption's `interruption_long` has been told. */
    longTold: false,
    /**
     * The officer tapped Resume while the microphone was taken, and the
     * phone took the tap: the next second says whether the microphone came
     * back with it.
     */
    resumeUnproven: false,
    pausedAt: null as number | null,
    pausedMs: 0,
    /** The length when the clock last moved, and the ticks since. */
    lastSeconds: 0,
    stillTicks: 0,
    stuckTold: false,
    /** How it stood when End meeting was pressed, for its Undo. */
    endingFrom: null as Exclude<PauseReason, "ending"> | null,
  };
}

const wholeSeconds = (ms: number) => Math.max(0, Math.round(ms / 1000));

/** The upload begun for the kept file, as the controller holds it. */
interface HeldUpload {
  meetingId: string;
  size: number;
  at: number;
  upload: RecorderUploadTarget;
  /** Storage's address for the resumable upload, to carry on from. */
  url: string | null;
  /** Storage has every byte; only the server's confirmation is owed. */
  complete: boolean;
  /** Handed to the phone's uploader before: Storage may have it all. */
  handedOff: boolean;
}

/** What `RecorderDevice.begin` has got through, as it goes. */
type BeginStep = "mode_set" | "prepared" | "recording";

/** The last step a start reached, as the hung start's report names it. */
export type StartStep =
  | "start_requested"
  | "mic_asked"
  | "mic_answered"
  | "background_answered"
  | BeginStep
  | "saved";

/**
 * How long after the tap on Record each step of the start answered, in
 * milliseconds. A step the phone never told is absent.
 */
export type StartMarks = Partial<
  Record<Exclude<StartStep, "start_requested">, number>
>;

/** How a recording ended, as its last report names it. */
export type RecorderEnd = KeptReason | "too_short" | "lost";

/**
 * What the recorder tells as it goes (#7947, #8045): each step of a start,
 * then every time the microphone is lost and found again, and how the whole
 * recording went once it ends. Lengths are seconds of audio (`seconds`) or
 * of the wall clock (`wallSeconds`, `gapSeconds`); nothing names the meeting.
 */
export type RecorderReport =
  | { step: "start_requested" | "mic_asked" | BeginStep | "saved" }
  | { step: "mic_answered"; granted: boolean }
  | { step: "background_answered"; allowed: boolean }
  /** Recording: `ms` from the tap to the clock starting, and each step's mark. */
  | { step: "started"; ms: number; marks: StartMarks }
  /** The start never finished (#7990): given up on after `START_HUNG_MS`. */
  | { step: "start_hung"; lastStep: StartStep }
  | {
      step: "start_refused";
      kind: RecorderProblem;
      lastStep: StartStep;
      ms: number;
    }
  | { step: "start_failed"; error: unknown }
  | { step: "stalled"; isRecording: boolean; seconds: number }
  /** The officer's Pause and Resume. `ok` is false when the phone refused. */
  | { step: "paused" | "resumed"; ok: boolean }
  /** The microphone stopped and nobody here paused it: a call, another app. */
  | { step: "interrupted"; seconds: number; wallSeconds: number }
  /** Still taken after `LONG_INTERRUPTION_MS`. `tries`: times it was asked back. */
  | { step: "interruption_long"; gapSeconds: number; tries: number }
  /** Recording again: handed back (`itself`), or the officer's Resume. */
  | {
      step: "recording_again";
      by: "itself" | "member";
      gapSeconds: number;
      tries: number;
    }
  /** It says it is recording and its clock has stopped moving. */
  | { step: "clock_stuck"; seconds: number }
  /** End meeting was pressed; `from` is how it stood then. */
  | {
      step: "ended";
      from: "recording" | "paused" | "interrupted";
      seconds: number;
    }
  /** Its Undo, inside the five seconds. */
  | { step: "end_undone"; seconds: number }
  /** The recording is over: what it holds against how long it ran. */
  | {
      step: "finished";
      end: RecorderEnd;
      seconds: number;
      wallSeconds: number;
      interruptedSeconds: number;
      pausedSeconds: number;
      interruptions: number;
    }
  /**
   * Found on the next launch: Frapp was closed or killed while it recorded,
   * so only what the file holds is known, not how the recording went.
   */
  | {
      step: "found_after_restart";
      end: "recovered" | "too_short" | "lost";
      seconds: number;
    };
export type RecorderReporter = (report: RecorderReport) => void;

/**
 * What the recorder tells the screens and the phone's own notices as a
 * recording goes (#8045), besides its state:
 *
 * - `lost`: the microphone was taken, or the clock stopped while it says it
 *   records. The runtime posts "Recording paused" when Frapp isn't on
 *   screen.
 * - `again`: recording again after the microphone was taken.
 * - `gap`: an interruption of `GAP_LINE_MS` or more ended (or the recording
 *   stopped during one), from and to in milliseconds, written into the notes.
 */
export type RecorderSignal =
  | { kind: "lost"; subject: RecordingSubject }
  | { kind: "again"; subject: RecordingSubject }
  | { kind: "gap"; subject: RecordingSubject; from: number; to: number };

export class MeetingRecorderController {
  private state: RecorderState = IDLE;
  private readonly listeners = new Set<() => void>();
  private recording: StoredRecording | null = null;
  private api: RecorderApi | null = null;
  private stopWatching: (() => void) | null = null;
  private ticks = 0;
  private uploadAbort: AbortController | null = null;
  private disposed = false;
  /** The upload begun for the kept file, so a retry carries on from it. */
  private target: HeldUpload | null = null;
  /** A new try at a dropped send, waiting its turn. */
  private sendAgain: (() => void) | null = null;
  /** Dropped sends in a row, for how long the next try waits. */
  private dropped = 0;
  /** Where each step of a start is told (Sentry in the app). */
  private report: RecorderReporter = () => {};
  /** This recording's clock has been seen to move, or its stall was told. */
  private clockChecked = false;
  /**
   * Which start is the live one. A start given up on (`start_hung`) is no
   * longer it, so whatever it was waiting on can settle late and change
   * nothing (#7990).
   */
  private startGeneration = 0;
  /** The furthest step the live start has reached, for `start_hung`. */
  private startStep: StartStep = "start_requested";
  /** Stops the live start's watchdog. */
  private stopStartWatch: (() => void) | null = null;
  /** The live start is inside `device.begin`, opening its own recorder. */
  private liveBeginning = false;
  /** When the live start was asked for, and when each of its steps answered. */
  private startAt = 0;
  private startMarks: StartMarks = {};
  /**
   * The recording under way, as its last report tells it (#8045): when the
   * microphone was last lost or paused, how long both have added up to, and
   * how often it was asked back.
   */
  private run = newRun();
  /** Ends the recording once End meeting's Undo lapses. */
  private stopEnding: (() => void) | null = null;
  private readonly signalListeners = new Set<
    (signal: RecorderSignal) => void
  >();

  constructor(
    private readonly identity: RecorderIdentity,
    private readonly device: RecorderDevice,
    private readonly store: RecorderStore,
    private readonly clock: RecorderClock = systemClock,
    private readonly send: typeof uploadResumable = uploadResumable,
  ) {}

  getState = (): RecorderState => this.state;

  /** The device's own reading of the room's level, or null where it has none. */
  get readLevel(): (() => number | null) | null {
    return this.device.level ?? null;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Told each `RecorderSignal`; returns the way to stop listening. */
  onSignal(listener: (signal: RecorderSignal) => void): () => void {
    this.signalListeners.add(listener);
    return () => {
      this.signalListeners.delete(listener);
    };
  }

  private signal(signal: RecorderSignal): void {
    for (const listener of this.signalListeners) {
      try {
        listener(signal);
      } catch {
        // A listener never stops a recording.
      }
    }
  }

  /**
   * Where the recorder tells what happened as a recording starts (#7947: a
   * start that never counted on a real phone left no trace to read).
   */
  setReporter(report: RecorderReporter): void {
    this.report = report;
  }

  /** The server calls, which come from hooks and so arrive after construction. */
  setApi(api: RecorderApi | null): void {
    this.api = api;
    // A send that was waiting only for the server calls goes now.
    void this.sendPending();
  }

  /**
   * Sends a kept recording that is waiting to go by itself (stopped, or its
   * send dropped), at once (#7946). Called when the server calls arrive,
   * after a relaunch finds the file, and each time Frapp comes back to the
   * foreground, so a send the lock screen cut off never needs Try again.
   */
  async sendPending(): Promise<void> {
    await this.sendWaiting(true);
  }

  /** `fresh`: a new chance (foreground, relaunch), so the waits start over. */
  private async sendWaiting(fresh: boolean): Promise<void> {
    if (this.disposed || !this.api) return;
    const state = this.state;
    if (state.phase !== "kept" || state.subject.keepOnPhone) return;
    if (!SENDS_BY_ITSELF.includes(state.reason)) return;
    if (fresh) this.dropped = 0;
    this.cancelSendAgain();
    await this.sendKept();
  }

  private cancelSendAgain(): void {
    this.sendAgain?.();
    this.sendAgain = null;
  }

  /** After a dropped send: try again by itself, waiting longer each time. */
  private scheduleSendAgain(): void {
    this.cancelSendAgain();
    const wait = SEND_AGAIN_AFTER_MS[this.dropped];
    this.dropped += 1;
    if (wait === undefined || this.disposed) return;
    const stop = this.clock.every(wait, () => {
      stop();
      if (this.sendAgain === stop) this.sendAgain = null;
      void this.sendWaiting(false);
    });
    this.sendAgain = stop;
  }

  private dispatch(event: RecorderEvent): void {
    const next = recorderReducer(this.state, event);
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /**
   * On launch: find the recording this phone was holding, if any. One the
   * app died in the middle of is kept as far as it got.
   */
  async restore(): Promise<void> {
    if (this.state.phase !== "idle") return;
    let remembered: StoredRecording[];
    try {
      remembered = await this.store.all();
    } catch {
      // The phone's storage couldn't be read. That is not "nothing is
      // remembered": no file is cleared on a guess.
      return;
    }
    if (this.disposed || this.state.phase !== "idle") return;
    const now = this.clock.now();
    const keep: string[] = [];
    let mine: { stored: StoredRecording; uri: string | null } | null = null;
    for (const stored of remembered) {
      const uri = this.device.locate(stored.uri);
      if (now - stored.startedAt > MEETING_RECORDER_KEEP_DAYS * DAY_MS) {
        // A recording of a room is not left on a phone indefinitely,
        // whoever made it.
        if (uri) this.device.remove(uri);
        await this.store.clear(stored).catch(ignore);
      } else if (
        stored.userId === this.identity.userId &&
        stored.chapterId === this.identity.chapterId
      ) {
        mine = { stored, uri };
      } else if (uri) {
        // Another member's, or another chapter's: not this session's to
        // show, upload or delete. It waits for its owner.
        keep.push(uri);
      }
    }
    if (!mine) {
      this.device.purge(keep);
      return;
    }
    const { stored, uri } = mine;
    const bytes = uri ? this.device.fileSize(uri) : null;
    // Frapp was closed or killed while it recorded, so that recording's end
    // was never told: tell it now, as far as the file says.
    const died = stored.stage === "recording";
    if (!uri || !bytes) {
      if (died) {
        this.report({
          step: "found_after_restart",
          end: "lost",
          seconds: stored.seconds,
        });
      }
      await this.store.clear(this.identity).catch(ignore);
      this.dispatch({ type: "lost", meetingId: stored.subject.meetingId });
      this.device.purge(keep);
      return;
    }
    // A recording cut short is measured by its file, and never taken as
    // shorter than what was written down.
    const seconds = died
      ? this.measured(stored.seconds, uri, bytes)
      : stored.seconds;
    if (died) {
      this.report({
        step: "found_after_restart",
        end:
          seconds < MIN_MEETING_RECORDING_SECONDS ? "too_short" : "recovered",
        seconds,
      });
    }
    if (seconds < MIN_MEETING_RECORDING_SECONDS) {
      this.device.remove(uri);
      await this.store.clear(this.identity).catch(ignore);
      this.device.purge(keep);
      return;
    }
    // Ended by the officer and closed before its Undo ran out: theirs to
    // send, as if the five seconds had passed (#8045).
    const ended = died && stored.endingUntil !== undefined;
    const reason: KeptReason = ended
      ? stored.subject.keepOnPhone
        ? "on_phone"
        : "stopped"
      : died
        ? "recovered"
        : stored.reason;
    const kept: StoredRecording = {
      ...stored,
      uri,
      seconds,
      stage: "kept",
      reason,
    };
    delete kept.endingUntil;
    this.recording = kept;
    await this.store.save(this.recording).catch(ignore);
    // The upload begun before Frapp closed: carry on with it, asking the
    // server first when the phone's uploader may have finished it (#7946).
    if (stored.upload && stored.upload.size === bytes) {
      this.target = {
        meetingId: stored.upload.meetingId,
        size: stored.upload.size,
        at: stored.upload.at,
        upload: stored.upload.target,
        url: null,
        complete: false,
        handedOff: stored.upload.handedOff,
      };
    }
    this.dispatch({
      type: "recovered",
      subject: stored.subject,
      seconds,
      bytes,
      reason,
    });
    this.device.purge([...keep, uri]);
    await this.sendPending();
  }

  /**
   * A recording's length when the clock can't be trusted: what the file
   * says (its size, on the phone), and never less than the clock's last word. Android holds the
   * app's clock while the screen is off, so a recording stopped from its
   * notification an hour in may have a clock that reads six seconds.
   */
  private measured(clockSeconds: number, uri: string, bytes: number): number {
    return Math.max(
      clockSeconds,
      this.device.fileSeconds
        ? (this.device.fileSeconds(uri) ?? 0)
        : meetingRecorderSeconds(bytes),
    );
  }

  /**
   * Starts recording. `noticeConfirmed` is the officer's tick on the
   * recording notice: without it nothing happens, here as on the server.
   */
  async start(
    subject: RecordingSubject,
    noticeConfirmed: boolean,
  ): Promise<void> {
    if (noticeConfirmed !== true || this.state.phase !== "idle") return;
    const generation = ++this.startGeneration;
    this.liveBeginning = false;
    /** This start is still the live one: not given up on, not replaced. */
    const live = () => generation === this.startGeneration;
    this.dispatch({ type: "start_requested", subject });
    this.startStep = "start_requested";
    this.startAt = this.clock.now();
    this.startMarks = {};
    this.report({ step: "start_requested" });
    this.watchStart(generation);
    const step = (report: RecorderReport & { step: StartStep }) => {
      if (!live()) return;
      this.startStep = report.step;
      if (report.step !== "start_requested") {
        this.startMarks[report.step] = this.clock.now() - this.startAt;
      }
      this.report(report);
      // Each step answered starts the wait for the next one over.
      if (report.step !== "saved") this.watchStart(generation);
    };
    const refuse = (kind: RecorderProblem, neededBytes?: number) => {
      if (!live()) return;
      this.unwatchStart();
      this.report(this.refusal(kind));
      this.dispatch({
        type: "start_refused",
        kind,
        ...(neededBytes === undefined ? {} : { neededBytes }),
      });
    };
    let uri: string | null = null;
    try {
      step({ step: "mic_asked" });
      const microphone = await this.device.microphone();
      if (!live()) return;
      step({ step: "mic_answered", granted: microphone === "granted" });
      if (microphone !== "granted") {
        return refuse(
          microphone === "none" ? "no_microphone" : "microphone_denied",
        );
      }
      const allowed = await this.device.backgroundAllowed();
      if (!live()) return;
      step({ step: "background_answered", allowed });
      if (!allowed) return refuse("notifications_denied");
      const needed = meetingRecorderSpaceNeeded(subject.maxSeconds);
      const free = this.device.freeBytes();
      if (free !== null && free < needed) return refuse("low_storage", needed);

      // The session ended (sign-out, another chapter) while the phone was
      // being asked: don't open a microphone nobody can see or stop.
      if (this.disposed) {
        this.unwatchStart();
        return;
      }
      this.liveBeginning = true;
      try {
        uri = (await this.device.begin((at) => step({ step: at }))).uri;
      } finally {
        if (live()) this.liveBeginning = false;
      }
      if (!live()) {
        // Given up on while the recorder was opening, and it opened after
        // all: nobody is watching this one, so close it and drop its file.
        await this.dropLateStart(uri);
        return;
      }
      const recording: StoredRecording = {
        v: 1,
        userId: this.identity.userId,
        chapterId: this.identity.chapterId,
        subject,
        uri,
        startedAt: this.clock.now(),
        seconds: 0,
        stage: "recording",
        reason: "stopped",
      };
      // Written down before the clock starts: a recording the phone can't
      // find again after a crash is one it must not make.
      await this.store.save(recording);
      if (!live()) {
        // Given up on while it was written down. The row is keyed by the
        // member, so a newer recording's row may be the one just written
        // over: put that back, or clear this one when there is none.
        if (this.recording) {
          await this.store.save(this.recording).catch(ignore);
        } else {
          await this.store.clear(this.identity).catch(ignore);
        }
        await this.dropLateStart(uri);
        return;
      }
      this.recording = recording;
      step({ step: "saved" });
      this.unwatchStart();
      // Here, not in `watch`: a start that ends in the same moment (below)
      // reports how it went too, and must not read the recording before.
      this.run = newRun();
      this.dispatch({ type: "started" });
      this.report({
        step: "started",
        ms: this.clock.now() - this.startAt,
        marks: { ...this.startMarks },
      });
      if (this.disposed) {
        // Ended in the moment the microphone opened: close it and keep
        // whatever there is, as `dispose` does for a recording under way.
        await this.finish("outside");
        return;
      }
      this.watch();
    } catch (error) {
      // A start given up on that later failed is nobody's news: its
      // refusal was already told. It still gives the microphone back unless
      // a newer start holds the recorder.
      if (!live()) {
        await this.dropLateStart(uri);
        return;
      }
      // The watchdog stays on through the cleanup: these are native calls
      // too, and one that hangs must not leave the start stuck either.
      this.report({ step: "start_failed", error });
      await this.device.finish().catch(ignore);
      if (uri) this.device.remove(uri);
      this.recording = null;
      await this.store.clear(this.identity).catch(ignore);
      refuse("start_failed");
    }
  }

  /**
   * Gives up on a start whose last step has had no next one for
   * `START_HUNG_MS`, or `PERMISSION_WAIT_MS` while a permission question may
   * be on the screen (#7990). On
   * 2026-12-15 a start on a real phone sat on "Checking" for good, every
   * later tap of Record did nothing, and nothing reached Sentry: a hang
   * before `started` leaves only breadcrumbs, which are never sent alone.
   */
  private watchStart(generation: number): void {
    this.unwatchStart();
    const wait = ASKING_STEPS.includes(this.startStep)
      ? PERMISSION_WAIT_MS
      : START_HUNG_MS;
    const stop = this.clock.every(wait, () => {
      stop();
      if (this.stopStartWatch === stop) this.stopStartWatch = null;
      if (generation !== this.startGeneration) return;
      if (this.state.phase !== "starting" || this.disposed) return;
      const lastStep = this.startStep;
      this.report({ step: "start_hung", lastStep });
      this.report(this.refusal("start_hung"));
      // No longer the live start: whatever it waits on settles harmlessly.
      this.startGeneration += 1;
      this.dispatch({ type: "start_refused", kind: "start_hung" });
    });
    this.stopStartWatch = stop;
  }

  private unwatchStart(): void {
    this.stopStartWatch?.();
    this.stopStartWatch = null;
  }

  /** A start's refusal, with how far it got and how long that took. */
  private refusal(kind: RecorderProblem): RecorderReport {
    return {
      step: "start_refused",
      kind,
      lastStep: this.startStep,
      ms: this.clock.now() - this.startAt,
    };
  }

  /**
   * A start given up on whose recorder opened after all. The microphone is
   * closed unless a newer recording holds the recorder, or a newer start is
   * opening it (that `begin` replaces this recorder itself), and its file
   * never stays behind.
   */
  private async dropLateStart(uri: string | null): Promise<void> {
    // The device is shared by every controller: once this one's session has
    // ended, the recorder may be a newer session's, whose own start releases
    // this one.
    const newerHolds =
      this.disposed ||
      this.state.phase === "recording" ||
      this.state.phase === "saving" ||
      (this.state.phase === "starting" && this.liveBeginning);
    if (!newerHolds) await this.device.finish().catch(ignore);
    if (uri && this.recording?.uri !== uri) this.device.remove(uri);
  }

  private watch(): void {
    this.ticks = 0;
    this.clockChecked = false;
    const stopEnded = this.device.onEnded(() => void this.endedOutside());
    const stopClock = this.clock.every(TICK_MS, () => this.tick());
    this.stopWatching = () => {
      stopEnded();
      stopClock();
    };
  }

  private unwatch(): void {
    this.stopWatching?.();
    this.stopWatching = null;
  }

  /** One second of a recording: read the recorder, and check its limits. */
  tick(): void {
    if (this.state.phase !== "recording") return;
    const status = this.device.status();
    if (!status) return;
    const before = this.state.paused;
    this.dispatch({
      type: "tick",
      seconds: status.seconds,
      isRecording: status.isRecording,
    });
    if (this.state.phase !== "recording") return;
    this.ticks += 1;
    const unproven = this.run.resumeUnproven;
    this.run.resumeUnproven = false;
    if (!unproven) {
      this.pausedChanged(before, "itself", status.since);
    } else if (this.state.paused !== "interrupted") {
      // The officer's Resume took: the microphone is back.
      this.pausedChanged("interrupted", "member");
    }
    // Otherwise the phone took the tap and the microphone is still gone: the
    // same interruption goes on, with its own start and its count of tries.
    this.checkClock(status);
    this.checkProgress(status);
    if (
      (this.state.paused === "user" || this.state.paused === "ending") &&
      status.isRecording
    ) {
      // iOS restarts every recorder when a call ends, one the officer
      // paused included. Their pause stands: what they stopped the
      // recording for must not be recorded.
      try {
        this.device.pause();
      } catch {
        // The next tick tries again.
      }
    } else if (
      this.state.paused === "interrupted" &&
      this.ticks % RETRY_RESUME_EVERY_TICKS === 0
    ) {
      // iOS doesn't always hand the microphone back after a call, and a
      // phone lying on a table has nobody to tap Resume. Asking is
      // harmless while the call is still on; the next tick reads whether
      // it took.
      this.run.tries += 1;
      try {
        this.device.resume();
      } catch {
        // Still taken.
      }
    }
    if (this.state.seconds >= this.state.subject.maxSeconds) {
      void this.finish("max_reached");
      return;
    }
    if (this.ticks % REMEMBER_EVERY_TICKS === 0 && this.recording) {
      this.recording = { ...this.recording, seconds: this.state.seconds };
      void this.store.save(this.recording).catch(ignore);
    }
    if (this.ticks % SPACE_EVERY_TICKS === 0) {
      const free = this.device.freeBytes();
      if (free !== null && free < MEETING_RECORDER_STOP_FREE_BYTES) {
        void this.finish("storage");
      }
    }
  }

  /**
   * A recording whose clock hasn't moved after its first seconds, with
   * nobody's pause to explain it: the microphone never really opened. Said
   * on the screen (`stalled`) and told once, with what the recorder reads.
   */
  private checkClock(status: { isRecording: boolean; seconds: number }): void {
    if (this.clockChecked || this.state.phase !== "recording") return;
    if (this.state.seconds > 0) {
      this.clockChecked = true;
      return;
    }
    if (
      this.state.paused === "user" ||
      this.state.paused === "ending" ||
      this.ticks < STALL_TICKS
    ) {
      return;
    }
    this.clockChecked = true;
    this.dispatch({ type: "stalled" });
    this.report({
      step: "stalled",
      isRecording: status.isRecording,
      seconds: status.seconds,
    });
  }

  /**
   * What a recording under way has to tell beyond its first seconds (#8045):
   * a microphone that has stayed taken for `LONG_INTERRUPTION_MS`, and a
   * recorder that says it is recording while its clock stands still. Each
   * is told once, until the recording gets going again.
   */
  private checkProgress(status: { isRecording: boolean }): void {
    if (this.state.phase !== "recording") return;
    const run = this.run;
    if (
      run.interruptedAt !== null &&
      !run.longTold &&
      this.clock.now() - run.interruptedAt >= LONG_INTERRUPTION_MS
    ) {
      run.longTold = true;
      this.report({
        step: "interruption_long",
        gapSeconds: wholeSeconds(this.clock.now() - run.interruptedAt),
        tries: run.tries,
      });
    }
    const { seconds } = this.state;
    if (seconds > run.lastSeconds || !status.isRecording || this.state.paused) {
      // A clock told as stuck that moves again: the notice it raised goes.
      if (run.stuckTold && seconds > run.lastSeconds) {
        this.signal({ kind: "again", subject: this.state.subject });
      }
      run.lastSeconds = seconds;
      run.stillTicks = 0;
      run.stuckTold = false;
      return;
    }
    // A clock that never moved at all is the stall above, told its own way.
    if (seconds === 0) return;
    run.stillTicks += 1;
    if (run.stuckTold || run.stillTicks < CLOCK_STUCK_TICKS) return;
    run.stuckTold = true;
    this.report({ step: "clock_stuck", seconds });
    this.signal({ kind: "lost", subject: this.state.subject });
  }

  /**
   * Keeps the recording's tally as it stops and starts again, and tells the
   * microphone being lost and found. `by`: who brought it back. A Resume the
   * phone took while the microphone was taken is not told as found until
   * the next second reads it recording (`resumeUnproven`): told at the tap,
   * a Resume every half minute through a call split one long interruption
   * into many short ones, and `interruption_long` never came. `since`: when
   * the sound stopped, where that was before the reading that says so.
   */
  private pausedChanged(
    before: PauseReason | null,
    by: "itself" | "member",
    since?: number,
  ): void {
    if (this.state.phase !== "recording") return;
    const after = this.state.paused;
    // End meeting and its Undo keep their own tally (`end`, `undoEnd`).
    if (before === after || before === "ending" || after === "ending") return;
    const run = this.run;
    const now = this.clock.now();
    const { subject } = this.state;
    if (before === "interrupted") {
      const from = run.interruptedAt ?? now;
      const gap = now - from;
      run.interruptedMs += gap;
      run.interruptedAt = null;
      this.report({
        step: "recording_again",
        by,
        gapSeconds: wholeSeconds(gap),
        tries: run.tries,
      });
      if (gap >= GAP_LINE_MS)
        this.signal({ kind: "gap", subject, from, to: now });
      if (after === null) this.signal({ kind: "again", subject });
    } else if (before === "user") {
      run.pausedMs += now - (run.pausedAt ?? now);
      run.pausedAt = null;
    }
    if (after === "interrupted") {
      // Never before this recording began, whatever the device's clock says.
      run.interruptedAt = Math.min(
        now,
        Math.max(since ?? now, this.recording?.startedAt ?? now),
      );
      run.interruptions += 1;
      run.tries = 0;
      run.longTold = false;
      this.report({
        step: "interrupted",
        seconds: this.state.seconds,
        wallSeconds: this.wallSeconds(now),
      });
      this.signal({ kind: "lost", subject });
    } else if (after === "user") {
      run.pausedAt = now;
    }
  }

  /** How long ago this recording started, by the wall clock. */
  private wallSeconds(now: number): number {
    return wholeSeconds(now - (this.recording?.startedAt ?? now));
  }

  /** The recording is over: tell how it went, once. */
  private reportFinished(end: RecorderEnd, seconds: number): void {
    const run = this.run;
    const now = this.clock.now();
    this.report({
      step: "finished",
      end,
      seconds,
      wallSeconds: this.wallSeconds(now),
      interruptedSeconds: wholeSeconds(
        run.interruptedMs +
          (run.interruptedAt === null ? 0 : now - run.interruptedAt),
      ),
      pausedSeconds: wholeSeconds(
        run.pausedMs + (run.pausedAt === null ? 0 : now - run.pausedAt),
      ),
      interruptions: run.interruptions,
    });
  }

  pause(): void {
    if (this.state.phase !== "recording" || this.state.paused !== null) return;
    try {
      this.device.pause();
      this.dispatch({ type: "paused" });
      // A Resume a moment ago that the next second hadn't yet confirmed:
      // the officer has moved on, so it counts as having taken.
      const before = this.run.resumeUnproven ? "interrupted" : null;
      this.run.resumeUnproven = false;
      this.pausedChanged(before, "member");
      this.report({ step: "paused", ok: true });
    } catch {
      // Still recording; the next tick says so.
      this.report({ step: "paused", ok: false });
    }
  }

  resume(): void {
    if (
      this.state.phase !== "recording" ||
      this.state.paused === null ||
      this.state.paused === "ending"
    ) {
      return;
    }
    const before = this.state.paused;
    if (before === "interrupted") this.run.tries += 1;
    try {
      this.device.resume();
      this.dispatch({ type: "resumed" });
      if (before === "interrupted") this.run.resumeUnproven = true;
      else this.pausedChanged(before, "member");
      this.report({ step: "resumed", ok: true });
    } catch {
      // The microphone is still taken (the call hasn't ended): stay paused.
      this.report({ step: "resumed", ok: false });
    }
  }

  /**
   * End meeting (#8045): paused at once, and stopped and sent once
   * `undoMs` (`END_UNDO_MS`, or longer where the phone's accessibility
   * setting asks a toast's action to stay longer) pass without `undoEnd`. The wait is the controller's, so
   * it runs on when the page is left; it is written down too, so a relaunch
   * finds an ended recording and sends it (`restore`).
   */
  async end(undoMs: number = END_UNDO_MS): Promise<void> {
    if (this.state.phase !== "recording" || this.state.paused === "ending") {
      return;
    }
    const before = this.state.paused;
    const now = this.clock.now();
    if (before === null) {
      try {
        this.device.pause();
      } catch {
        // Still writing: the next tick pauses it, and the stop closes it.
      }
      // Counted as paused until the Undo lapses or is pressed.
      this.run.pausedAt = now;
    }
    this.run.endingFrom = before;
    this.run.resumeUnproven = false;
    this.dispatch({ type: "ending" });
    this.report({
      step: "ended",
      from:
        before === null
          ? "recording"
          : before === "user"
            ? "paused"
            : "interrupted",
      seconds: this.state.seconds,
    });
    this.clearEnding();
    const stop = this.clock.every(undoMs, () => {
      stop();
      if (this.stopEnding !== stop) return;
      this.stopEnding = null;
      void this.stop();
    });
    this.stopEnding = stop;
    if (this.recording) {
      this.recording = { ...this.recording, endingUntil: now + undoMs };
      await this.store.save(this.recording).catch(ignore);
    }
  }

  /** End meeting's Undo: back to how it stood, the same file and clock. */
  async undoEnd(): Promise<void> {
    if (this.state.phase !== "recording" || this.state.paused !== "ending") {
      return;
    }
    this.clearEnding();
    const from = this.run.endingFrom;
    this.run.endingFrom = null;
    if (from === null) {
      const now = this.clock.now();
      this.run.pausedMs += now - (this.run.pausedAt ?? now);
      this.run.pausedAt = null;
      try {
        this.device.resume();
      } catch {
        // Something took the microphone meanwhile: the next tick reads it
        // as taken, and the recorder asks for it back by itself.
      }
    }
    this.dispatch({ type: "end_undone", paused: from });
    this.report({ step: "end_undone", seconds: this.state.seconds });
    if (this.recording) {
      const rest: StoredRecording = { ...this.recording };
      delete rest.endingUntil;
      this.recording = rest;
      await this.store.save(this.recording).catch(ignore);
    }
  }

  private clearEnding(): void {
    this.stopEnding?.();
    this.stopEnding = null;
  }

  /**
   * The officer's Stop: close the file, then send it. A recording made to
   * stay on the phone (`keepOnPhone`) is only kept; Write it out sends it.
   */
  async stop(): Promise<void> {
    if (this.state.phase !== "recording") return;
    if (this.state.subject.keepOnPhone) {
      await this.finish("on_phone");
      return;
    }
    await this.finish("stopped");
    // Read afresh: `finish` moved the recorder on.
    const after = this.getState();
    if (after.phase === "kept" && after.reason === "stopped") {
      await this.sendKept();
    }
  }

  private async finish(reason: KeptReason): Promise<void> {
    if (this.state.phase !== "recording") return;
    // Read before stopping: a stopped recorder reports no length.
    const seconds = Math.max(
      this.state.seconds,
      Math.floor(this.device.status()?.seconds ?? 0),
    );
    this.dispatch({ type: "stop_requested" });
    this.clearEnding();
    this.unwatch();
    await this.device.finish().catch(ignore);
    await this.keep(seconds, reason);
  }

  /** Recording ended and nobody here stopped it. */
  private async endedOutside(): Promise<void> {
    if (this.state.phase !== "recording") return;
    const { seconds, subject } = this.state;
    this.dispatch({ type: "stop_requested" });
    this.clearEnding();
    this.unwatch();
    await this.device.finish().catch(ignore);
    // The recorder is already stopped and reports no length, and the clock
    // may be an hour stale (Android, screen off): measure the file.
    const uri = this.recording?.uri ?? null;
    const bytes = uri ? this.device.fileSize(uri) : null;
    const length = uri && bytes ? this.measured(seconds, uri, bytes) : seconds;
    await this.keep(
      length,
      length >= subject.maxSeconds ? "max_reached" : "outside",
    );
  }

  private async keep(seconds: number, reason: KeptReason): Promise<void> {
    const recording = this.recording;
    const bytes = recording ? this.device.fileSize(recording.uri) : null;
    if (!recording || !bytes) {
      const meetingId =
        this.state.phase === "idle" ? "" : this.state.subject.meetingId;
      this.reportFinished("lost", seconds);
      this.recording = null;
      await this.store.clear(this.identity).catch(ignore);
      this.dispatch({ type: "lost", meetingId });
      return;
    }
    if (seconds < MIN_MEETING_RECORDING_SECONDS) {
      this.reportFinished("too_short", seconds);
      this.device.remove(recording.uri);
      this.recording = null;
      await this.store.clear(this.identity).catch(ignore);
      this.dispatch({ type: "too_short" });
      return;
    }
    // Stopped while the microphone was taken: that gap ends here.
    const open = this.run.interruptedAt;
    const now = this.clock.now();
    if (
      open !== null &&
      now - open >= GAP_LINE_MS &&
      this.state.phase === "saving"
    ) {
      this.signal({
        kind: "gap",
        subject: this.state.subject,
        from: open,
        to: now,
      });
    }
    this.reportFinished(reason, seconds);
    const kept: StoredRecording = {
      ...recording,
      seconds,
      stage: "kept",
      reason,
    };
    delete kept.endingUntil;
    this.recording = kept;
    await this.store.save(this.recording).catch(ignore);
    this.dispatch({ type: "saved", seconds, bytes, reason });
  }

  /** Writes down the upload begun for the kept file, or that there is none. */
  private async rememberTarget(): Promise<void> {
    if (!this.recording) return;
    const target = this.target;
    const rest: StoredRecording = { ...this.recording };
    delete rest.upload;
    this.recording = target
      ? {
          ...rest,
          upload: {
            meetingId: target.meetingId,
            size: target.size,
            at: target.at,
            target: target.upload,
            handedOff: target.handedOff,
          },
        }
      : rest;
    await this.store.save(this.recording).catch(ignore);
  }

  /** Writes down why the kept file is waiting, so a relaunch knows. */
  private async rememberReason(reason: KeptReason): Promise<void> {
    if (!this.recording || this.recording.reason === reason) return;
    this.recording = { ...this.recording, reason };
    await this.store.save(this.recording).catch(ignore);
  }

  private async ended(
    reason: "upload_failed" | "upload_refused" | "upload_cancelled",
    message?: string | null,
  ): Promise<void> {
    // Stopped because this recorder is going (signed out, another chapter):
    // not the officer's Cancel, so the reason on the phone stays as it was
    // and the send carries on by itself next time (#7946).
    if (this.disposed && reason === "upload_cancelled") return;
    await this.rememberReason(reason);
    this.dispatch({
      type: "upload_ended",
      reason,
      ...(message === undefined ? {} : { message }),
    });
    if (reason === "upload_failed") this.scheduleSendAgain();
  }

  /** Upload or Try again: sends the kept file, the waits starting over. */
  async upload(): Promise<void> {
    this.dropped = 0;
    await this.sendKept();
  }

  /** Sends the kept file, carrying on an earlier try where there was one. */
  private async sendKept(): Promise<void> {
    // Its session ended while the file was closing (another chapter, signed
    // out): the server is asked as whoever is there now, so it would refuse
    // this recording for good. Kept as stopped, it goes when they are back.
    if (this.state.phase !== "kept" || this.disposed) return;
    this.cancelSendAgain();
    const recording = this.recording;
    const api = this.api;
    const { subject, seconds } = this.state;
    const size = recording ? this.device.fileSize(recording.uri) : null;
    if (!recording || !size) {
      this.recording = null;
      this.target = null;
      await this.store.clear(this.identity).catch(ignore);
      this.dispatch({ type: "lost", meetingId: subject.meetingId });
      return;
    }
    if (!api) return;

    this.dispatch({ type: "upload_started", total: size });
    const abort = new AbortController();
    this.uploadAbort = abort;
    try {
      let target = this.target;
      if (
        target &&
        target.handedOff &&
        !target.complete &&
        target.meetingId === subject.meetingId &&
        target.size === size
      ) {
        // The phone's uploader had the file before Frapp closed or the send
        // dropped: it may have finished while nobody was watching, however
        // long ago. The server checks Storage; when it has the file this is
        // the end, and otherwise the send below starts again.
        try {
          await api.confirm(subject.meetingId, target.upload.uploadId);
          await this.done(recording.uri, size);
          return;
        } catch (error) {
          // Only "not all there" means send again: a dropped answer or a
          // refusal is handled below like any other.
          if (abort.signal.aborted || apiAnswer(error) !== "missing")
            throw error;
          target.handedOff = false;
        }
      }
      if (
        !target ||
        target.meetingId !== subject.meetingId ||
        target.size !== size ||
        this.clock.now() - target.at > UPLOAD_TARGET_LIFE_MS
      ) {
        const format = this.device.fileFormat?.(recording.uri) ?? {
          fileName: MEETING_RECORDER_FILE_NAME,
          mimeType: MEETING_RECORDER_FORMAT.mimeType,
        };
        const upload = await api.start(subject.meetingId, {
          file_name: format.fileName,
          mime_type: format.mimeType,
          size_bytes: size,
          // The server refuses a length past its longest. The phone stops
          // there itself, but only when its clock runs: Android may hold
          // the clock while the screen is off, so a meeting that ran over is
          // sent as the longest the server takes rather than refused for
          // good. The transcript still covers all of it.
          duration_seconds: Math.min(seconds, subject.maxSeconds),
          notice_confirmed: true,
        });
        target = {
          meetingId: subject.meetingId,
          size,
          at: this.clock.now(),
          upload,
          url: null,
          complete: false,
          handedOff: false,
        };
        this.target = target;
        await this.rememberTarget();
      }
      const held = target;
      if (!held.complete) {
        const sent = await this.sendFile(recording.uri, size, held, api, abort);
        if (sent !== "sent") {
          if (sent === "refused") {
            // This signature is spent, so the next try starts over.
            this.target = null;
            await this.rememberTarget();
            void api
              .abandon(subject.meetingId, held.upload.uploadId)
              .catch(ignore);
          }
          await this.ended(
            sent === "cancelled"
              ? "upload_cancelled"
              : sent === "refused"
                ? "upload_refused"
                : "upload_failed",
          );
          return;
        }
        held.complete = true;
      }
      this.dispatch({ type: "upload_progress", sent: size, total: size });
      await api.confirm(subject.meetingId, held.upload.uploadId);
      await this.done(recording.uri, size);
    } catch (error) {
      if (abort.signal.aborted) {
        await this.ended("upload_cancelled");
      } else if (apiAnswer(error) === "dropped") {
        // No answer from the API, or a server error (starting, or confirming
        // a file Storage already holds): what was sent stays sent, and the
        // upload is kept to confirm or carry on next time.
        await this.ended("upload_failed");
      } else {
        // The API said no, to starting the upload or to taking it.
        this.target = null;
        await this.rememberTarget();
        await this.ended("upload_refused", api.describe(error));
      }
    } finally {
      if (this.uploadAbort === abort) this.uploadAbort = null;
    }
  }

  /** The server has the file: the phone's copy goes now. */
  private async done(uri: string, size: number): Promise<void> {
    this.dispatch({ type: "upload_progress", sent: size, total: size });
    this.device.remove(uri);
    this.recording = null;
    this.target = null;
    this.dropped = 0;
    await this.store.clear(this.identity).catch(ignore);
    this.dispatch({ type: "uploaded" });
  }

  /**
   * Sends the file to Storage: with the phone's own uploader where it has
   * one, which keeps going with the screen locked (#7946); otherwise in
   * pieces from JavaScript, which can carry on from what Storage holds.
   */
  private async sendFile(
    uri: string,
    size: number,
    held: HeldUpload,
    api: RecorderApi,
    abort: AbortController,
  ): Promise<"sent" | "failed" | "refused" | "cancelled"> {
    const onProgress = (sent: number, total: number) =>
      this.dispatch({ type: "upload_progress", sent, total });
    const sendFile = this.device.sendFile?.bind(this.device);
    if (sendFile) {
      held.handedOff = true;
      await this.rememberTarget();
      let answer: { status: number; body: string };
      try {
        answer = await recordUpload(
          () =>
            sendFile(uri, signedUploadUrl(api.supabaseUrl, held.upload), {
              contentType: held.upload.contentType,
              onProgress,
              signal: abort.signal,
            }),
          { byThePhone: true },
        );
      } catch (error) {
        if (abort.signal.aborted) return "cancelled";
        recordUploadFailure(error);
        return "failed";
      }
      const ended = storageAnswer(answer);
      if (ended !== "sent") recordUploadFailure(answer);
      return ended;
    }
    try {
      await this.send(this.device.source(uri, size), held.upload, {
        supabaseUrl: api.supabaseUrl,
        signal: abort.signal,
        resumeUrl: held.url,
        onUploadUrl: (url) => {
          held.url = url;
        },
        onProgress,
      });
      return "sent";
    } catch (error) {
      if (abort.signal.aborted) return "cancelled";
      recordUploadFailure(error);
      if (
        isNetworkFailure(error) ||
        (error instanceof ResumableUploadError && error.failure === "network")
      ) {
        // What Storage holds stays; the next try carries on from it.
        return "failed";
      }
      return "refused";
    }
  }

  /**
   * The kept recording's file and the day it leaves the phone, for playing
   * it back where it can't be written out (#5289). Null unless a finished
   * recording is on this phone.
   */
  keptFile(): { uri: string; until: number } | null {
    if (this.state.phase !== "kept" || !this.recording) return null;
    return {
      uri: this.recording.uri,
      until: this.recording.startedAt + MEETING_RECORDER_KEEP_DAYS * DAY_MS,
    };
  }

  /**
   * Deletes the kept recording once its days on the phone have passed. The
   * launch's `restore` does the same; this is for an app that stays alive
   * for days, read when it comes back to the foreground and when the
   * recording's minutes open (#5289). Whether it went.
   */
  async expire(): Promise<boolean> {
    if (this.state.phase !== "kept" || !this.recording) return false;
    const until =
      this.recording.startedAt + MEETING_RECORDER_KEEP_DAYS * DAY_MS;
    if (this.clock.now() <= until) return false;
    await this.discard();
    return true;
  }

  /** Stops an upload under way. The file stays on the phone. */
  cancelUpload(): void {
    this.uploadAbort?.abort();
  }

  /** Deletes the kept recording from the phone. Nothing is transcribed. */
  async discard(): Promise<void> {
    if (this.state.phase !== "kept") return;
    const { meetingId } = this.state.subject;
    if (this.recording) this.device.remove(this.recording.uri);
    if (this.target && this.api) {
      void this.api
        .abandon(meetingId, this.target.upload.uploadId)
        .catch(ignore);
    }
    this.cancelSendAgain();
    this.dropped = 0;
    this.recording = null;
    this.target = null;
    await this.store.clear(this.identity).catch(ignore);
    this.dispatch({ type: "discarded" });
  }

  clearRefusal(): void {
    this.dispatch({ type: "refusal_cleared" });
  }

  /**
   * The session this recorder belongs to is ending (sign-out, another
   * chapter). A recording under way is closed and kept, so signing back in
   * finds it.
   */
  dispose(): void {
    this.disposed = true;
    this.unwatchStart();
    this.cancelSendAgain();
    this.uploadAbort?.abort();
    this.clearEnding();
    // Ended by the officer, its Undo still showing: theirs to send.
    if (this.state.phase === "recording") {
      void this.finish(
        this.state.paused !== "ending"
          ? "outside"
          : this.state.subject.keepOnPhone
            ? "on_phone"
            : "stopped",
      );
    } else this.unwatch();
    // Signal listeners stay: the stop above may still write its gap, and
    // whoever listens lets go of this recorder themselves.
    this.listeners.clear();
  }
}

/**
 * What an API error means for the upload: the file isn't all in Storage
 * yet, the call never got a real answer (try again), or a refusal.
 */
function apiAnswer(error: unknown): "missing" | "dropped" | "refused" {
  if (codeOf(error) === "meeting.recording_incomplete") return "missing";
  if (isNetworkFailure(error)) return "dropped";
  const status = statusOf(error);
  if (
    status !== undefined &&
    (status >= 500 || status === 408 || status === 429)
  ) {
    return "dropped";
  }
  return "refused";
}

/**
 * Storage's address for sending the whole file at once to the object the
 * API signed (`PUT /storage/v1/object/upload/sign/...`, the address
 * `uploadToSignedUrl` uses). The same token signs the resumable upload.
 */
export function signedUploadUrl(
  supabaseUrl: string,
  target: Pick<RecorderUploadTarget, "bucket" | "path" | "token">,
): string {
  const path = `${target.bucket}/${target.path}`
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/upload/sign/${path}?token=${encodeURIComponent(target.token)}`;
}

/**
 * What Storage's answer to a whole-file send means. A file already there
 * (an earlier send that finished while nobody was watching) counts as sent:
 * the server's confirmation then checks it. A server error is a dropped
 * connection, tried again; any other refusal is final for this signature.
 */
export function storageAnswer(answer: {
  status: number;
  body: string;
}): "sent" | "failed" | "refused" {
  if (answer.status >= 200 && answer.status < 300) return "sent";
  if (
    answer.status === 409 ||
    /"(error|code)"\s*:\s*"Duplicate"/.test(answer.body)
  ) {
    return "sent";
  }
  if (answer.status >= 500 || answer.status === 408 || answer.status === 429) {
    return "failed";
  }
  return "refused";
}
