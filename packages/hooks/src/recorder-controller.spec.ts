import { setRecorder } from "@repo/observability/identified-posthog";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResumableUploadError, type uploadResumable } from "./resumable-upload";
import {
  MEETING_RECORDER_KEEP_DAYS,
  MEETING_RECORDER_STOP_FREE_BYTES,
  meetingRecorderBytes,
} from "@repo/validation";
import {
  END_UNDO_MS,
  MeetingRecorderController,
  PERMISSION_WAIT_MS,
  type RecorderSignal,
  START_HUNG_MS,
  signedUploadUrl,
  storageAnswer,
  type RecorderApi,
  type RecorderDevice,
  type RecorderStore,
  type StoredRecording,
} from "./recorder-controller";
import { recorderIsBusy, type RecordingSubject } from "./recorder-machine";

/**
 * The recorder walked through a secretary's evening without a phone
 * (`spec/behavior/meetings.md` § Recording in the app): a whole meeting, a
 * call in the middle of it, a full disk, an app that dies, and wifi that
 * drops during the upload. The rule under all of them: the audio leaves the
 * phone only when the server has it or the officer deletes it.
 */
const subject: RecordingSubject = {
  meetingId: "meeting-1",
  eventName: "Chapter meeting",
  maxSeconds: 7200,
};
const identity = { userId: "user-1", chapterId: "chapter-1" };
const URI = "file:///documents/ExpoAudio/recording-1.aac";
const GIGABYTE = 1024 * 1024 * 1024;

function harness(
  stored: StoredRecording | null = null,
  { phoneUploader = false }: { phoneUploader?: boolean } = {},
) {
  const files = new Map<string, number>();
  const phone = {
    microphone: "granted" as "granted" | "denied",
    background: true,
    free: (4 * GIGABYTE) as number | null,
    recorder: null as { isRecording: boolean; seconds: number } | null,
    ended: null as (() => void) | null,
    beginFails: false,
    purged: [] as string[][],
    /** Set to hold the next answer until the spec lets it go (#7990). */
    hangMicrophone: null as Promise<void> | null,
    hangBegin: null as Promise<void> | null,
  };
  const device: RecorderDevice = {
    microphone: async () => {
      if (phone.hangMicrophone) await phone.hangMicrophone;
      return phone.microphone;
    },
    backgroundAllowed: async () => phone.background,
    freeBytes: () => phone.free,
    begin: async (onStep) => {
      if (phone.beginFails) throw new Error("no microphone");
      onStep?.("mode_set");
      if (phone.hangBegin) await phone.hangBegin;
      phone.recorder = { isRecording: true, seconds: 0 };
      files.set(URI, 0);
      return { uri: URI };
    },
    pause: () => {
      if (phone.recorder) phone.recorder.isRecording = false;
    },
    resume: () => {
      if (phone.recorder) phone.recorder.isRecording = true;
    },
    status: () => (phone.recorder ? { ...phone.recorder } : null),
    finish: vi.fn(async () => {
      phone.recorder = null;
    }),
    onEnded: (listener) => {
      phone.ended = listener;
      return () => {
        phone.ended = null;
      };
    },
    locate: (uri) => (files.has(uri) ? uri : null),
    fileSize: (uri) => files.get(uri) || null,
    remove: (uri) => void files.delete(uri),
    source: (_uri, size) => ({ size, read: () => "" }),
    purge: (keep) => void phone.purged.push([...keep]),
  };
  /** The phone's own uploader (#7946): answers 200 unless told otherwise. */
  const sendFile = vi.fn<NonNullable<RecorderDevice["sendFile"]>>(
    async (uri, _url, options) => {
      const size = files.get(uri) ?? 0;
      options.onProgress(size, size);
      return { status: 200, body: "{}" };
    },
  );
  if (phoneUploader) device.sendFile = sendFile;

  const keyOf = (who: { userId: string; chapterId: string }) =>
    `${who.userId}:${who.chapterId}`;
  const rows = new Map<string, StoredRecording>();
  if (stored) rows.set(keyOf(stored), stored);
  const disk = {
    rows,
    /** The phone's storage can't be read. */
    failing: false,
    /** What is written down for the member and chapter under test. */
    get value() {
      return rows.get(keyOf(identity)) ?? null;
    },
  };
  const store: RecorderStore = {
    all: async () => {
      if (disk.failing) throw new Error("storage unavailable");
      return [...rows.values()];
    },
    save: async (recording) => {
      rows.set(keyOf(recording), recording);
    },
    clear: async (who) => {
      rows.delete(keyOf(who));
    },
  };

  const time = {
    now: 1_000_000,
    tick: null as (() => void) | null,
    /** The start's watchdog (#7990), apart from the recording's clock. */
    watchdog: null as (() => void) | null,
    /** How long the watchdog last armed waits. */
    watchdogMs: 0,
    /** End meeting's wait for its Undo (#8045). */
    ending: null as (() => void) | null,
  };
  const clock = {
    now: () => time.now,
    every: (ms: number, tick: () => void) => {
      // Only a start's watchdog is armed while the recorder is starting, and
      // only End meeting's wait while it records with that length.
      const phase = controller.getState().phase;
      const slot =
        phase === "starting"
          ? "watchdog"
          : phase === "recording" && ms === END_UNDO_MS
            ? "ending"
            : "tick";
      time[slot] = tick;
      if (slot === "watchdog") time.watchdogMs = ms;
      return () => {
        if (time[slot] === tick) time[slot] = null;
      };
    },
  };

  const send = vi.fn<typeof uploadResumable>(
    async (source, _target, options) => {
      options.onUploadUrl?.("https://storage.test/upload/abc");
      options.onProgress?.(source.size, source.size);
    },
  );
  const api = {
    supabaseUrl: "https://project.supabase.co",
    start: vi.fn<RecorderApi["start"]>(async () => ({
      uploadId: "upload-1",
      bucket: "meeting-recordings",
      path: "chapter-1/meeting-1/upload-1.aac",
      token: "signed",
      contentType: "audio/aac",
    })),
    confirm: vi.fn<RecorderApi["confirm"]>(async () => undefined),
    abandon: vi.fn<RecorderApi["abandon"]>(async () => undefined),
    describe: vi.fn<RecorderApi["describe"]>(() => "Said by the server."),
  };

  const controller = new MeetingRecorderController(
    identity,
    device,
    store,
    clock,
    send,
  );
  controller.setApi(api);

  /** Let the recorder run to `seconds`, with one tick of the clock. */
  const recordTo = (seconds: number) => {
    if (phone.recorder) phone.recorder.seconds = seconds;
    files.set(URI, meetingRecorderBytes(seconds));
    time.now += 1000;
    time.tick?.();
  };

  return {
    controller,
    store,
    device,
    phone,
    files,
    disk,
    time,
    send,
    sendFile,
    api,
    recordTo,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The API's answer when Storage hasn't the whole file. */
const incomplete = () =>
  Object.assign(new Error("Conflict"), {
    status: 409,
    code: "meeting.recording_incomplete",
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a whole meeting", () => {
  it("records, stops, uploads through the web's routes and leaves nothing on the phone", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
    // Written down before a second of audio exists.
    expect(h.disk.value).toMatchObject({
      uri: URI,
      stage: "recording",
      userId: "user-1",
      chapterId: "chapter-1",
    });

    h.recordTo(4500);
    expect(h.controller.getState()).toMatchObject({ seconds: 4500 });

    await h.controller.stop();
    expect(h.api.start).toHaveBeenCalledWith("meeting-1", {
      file_name: "Recorded in Frapp.aac",
      mime_type: "audio/aac",
      size_bytes: meetingRecorderBytes(4500),
      duration_seconds: 4500,
      notice_confirmed: true,
    });
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
  });

  it("never starts without the notice confirmed", async () => {
    const h = harness();
    await h.controller.start(subject, false);
    await h.controller.start(subject, "yes" as unknown as boolean);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.phone.recorder).toBeNull();
  });

  it("writes the length down as it goes, so a dead app loses little", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    for (let second = 1; second <= 15; second += 1) h.recordTo(second);
    await flush();
    expect(h.disk.value).toMatchObject({ seconds: 15, stage: "recording" });
  });
});

describe("refusing to start", () => {
  it("says the microphone is denied", async () => {
    const h = harness();
    h.phone.microphone = "denied";
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toEqual({
      phase: "idle",
      refusal: { kind: "microphone_denied", meetingId: "meeting-1" },
    });
  });

  it("says Android can't keep recording without its notification", async () => {
    const h = harness();
    h.phone.background = false;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "notifications_denied" },
    });
    expect(h.phone.recorder).toBeNull();
  });

  it("checks there is room for a whole meeting before opening the microphone", async () => {
    const h = harness();
    h.phone.free = 20 * 1024 * 1024;
    await h.controller.start(subject, true);
    const state = h.controller.getState();
    expect(state).toMatchObject({ refusal: { kind: "low_storage" } });
    expect(
      state.phase === "idle" && (state.refusal?.neededBytes ?? 0),
    ).toBeGreaterThan(meetingRecorderBytes(7200));
    expect(h.phone.recorder).toBeNull();
  });

  it("records anyway when the phone won't say how much room it has", async () => {
    const h = harness();
    h.phone.free = null;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
  });

  it("gives the microphone back when the recorder won't start", async () => {
    const h = harness();
    h.phone.beginFails = true;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "start_failed" },
    });
    expect(h.device.finish).toHaveBeenCalled();
    expect(h.disk.value).toBeNull();
  });
});

describe("in the middle of a meeting", () => {
  it("shows a phone call as a pause, and carries on when the call ends", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(600);
    // The call: iOS pauses the recorder under the app.
    h.phone.recorder!.isRecording = false;
    h.recordTo(600);
    expect(h.controller.getState()).toMatchObject({ paused: "interrupted" });
    // iOS hands the microphone back by itself.
    h.phone.recorder!.isRecording = true;
    h.recordTo(601);
    expect(h.controller.getState()).toMatchObject({ paused: null });
    // Or it doesn't, and the officer taps Resume.
    h.phone.recorder!.isRecording = false;
    h.recordTo(602);
    h.controller.resume();
    expect(h.phone.recorder!.isRecording).toBe(true);
    expect(h.controller.getState()).toMatchObject({ paused: null });
  });

  it("pauses and resumes on the officer's taps", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(60);
    h.controller.pause();
    expect(h.phone.recorder!.isRecording).toBe(false);
    h.recordTo(60);
    expect(h.controller.getState()).toMatchObject({ paused: "user" });
    h.controller.resume();
    expect(h.controller.getState()).toMatchObject({ paused: null });
  });

  it("stops at the longest the server takes and keeps the recording, without uploading by itself", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(7200);
    await flush();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "max_reached",
      seconds: 7200,
    });
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.files.has(URI)).toBe(true);
  });

  it("sends a meeting that ran past the longest as the longest, so it isn't refused for good", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    // The clock was held with the screen off; the recorder kept going.
    h.recordTo(7900);
    await flush();
    await h.controller.upload();
    expect(h.api.start.mock.calls[0]?.[1]).toMatchObject({
      duration_seconds: 7200,
    });
  });

  it("stops and keeps the recording when the phone runs out of room", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.phone.free = MEETING_RECORDER_STOP_FREE_BYTES - 1;
    for (let second = 1; second <= 30; second += 1) h.recordTo(second * 60);
    await flush();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "storage",
    });
    expect(h.files.has(URI)).toBe(true);
  });

  it("keeps what was recorded when Android's notification stops it", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(1800);
    h.phone.ended?.();
    await flush();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "outside",
      seconds: 1800,
    });
    expect(h.disk.value).toMatchObject({ stage: "kept", reason: "outside" });
  });

  it("measures the file when the notification stops a recording the clock lost track of", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    // Android held the app's clock with the screen off: it last read six
    // seconds, and an hour of audio is in the file.
    h.recordTo(6);
    h.files.set(URI, meetingRecorderBytes(3600));
    h.phone.ended?.();
    await flush();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "outside",
      seconds: 3600,
    });
    expect(h.files.has(URI)).toBe(true);
  });

  it("pauses again when the phone restarts a recorder the officer paused", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(60);
    h.controller.pause();
    // iOS restarts every recorder when a call ends.
    if (h.phone.recorder) h.phone.recorder.isRecording = true;
    h.recordTo(61);
    expect(h.phone.recorder?.isRecording).toBe(false);
    expect(h.controller.getState()).toMatchObject({ paused: "user" });
  });

  it("asks a recorder a call paused to carry on, without a tap", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(60);
    if (h.phone.recorder) h.phone.recorder.isRecording = false;
    h.recordTo(60);
    expect(h.controller.getState()).toMatchObject({ paused: "interrupted" });
    for (let i = 0; i < 5; i += 1) h.recordTo(60);
    expect(h.phone.recorder?.isRecording).toBe(true);
    h.recordTo(61);
    expect(h.controller.getState()).toMatchObject({ paused: null });
  });

  it("opens no microphone when the member signs out while the phone is asked", async () => {
    const h = harness();
    const starting = h.controller.start(subject, true);
    h.controller.dispose();
    await starting;
    expect(h.phone.recorder).toBeNull();
    expect(h.files.has(URI)).toBe(false);
  });

  it("keeps nothing of a recording too short to transcribe", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(4);
    await h.controller.stop();
    expect(h.controller.getState()).toEqual({
      phase: "idle",
      refusal: { kind: "too_short", meetingId: "meeting-1" },
    });
    expect(h.files.has(URI)).toBe(false);
    expect(h.api.start).not.toHaveBeenCalled();
  });

  it("closes and keeps a recording when the member signs out", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(900);
    h.controller.dispose();
    await flush();
    expect(h.disk.value).toMatchObject({ stage: "kept", seconds: 900 });
    expect(h.files.has(URI)).toBe(true);
  });

  it("asks the server nothing once its session has ended as it stopped, and sends when they are back", async () => {
    // Another chapter picked in the second after End meeting: whatever is
    // asked now is asked as that chapter, which refuses it for good.
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(900);
    let closed!: () => void;
    vi.mocked(h.device.finish).mockReturnValueOnce(
      new Promise((resolve) => {
        closed = resolve;
      }),
    );
    const stopping = h.controller.stop();
    h.controller.dispose();
    closed();
    await stopping;
    await flush();
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.disk.value).toMatchObject({ stage: "kept", reason: "stopped" });
  });

  it("is busy without a break from its start until it is sent", async () => {
    const h = harness();
    const busy: boolean[] = [];
    h.controller.subscribe(() =>
      busy.push(recorderIsBusy(h.controller.getState())),
    );
    await h.controller.start(subject, true);
    h.recordTo(900);
    await h.controller.stop();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(busy.pop()).toBe(false);
    expect(busy).not.toContain(false);
  });
});

describe("the app closed", () => {
  const dead = (over: Partial<StoredRecording> = {}): StoredRecording => ({
    v: 1,
    userId: "user-1",
    chapterId: "chapter-1",
    subject,
    uri: URI,
    startedAt: 1_000_000 - 60_000,
    seconds: 5385,
    stage: "recording",
    reason: "stopped",
    ...over,
  });

  it("finds a recording it died in the middle of, measured by what was written", async () => {
    const h = harness(dead());
    // Twelve more seconds reached the file after the last note of its length.
    h.files.set(URI, meetingRecorderBytes(5397));
    await h.controller.restore();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "recovered",
      seconds: 5397,
    });
    expect(h.disk.value).toMatchObject({ stage: "kept", reason: "recovered" });
    // And doesn't send it until the officer says so.
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.phone.purged).toEqual([[URI]]);

    await h.controller.upload();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.files.has(URI)).toBe(false);
  });

  it("tells the end of a recording it died in, as far as the file says (#8045 review)", async () => {
    const found = harness(dead());
    const told = vi.fn();
    found.controller.setReporter(told);
    found.files.set(URI, meetingRecorderBytes(5397));
    await found.controller.restore();
    expect(told).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledWith({
      step: "found_after_restart",
      end: "recovered",
      seconds: 5397,
    });

    const short = harness(dead({ seconds: 2 }));
    const toldShort = vi.fn();
    short.controller.setReporter(toldShort);
    short.files.set(URI, meetingRecorderBytes(2));
    await short.controller.restore();
    expect(toldShort).toHaveBeenCalledWith({
      step: "found_after_restart",
      end: "too_short",
      seconds: 2,
    });

    const gone = harness(dead());
    const toldGone = vi.fn();
    gone.controller.setReporter(toldGone);
    await gone.controller.restore();
    expect(toldGone).toHaveBeenCalledWith({
      step: "found_after_restart",
      end: "lost",
      seconds: 5385,
    });
  });

  it("tells nothing again for a recording that had already ended before Frapp closed", async () => {
    const h = harness(dead({ stage: "kept", reason: "upload_failed" }));
    const told = vi.fn();
    h.controller.setReporter(told);
    h.files.set(URI, meetingRecorderBytes(5385));
    await h.controller.restore();
    expect(told.mock.calls.map(([report]) => report.step)).not.toContain(
      "found_after_restart",
    );
  });

  it("sends a finished recording whose upload never happened, without a tap (#7946)", async () => {
    const h = harness(dead({ stage: "kept", seconds: 3000 }));
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.api.start).toHaveBeenCalledTimes(1);
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
  });

  it("keeps a finished recording the server calls can't send yet, and sends it once they arrive", async () => {
    const h = harness(dead({ stage: "kept", seconds: 3000 }));
    h.controller.setApi(null);
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "stopped",
      seconds: 3000,
    });
    h.controller.setApi(h.api);
    await flush();
    await flush();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("asks the server first when the phone's uploader had the file before Frapp closed", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      at: 1_000_000 - 30_000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    // Storage had it all: confirmed, nothing sent again, nothing new signed.
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-0");
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.sendFile).not.toHaveBeenCalled();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.disk.value).toBeNull();
  });

  it("asks the server first even when the upload's signature has lapsed", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      // Signed three hours ago: too old to send on, not too old to confirm.
      at: 1_000_000 - 3 * 60 * 60 * 1000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-0");
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.sendFile).not.toHaveBeenCalled();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("keeps the upload and sends nothing again when the server can't answer", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      at: 1_000_000 - 30_000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.api.confirm.mockRejectedValueOnce(
      Object.assign(new Error("Service Unavailable"), { status: 503 }),
    );
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.sendFile).not.toHaveBeenCalled();
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.controller.getState()).toMatchObject({ reason: "upload_failed" });
    expect(h.disk.value?.upload).toMatchObject({ handedOff: true });
  });

  it("sends nothing again when the server says the upload was replaced", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      at: 1_000_000 - 30_000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.api.confirm.mockRejectedValueOnce(
      Object.assign(new Error("Conflict"), {
        status: 409,
        code: "meeting.recording_replaced",
      }),
    );
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.sendFile).not.toHaveBeenCalled();
    expect(h.controller.getState()).toMatchObject({ reason: "upload_refused" });
  });

  it("starts a new upload when a lapsed one isn't all there", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      at: 1_000_000 - 3 * 60 * 60 * 1000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.api.confirm.mockRejectedValueOnce(incomplete());
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.api.start).toHaveBeenCalledTimes(1);
    expect(h.sendFile).toHaveBeenCalledTimes(1);
    expect(h.sendFile.mock.calls[0]?.[1]).not.toContain("signed-earlier");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("sends again with the same upload when the server says Storage hasn't all of it", async () => {
    const upload = {
      meetingId: "meeting-1",
      size: meetingRecorderBytes(3000),
      at: 1_000_000 - 30_000,
      target: {
        uploadId: "upload-0",
        bucket: "meeting-recordings",
        path: "chapter-1/meeting-1/upload-0.aac",
        token: "signed-earlier",
        contentType: "audio/aac",
      },
      handedOff: true,
    };
    const h = harness(dead({ stage: "kept", seconds: 3000, upload }), {
      phoneUploader: true,
    });
    h.api.confirm.mockRejectedValueOnce(incomplete());
    h.files.set(URI, meetingRecorderBytes(3000));
    await h.controller.restore();
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.sendFile).toHaveBeenCalledTimes(1);
    expect(h.sendFile.mock.calls[0]?.[1]).toBe(
      "https://project.supabase.co/storage/v1/object/upload/sign/meeting-recordings/chapter-1/meeting-1/upload-0.aac?token=signed-earlier",
    );
    expect(h.api.confirm).toHaveBeenCalledTimes(2);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("leaves a recording whose upload was cancelled or refused for the officer", async () => {
    for (const reason of ["upload_cancelled", "upload_refused"] as const) {
      const h = harness(dead({ stage: "kept", seconds: 3000, reason }));
      h.files.set(URI, meetingRecorderBytes(3000));
      await h.controller.restore();
      expect(h.controller.getState()).toMatchObject({ phase: "kept", reason });
      expect(h.api.start).not.toHaveBeenCalled();
    }
  });

  it("says so when the file is gone", async () => {
    const h = harness(dead());
    await h.controller.restore();
    expect(h.controller.getState()).toEqual({
      phase: "idle",
      refusal: { kind: "lost", meetingId: "meeting-1" },
    });
    expect(h.disk.value).toBeNull();
  });

  it("leaves another member's recording alone: not shown, not sent, not deleted", async () => {
    const h = harness(dead({ userId: "user-2" }));
    h.files.set(URI, meetingRecorderBytes(5385));
    await h.controller.restore();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(true);
    expect(h.disk.rows.get("user-2:chapter-1")).toMatchObject({
      userId: "user-2",
    });
    // The sweep of stray files spares it.
    expect(h.phone.purged).toEqual([[URI]]);
  });

  it("deletes a recording left on the phone past its keep time, whoever made it", async () => {
    const h = harness(
      dead({
        userId: "user-2",
        startedAt:
          1_000_000 - (MEETING_RECORDER_KEEP_DAYS * 24 * 60 * 60 * 1000 + 1),
      }),
    );
    h.files.set(URI, meetingRecorderBytes(5385));
    await h.controller.restore();
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.rows.size).toBe(0);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("keeps another member's unsent recording through this member's own meeting", async () => {
    const theirs = "file:///documents/ExpoAudio/recording-0.aac";
    const h = harness(dead({ userId: "user-2", uri: theirs, stage: "kept" }));
    h.files.set(theirs, meetingRecorderBytes(5385));
    await h.controller.restore();
    await h.controller.start(subject, true);
    h.recordTo(1200);
    await h.controller.stop();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(theirs)).toBe(true);
    expect(h.disk.rows.get("user-2:chapter-1")).toMatchObject({ uri: theirs });
  });

  it("clears no file when the phone's storage can't be read", async () => {
    const h = harness(dead());
    h.files.set(URI, meetingRecorderBytes(5385));
    h.disk.failing = true;
    await h.controller.restore();
    expect(h.phone.purged).toEqual([]);
    expect(h.files.has(URI)).toBe(true);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("clears stray recording files when the phone remembers none", async () => {
    const h = harness();
    await h.controller.restore();
    expect(h.phone.purged).toEqual([[]]);
  });
});

describe("a bad connection", () => {
  async function stoppedAt(seconds: number) {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(seconds);
    return h;
  }

  it("keeps the file when the upload drops, and carries on from where it stopped", async () => {
    const h = await stoppedAt(3600);
    h.send.mockImplementationOnce(async (_source, _target, options) => {
      options.onUploadUrl?.("https://storage.test/upload/abc");
      options.onProgress?.(1000, 28_800_000);
      throw new ResumableUploadError("network");
    });
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_failed",
    });
    expect(h.files.has(URI)).toBe(true);

    await h.controller.upload();
    // The same signed upload, picked up at Storage's own address for it.
    expect(h.api.start).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[1]?.[2]).toMatchObject({
      resumeUrl: "https://storage.test/upload/abc",
    });
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
  });

  it("reads the phone's own network failure as a dropped connection, not a refusal", async () => {
    const h = await stoppedAt(3600);
    // Expo's fetch on a phone throws this, which is not a TypeError.
    class FetchError extends Error {}
    h.api.confirm.mockRejectedValueOnce(
      new FetchError("fetch failed: The network connection was lost."),
    );
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_failed",
    });
    await h.controller.upload();
    // The file Storage already holds is not sent again.
    expect(h.api.start).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("starts a new upload when the signed one is too old to trust", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("network"));
    await h.controller.stop();
    h.time.now += 91 * 60 * 1000;
    await h.controller.upload();
    expect(h.api.start).toHaveBeenCalledTimes(2);
    expect(h.send.mock.calls[1]?.[2]).toMatchObject({ resumeUrl: null });
  });

  it("doesn't send the file twice when only the last step failed", async () => {
    const h = await stoppedAt(3600);
    h.api.confirm.mockRejectedValueOnce(
      new TypeError("Network request failed"),
    );
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_failed",
    });
    await h.controller.upload();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.api.confirm).toHaveBeenCalledTimes(2);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("keeps the file when Storage refuses, drops that upload and starts over next time", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("rejected"));
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_refused",
      message: null,
    });
    expect(h.api.abandon).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.files.has(URI)).toBe(true);
    await h.controller.upload();
    expect(h.api.start).toHaveBeenCalledTimes(2);
  });

  it("keeps the file and says why when the server won't take the recording", async () => {
    const h = await stoppedAt(3600);
    h.api.start.mockRejectedValueOnce(new Error("meeting.standards_refused"));
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_refused",
      message: "Said by the server.",
    });
    expect(h.send).not.toHaveBeenCalled();
    expect(h.files.has(URI)).toBe(true);
  });

  it("stops an upload on Cancel and keeps the file", async () => {
    const h = await stoppedAt(3600);
    h.send.mockImplementationOnce(
      (_source, _target, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(new ResumableUploadError("network")),
          );
        }),
    );
    const stopping = h.controller.stop();
    await flush();
    expect(h.controller.getState()).toMatchObject({ phase: "uploading" });
    h.controller.cancelUpload();
    await stopping;
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_cancelled",
    });
    expect(h.files.has(URI)).toBe(true);
  });

  it("waits, with the file kept, when the server calls aren't there yet", async () => {
    const h = await stoppedAt(3600);
    h.controller.setApi(null);
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "stopped",
    });
  });

  it("tries a dropped send again by itself, and writes down why it is waiting", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("network"));
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({ reason: "upload_failed" });
    expect(h.disk.value).toMatchObject({ reason: "upload_failed" });
    // The wait passes with Frapp open: it goes without a tap.
    h.time.tick?.();
    await flush();
    await flush();
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("tries again at once when Frapp comes back to the foreground", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("network"));
    await h.controller.stop();
    await h.controller.sendPending();
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("starts the waits over on a fresh chance after running out of them", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValue(new ResumableUploadError("network"));
    await h.controller.stop();
    // Five waits pass, each try dropped: then it waits for Frapp to return.
    for (let i = 0; i < 5; i += 1) {
      h.time.tick?.();
      await flush();
      await flush();
    }
    expect(h.send).toHaveBeenCalledTimes(6);
    h.time.tick?.();
    await flush();
    expect(h.send).toHaveBeenCalledTimes(6);
    // Back in the foreground: one try now, and the waits are there again.
    await h.controller.sendPending();
    expect(h.send).toHaveBeenCalledTimes(7);
    h.send.mockReset();
    h.send.mockResolvedValue(undefined);
    h.time.tick?.();
    await flush();
    await flush();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("keeps a send going by itself after Frapp signs out mid-upload", async () => {
    const h = await stoppedAt(3600);
    h.send.mockImplementationOnce(
      (_source, _target, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(new Error("AbortError")),
          );
        }),
    );
    const stopping = h.controller.stop();
    await flush();
    await flush();
    h.controller.dispose();
    await stopping;
    expect(h.disk.value).toMatchObject({ reason: "stopped" });
  });

  it("doesn't send a cancelled upload by itself", async () => {
    const h = await stoppedAt(3600);
    h.controller.setApi(null);
    await h.controller.stop();
    h.controller.setApi(h.api);
    await flush();
    h.send.mockClear();
    h.send.mockImplementationOnce(
      (_source, _target, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(new ResumableUploadError("network")),
          );
        }),
    );
    // Already sent once above; record a fresh meeting to cancel.
    const g = await stoppedAt(3600);
    g.send.mockImplementationOnce(
      (_source, _target, options) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(new ResumableUploadError("network")),
          );
        }),
    );
    const stopping = g.controller.stop();
    await flush();
    g.controller.cancelUpload();
    await stopping;
    await g.controller.sendPending();
    expect(g.send).toHaveBeenCalledTimes(1);
    expect(g.controller.getState()).toMatchObject({
      reason: "upload_cancelled",
    });
    expect(g.disk.value).toMatchObject({ reason: "upload_cancelled" });
  });

  it("says the file is lost when it vanished before the upload", async () => {
    const h = await stoppedAt(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("network"));
    await h.controller.stop();
    h.files.delete(URI);
    await h.controller.upload();
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "lost", meetingId: "meeting-1" },
    });
    expect(h.disk.value).toBeNull();
  });
});

describe("the phone's own uploader (#7946)", () => {
  async function stoppedAt(seconds: number) {
    const h = harness(null, { phoneUploader: true });
    await h.controller.start(subject, true);
    h.recordTo(seconds);
    return h;
  }

  it("hands the whole file to the phone, which keeps sending with the screen locked", async () => {
    const h = await stoppedAt(3600);
    await h.controller.stop();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.sendFile).toHaveBeenCalledTimes(1);
    const [uri, url, options] = h.sendFile.mock.calls[0]!;
    expect(uri).toBe(URI);
    expect(url).toBe(
      "https://project.supabase.co/storage/v1/object/upload/sign/meeting-recordings/chapter-1/meeting-1/upload-1.aac?token=signed",
    );
    expect(options.contentType).toBe("audio/aac");
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
  });

  it("writes the upload down before handing it over, so a relaunch carries on with it", async () => {
    const h = await stoppedAt(3600);
    let written: StoredRecording | null = null;
    h.sendFile.mockImplementationOnce(async () => {
      written = h.disk.value;
      throw new Error("The network connection was lost.");
    });
    await h.controller.stop();
    expect(written).toMatchObject({
      upload: {
        meetingId: "meeting-1",
        handedOff: true,
        target: { uploadId: "upload-1", token: "signed" },
      },
    });
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_failed",
    });
  });

  it("counts a file Storage already holds as sent, and lets the server check it", async () => {
    const h = await stoppedAt(3600);
    h.sendFile.mockResolvedValueOnce({
      status: 400,
      body: '{"statusCode":"409","error":"Duplicate","message":"The resource already exists"}',
    });
    await h.controller.stop();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("reads a server error as a dropped connection and a refusal as final for that upload", async () => {
    const h = await stoppedAt(3600);
    const uiEvent = vi.fn();
    setRecorder({ uiEvent, upload: () => vi.fn() } as never);
    const answer = { status: 503, body: "" };
    h.sendFile.mockResolvedValueOnce(answer);
    await h.controller.stop();
    setRecorder(null);
    expect(uiEvent.mock.calls).toEqual([
      ["upload-failed", { kind: "refused", status: 503 }, answer],
    ]);
    expect(h.controller.getState()).toMatchObject({ reason: "upload_failed" });
    expect(h.api.abandon).not.toHaveBeenCalled();

    h.sendFile.mockResolvedValueOnce({
      status: 400,
      body: '{"statusCode":"403","error":"InvalidJWT","message":"jwt expired"}',
    });
    h.api.confirm.mockRejectedValueOnce(incomplete());
    await h.controller.upload();
    expect(h.controller.getState()).toMatchObject({ reason: "upload_refused" });
    expect(h.api.abandon).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.disk.value?.upload).toBeUndefined();
  });

  it("records one that lost its connection as that, with what it failed with", async () => {
    const h = await stoppedAt(3600);
    const uiEvent = vi.fn();
    const ended = vi.fn();
    const upload = vi.fn(() => ended);
    setRecorder({ uiEvent, upload } as never);
    const error = Object.assign(new Error("Unable to upload a file: lost"), {
      code: "ERR_UNABLE_TO_UPLOAD",
    });
    h.sendFile.mockRejectedValueOnce(error);
    await h.controller.stop();
    setRecorder(null);
    // It goes on after the app has closed, so its row waits for a failure.
    expect(upload.mock.calls).toEqual([[true]]);
    expect(ended.mock.calls).toEqual([[{ outcome: "failed", error }]]);
    expect(uiEvent.mock.calls).toEqual([
      [
        "upload-failed",
        { kind: "network", status: "none", code: "ERR_UNABLE_TO_UPLOAD" },
        error,
      ],
    ]);
  });

  it("stops the phone's upload on Cancel and keeps the file", async () => {
    const h = await stoppedAt(3600);
    h.sendFile.mockImplementationOnce(
      (_uri, _url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () =>
            reject(new Error("AbortError")),
          );
        }),
    );
    const stopping = h.controller.stop();
    await flush();
    await flush();
    h.controller.cancelUpload();
    await stopping;
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "upload_cancelled",
    });
    expect(h.files.has(URI)).toBe(true);
  });
});

describe("Storage's answers", () => {
  it("names the object in the signed address, each part escaped", () => {
    expect(
      signedUploadUrl("https://x.supabase.co/", {
        bucket: "meeting-audio",
        path: "c/m/a b.aac",
        token: "t+/=",
      }),
    ).toBe(
      "https://x.supabase.co/storage/v1/object/upload/sign/meeting-audio/c/m/a%20b.aac?token=t%2B%2F%3D",
    );
  });

  it("reads each answer", () => {
    expect(storageAnswer({ status: 200, body: "" })).toBe("sent");
    expect(storageAnswer({ status: 409, body: "" })).toBe("sent");
    expect(storageAnswer({ status: 400, body: '{"error":"Duplicate"}' })).toBe(
      "sent",
    );
    expect(storageAnswer({ status: 502, body: "" })).toBe("failed");
    expect(storageAnswer({ status: 429, body: "" })).toBe("failed");
    expect(storageAnswer({ status: 413, body: "" })).toBe("refused");
    expect(storageAnswer({ status: 400, body: '{"error":"InvalidJWT"}' })).toBe(
      "refused",
    );
  });
});

describe("kept on the phone where it can't be written out (#5289)", () => {
  const onPhone: RecordingSubject = { ...subject, keepOnPhone: true };
  const DAY_MS = 24 * 60 * 60 * 1000;

  it("keeps the file on Stop and sends nothing", async () => {
    const h = harness();
    await h.controller.start(onPhone, true);
    h.recordTo(3600);
    await h.controller.stop();
    expect(h.api.start).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "on_phone",
      seconds: 3600,
      subject: { keepOnPhone: true },
    });
    expect(h.files.has(URI)).toBe(true);
    expect(h.disk.value).toMatchObject({
      stage: "kept",
      reason: "on_phone",
      subject: { keepOnPhone: true },
    });
  });

  it("says where the file is and the day it leaves the phone", async () => {
    const h = harness();
    const startedAt = h.time.now;
    expect(h.controller.keptFile()).toBeNull();
    await h.controller.start(onPhone, true);
    h.recordTo(600);
    expect(h.controller.keptFile()).toBeNull();
    await h.controller.stop();
    expect(h.controller.keptFile()).toEqual({
      uri: URI,
      until: startedAt + MEETING_RECORDER_KEEP_DAYS * DAY_MS,
    });
  });

  it("is found again after a relaunch, still kept and still unsent", async () => {
    const first = harness();
    await first.controller.start(onPhone, true);
    first.recordTo(1200);
    await first.controller.stop();
    const stored = first.disk.value!;

    const h = harness(stored);
    h.files.set(URI, meetingRecorderBytes(1200));
    await h.controller.restore();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "on_phone",
      subject: { keepOnPhone: true },
    });
    expect(h.api.start).not.toHaveBeenCalled();
  });

  it("Write it out sends it through the same upload, then leaves nothing on the phone", async () => {
    const h = harness();
    await h.controller.start(onPhone, true);
    h.recordTo(2400);
    await h.controller.stop();
    await h.controller.upload();
    expect(h.api.start).toHaveBeenCalledWith(
      "meeting-1",
      expect.objectContaining({
        notice_confirmed: true,
        duration_seconds: 2400,
      }),
    );
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
    expect(h.controller.keptFile()).toBeNull();
  });

  it("goes once its 7 days pass while the app stays open, and not before", async () => {
    const h = harness();
    await h.controller.start(onPhone, true);
    h.recordTo(600);
    await h.controller.stop();
    h.time.now += MEETING_RECORDER_KEEP_DAYS * DAY_MS - 60_000;
    expect(await h.controller.expire()).toBe(false);
    expect(h.files.has(URI)).toBe(true);
    h.time.now += 120_000;
    expect(await h.controller.expire()).toBe(true);
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
    expect(h.api.start).not.toHaveBeenCalled();
  });

  it("goes after its 7 days like any other", async () => {
    const first = harness();
    await first.controller.start(onPhone, true);
    first.recordTo(1200);
    await first.controller.stop();
    const stored = first.disk.value!;

    const h = harness(stored);
    h.files.set(URI, meetingRecorderBytes(1200));
    h.time.now = stored.startedAt + (MEETING_RECORDER_KEEP_DAYS + 1) * DAY_MS;
    await h.controller.restore();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
  });
});

describe("Delete", () => {
  it("removes the kept file, drops the upload it had begun and transcribes nothing", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(3600);
    h.send.mockRejectedValueOnce(new ResumableUploadError("network"));
    await h.controller.stop();
    await h.controller.discard();
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
    expect(h.api.abandon).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.api.confirm).not.toHaveBeenCalled();
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("does nothing while the microphone is open", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(30);
    await h.controller.discard();
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
    expect(h.files.has(URI)).toBe(true);
  });
});

describe("a device that says more than the phone's (#8011)", () => {
  it("sends a file under the name and type the device gives it", async () => {
    const h = harness();
    h.device.fileFormat = () => ({
      fileName: "meeting.webm",
      mimeType: "audio/webm",
    });
    await h.controller.start(subject, true);
    h.recordTo(900);
    await h.controller.stop();
    expect(h.api.start).toHaveBeenCalledWith(
      "meeting-1",
      expect.objectContaining({
        file_name: "meeting.webm",
        mime_type: "audio/webm",
      }),
    );
  });

  it("takes a file's length from the device, not from a size that isn't the phone's bitrate", async () => {
    const stored: StoredRecording = {
      v: 1,
      userId: "user-1",
      chapterId: "chapter-1",
      subject,
      uri: URI,
      startedAt: 1_000_000 - 900_000,
      seconds: 600,
      stage: "recording",
      reason: "stopped",
    };
    const h = harness(stored);
    // Four times the phone's bytes for the same quarter hour.
    h.files.set(URI, meetingRecorderBytes(3600));
    h.device.fileSeconds = () => 890;
    await h.controller.restore();
    expect(h.controller.getState()).toMatchObject({
      phase: "kept",
      reason: "recovered",
      seconds: 890,
    });
  });

  it("dates a gap from when the sound stopped, not from when it was noticed", async () => {
    const h = harness();
    const signals: RecorderSignal[] = [];
    h.controller.onSignal((signal) => signals.push(signal));
    await h.controller.start(subject, true);
    h.recordTo(600);
    const stopped = h.time.now;
    // A laptop asleep for an hour reads as stopped once it is awake.
    h.time.now += 3_600_000;
    h.device.status = () => ({
      isRecording: false,
      seconds: 600,
      since: stopped,
    });
    h.recordTo(600);
    h.device.status = () => ({ isRecording: true, seconds: 601 });
    h.recordTo(601);
    expect(signals).toContainEqual({
      kind: "gap",
      subject,
      from: stopped,
      to: h.time.now,
    });
  });

  it("says a device with no microphone has none, not that it was refused", async () => {
    const h = harness();
    h.device.microphone = async () => "none";
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({
      phase: "idle",
      refusal: { kind: "no_microphone", meetingId: "meeting-1" },
    });
  });
});

describe("listeners", () => {
  it("are told of each change and not of a tick that changes nothing", async () => {
    const h = harness();
    const heard = vi.fn();
    const off = h.controller.subscribe(heard);
    await h.controller.start(subject, true);
    expect(heard).toHaveBeenCalledTimes(2);
    h.recordTo(0);
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    h.recordTo(5);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("telling how a start went (#7947)", () => {
  it("tells each step, and the error a start threw", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    h.phone.beginFails = true;
    await h.controller.start(subject, true);
    const steps = () => told.mock.calls.map(([report]) => report.step);
    expect(steps()).toEqual([
      "start_requested",
      "mic_asked",
      "mic_answered",
      "background_answered",
      "start_failed",
      "start_refused",
    ]);
    expect(told).toHaveBeenCalledWith({ step: "mic_answered", granted: true });
    expect(told.mock.calls[4]![0].error).toBeInstanceOf(Error);

    told.mockClear();
    h.phone.beginFails = false;
    await h.controller.start(subject, true);
    expect(steps()).toEqual([
      "start_requested",
      "mic_asked",
      "mic_answered",
      "background_answered",
      "mode_set",
      "saved",
      "started",
    ]);
    // A healthy start leaves no watchdog behind.
    expect(h.time.watchdog).toBeNull();
  });

  it("says a clock that never moved, once, and lets it go when it does", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    await h.controller.start(subject, true);
    told.mockClear();
    for (let i = 0; i < 3; i += 1) h.recordTo(0);
    expect(h.controller.getState()).not.toHaveProperty("stalled");
    h.recordTo(0);
    expect(h.controller.getState()).toMatchObject({ stalled: true });
    expect(told).toHaveBeenCalledWith({
      step: "stalled",
      isRecording: true,
      seconds: 0,
    });
    h.recordTo(0);
    expect(told).toHaveBeenCalledTimes(1);
    h.recordTo(6);
    expect(h.controller.getState()).not.toHaveProperty("stalled");
    expect(h.controller.getState()).toMatchObject({ seconds: 6 });
  });

  it("never calls a clock that moved a stall", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    await h.controller.start(subject, true);
    for (let i = 1; i <= 6; i += 1) h.recordTo(i);
    expect(told.mock.calls.map(([report]) => report.step)).not.toContain(
      "stalled",
    );
  });
});

/** A promise the spec lets go of when it chooses. */
function held() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe("a start that never finishes (#7990)", () => {
  it("gives up when the microphone question never answers, and Record works again", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    const microphone = held();
    h.phone.hangMicrophone = microphone.promise;
    void h.controller.start(subject, true);
    await flush();
    expect(h.controller.getState()).toMatchObject({ phase: "starting" });
    // Another tap while it hangs does nothing, as on the phone.
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "starting" });
    // The phone may be showing the microphone question: it waits longer.
    expect(h.time.watchdogMs).toBe(PERMISSION_WAIT_MS);

    h.time.watchdog!();
    expect(h.controller.getState()).toEqual({
      phase: "idle",
      refusal: { kind: "start_hung", meetingId: "meeting-1" },
    });
    expect(told).toHaveBeenCalledWith({
      step: "start_hung",
      lastStep: "mic_asked",
    });
    expect(h.time.watchdog).toBeNull();

    // The question answers late: nothing moves.
    microphone.release();
    await flush();
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "start_hung" },
    });
    expect(h.phone.recorder).toBeNull();

    h.phone.hangMicrophone = null;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
    h.recordTo(3);
    expect(h.controller.getState()).toMatchObject({ seconds: 3 });
  });

  it("gives up when the recorder never opens, and closes it if it opens late", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    const begin = held();
    h.phone.hangBegin = begin.promise;
    void h.controller.start(subject, true);
    await flush();
    // Past the questions, each native step gets the short wait.
    expect(h.time.watchdogMs).toBe(START_HUNG_MS);
    h.time.watchdog!();
    expect(told).toHaveBeenCalledWith({
      step: "start_hung",
      lastStep: "mode_set",
    });
    expect(h.controller.getState()).toMatchObject({
      phase: "idle",
      refusal: { kind: "start_hung" },
    });

    // It opens after all, with nobody watching: closed, its file gone,
    // nothing written down, and no second report.
    told.mockClear();
    begin.release();
    await flush();
    expect(h.device.finish).toHaveBeenCalled();
    expect(h.phone.recorder).toBeNull();
    expect(h.files.has(URI)).toBe(false);
    expect(h.disk.value).toBeNull();
    expect(told).not.toHaveBeenCalled();
    expect(h.controller.getState()).toMatchObject({ phase: "idle" });
  });

  it("leaves a newer recording alone when the hung one settles late", async () => {
    const h = harness();
    const begin = held();
    h.phone.hangBegin = begin.promise;
    void h.controller.start(subject, true);
    await flush();
    h.time.watchdog!();

    // The officer taps Record again and this one opens.
    h.phone.hangBegin = null;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
    vi.mocked(h.device.finish).mockClear();

    begin.release();
    await flush();
    expect(h.device.finish).not.toHaveBeenCalled();
    expect(h.files.has(URI)).toBe(true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
  });

  it("closes a late recorder while a newer start is still asking, so a refusal leaves none open", async () => {
    const h = harness();
    const begin = held();
    h.phone.hangBegin = begin.promise;
    void h.controller.start(subject, true);
    await flush();
    h.time.watchdog!();

    // A newer start is still on the microphone question when the old
    // recorder opens; then the question is refused.
    h.phone.hangBegin = null;
    const question = held();
    h.phone.hangMicrophone = question.promise;
    h.phone.microphone = "denied";
    void h.controller.start(subject, true);
    await flush();
    begin.release();
    await flush();
    expect(h.device.finish).toHaveBeenCalled();
    expect(h.phone.recorder).toBeNull();
    question.release();
    await flush();
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "microphone_denied" },
    });
    expect(h.phone.recorder).toBeNull();
  });

  it("keeps a newer recording's row when a start given up on finishes writing late", async () => {
    const h = harness();
    let letGo!: () => void;
    const save = h.store.save;
    h.store.save = vi.fn(async (recording) => {
      await save(recording);
      await new Promise<void>((resolve) => (letGo = resolve));
    });
    void h.controller.start(subject, true);
    await flush();
    const late = letGo;
    h.time.watchdog!();
    expect(h.controller.getState()).toMatchObject({
      refusal: { kind: "start_hung" },
    });

    h.store.save = save;
    await h.controller.start(subject, true);
    expect(h.controller.getState()).toMatchObject({ phase: "recording" });
    late();
    await flush();
    expect(h.disk.value).toMatchObject({ stage: "recording" });
    h.recordTo(20);
    await h.controller.stop();
    expect(h.controller.getState()).not.toMatchObject({
      refusal: { kind: "lost" },
    });
  });

  it("never opens a recorder when the microphone answers late under a newer recording", async () => {
    const h = harness();
    const microphone = held();
    h.phone.hangMicrophone = microphone.promise;
    void h.controller.start(subject, true);
    await flush();
    h.time.watchdog!();

    h.phone.hangMicrophone = null;
    await h.controller.start(subject, true);
    const recorder = h.phone.recorder;
    h.recordTo(5);
    microphone.release();
    await flush();
    // The same recorder, still counting: nothing began again over it.
    expect(h.phone.recorder).toBe(recorder);
    h.recordTo(6);
    expect(h.controller.getState()).toMatchObject({
      phase: "recording",
      seconds: 6,
    });
  });

  it("never gives up on a start that finished", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    await h.controller.start(subject, true);
    expect(h.time.watchdog).toBeNull();
    expect(told.mock.calls.map(([report]) => report.step)).not.toContain(
      "start_hung",
    );
  });

  it("stops watching when the session ends mid-start", async () => {
    const h = harness();
    h.phone.hangMicrophone = held().promise;
    void h.controller.start(subject, true);
    await flush();
    h.controller.dispose();
    expect(h.time.watchdog).toBeNull();
  });
});

/**
 * #8045: on 2026-12-15 a meeting recorded 1:38 of its 18 minutes, the
 * screen never said why, and nothing had been told to anyone. A recording
 * under way now tells when the microphone goes and comes back, and how the
 * whole recording went when it ends.
 */
describe("telling how a recording went (#8045)", () => {
  const recording = async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    await h.controller.start(subject, true);
    told.mockClear();
    const steps = () => told.mock.calls.map(([report]) => report.step);
    const last = (step: string) =>
      told.mock.calls
        .map(([report]) => report)
        .filter((r) => r.step === step)
        .at(-1);
    return { ...h, told, steps, last };
  };
  /** A call takes the microphone, and asking for it back does nothing. */
  const takeMicrophone = (h: Awaited<ReturnType<typeof recording>>) => {
    h.device.resume = vi.fn();
    h.phone.recorder!.isRecording = false;
  };

  it("tells how long the start took and when each step answered", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    const begin = held();
    h.phone.hangBegin = begin.promise;
    const starting = h.controller.start(subject, true);
    await flush();
    h.time.now += 500;
    begin.release();
    await starting;
    expect(told).toHaveBeenLastCalledWith({
      step: "started",
      ms: 500,
      marks: {
        mic_asked: 0,
        mic_answered: 0,
        background_answered: 0,
        mode_set: 0,
        saved: 500,
      },
    });
  });

  it("tells a refused start with how far it got", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    h.phone.microphone = "denied";
    await h.controller.start(subject, true);
    expect(told).toHaveBeenLastCalledWith({
      step: "start_refused",
      kind: "microphone_denied",
      lastStep: "mic_answered",
      ms: 0,
    });
  });

  it("tells the microphone being taken, staying taken, and coming back", async () => {
    const h = await recording();
    h.recordTo(98);
    takeMicrophone(h);
    h.recordTo(98);
    expect(h.told).toHaveBeenCalledTimes(1);
    expect(h.told).toHaveBeenCalledWith({
      step: "interrupted",
      seconds: 98,
      wallSeconds: 2,
    });

    // A minute on, still taken, after asking for it back every five seconds.
    for (let i = 0; i < 59; i += 1) h.recordTo(98);
    expect(h.told).toHaveBeenCalledTimes(1);
    h.recordTo(98);
    expect(h.told).toHaveBeenLastCalledWith({
      step: "interruption_long",
      gapSeconds: 60,
      tries: 12,
    });
    expect(h.device.resume).toHaveBeenCalledTimes(12);
    // Told once, however long the call lasts.
    for (let i = 0; i < 90; i += 1) h.recordTo(98);
    expect(h.steps()).toEqual(["interrupted", "interruption_long"]);

    // The call ends and iOS hands the microphone back.
    h.phone.recorder!.isRecording = true;
    h.recordTo(99);
    expect(h.told).toHaveBeenLastCalledWith({
      step: "recording_again",
      by: "itself",
      gapSeconds: 151,
      tries: 30,
    });
    expect(h.controller.getState()).toMatchObject({ paused: null });
  });

  it("tells a second interruption as its own, with its own count of tries", async () => {
    const h = await recording();
    h.recordTo(10);
    takeMicrophone(h);
    for (let i = 0; i < 8; i += 1) h.recordTo(10);
    h.phone.recorder!.isRecording = true;
    h.recordTo(11);
    h.phone.recorder!.isRecording = false;
    h.recordTo(11);
    h.phone.recorder!.isRecording = true;
    h.recordTo(12);
    expect(h.steps()).toEqual([
      "interrupted",
      "recording_again",
      "interrupted",
      "recording_again",
    ]);
    expect(h.last("recording_again")).toMatchObject({
      gapSeconds: 1,
      tries: 0,
    });
  });

  it("tells the officer's Resume bringing the microphone back", async () => {
    const h = await recording();
    h.recordTo(10);
    h.phone.recorder!.isRecording = false;
    h.recordTo(10);
    h.recordTo(10);
    h.controller.resume();
    // The tap is told at once; the microphone is told as found only when
    // the next second reads it recording.
    expect(h.steps()).toEqual(["interrupted", "resumed"]);
    expect(h.last("resumed")).toEqual({ step: "resumed", ok: true });
    h.recordTo(11);
    expect(h.steps()).toEqual(["interrupted", "resumed", "recording_again"]);
    expect(h.last("recording_again")).toEqual({
      step: "recording_again",
      by: "member",
      gapSeconds: 2,
      tries: 1,
    });
  });

  it("counts Resume taps through a call as the one interruption it is (#8045 review)", async () => {
    const h = await recording();
    h.recordTo(98);
    // The phone takes each tap, and the call still has the microphone.
    takeMicrophone(h);
    h.recordTo(98);
    for (let second = 1; second <= 150; second += 1) {
      if (second % 30 === 0) h.controller.resume();
      h.recordTo(98);
    }
    // Still told as taken after its minute: no tap started the count again.
    expect(h.steps().filter((step) => step !== "resumed")).toEqual([
      "interrupted",
      "interruption_long",
    ]);
    expect(h.last("interruption_long")).toMatchObject({ gapSeconds: 60 });
    expect(h.controller.getState()).toMatchObject({ paused: "interrupted" });

    await h.controller.stop();
    expect(h.last("finished")).toMatchObject({
      interruptions: 1,
      interruptedSeconds: 150,
    });
  });

  it("counts a Resume the officer followed with a Pause as having taken", async () => {
    const h = await recording();
    h.recordTo(10);
    h.phone.recorder!.isRecording = false;
    h.recordTo(10);
    h.controller.resume();
    h.controller.pause();
    expect(h.steps()).toEqual([
      "interrupted",
      "resumed",
      "recording_again",
      "paused",
    ]);
    for (let i = 0; i < 20; i += 1) h.recordTo(10);
    await h.controller.stop();
    expect(h.last("finished")).toMatchObject({
      interruptions: 1,
      interruptedSeconds: 0,
      pausedSeconds: 20,
    });
  });

  it("tells a Pause or a Resume the phone refused, and nothing changes", async () => {
    const h = await recording();
    h.recordTo(10);
    h.device.pause = () => {
      throw new Error("not now");
    };
    h.controller.pause();
    expect(h.told).toHaveBeenLastCalledWith({ step: "paused", ok: false });
    expect(h.controller.getState()).toMatchObject({ paused: null });

    takeMicrophone(h);
    h.recordTo(10);
    h.device.resume = () => {
      throw new Error("still on the call");
    };
    h.controller.resume();
    expect(h.told).toHaveBeenLastCalledWith({ step: "resumed", ok: false });
    expect(h.controller.getState()).toMatchObject({ paused: "interrupted" });
  });

  it("tells how the recording ended against how long it ran", async () => {
    const h = await recording();
    h.recordTo(10);
    h.controller.pause();
    for (let i = 0; i < 30; i += 1) h.recordTo(10);
    h.controller.resume();
    h.recordTo(20);
    takeMicrophone(h);
    for (let i = 0; i < 45; i += 1) h.recordTo(20);
    h.phone.recorder!.isRecording = true;
    h.recordTo(21);
    await h.controller.stop();
    expect(h.last("finished")).toEqual({
      step: "finished",
      end: "stopped",
      seconds: 21,
      wallSeconds: 78,
      interruptedSeconds: 45,
      pausedSeconds: 30,
      interruptions: 1,
    });
    expect(h.steps().filter((step) => step === "finished")).toHaveLength(1);
  });

  it("counts an interruption still going when the recording is stopped", async () => {
    const h = await recording();
    h.recordTo(98);
    takeMicrophone(h);
    // The meeting of 2026-12-15: 1:38 recorded, then the microphone gone.
    for (let i = 0; i < 16 * 60; i += 1) h.recordTo(98);
    await h.controller.stop();
    expect(h.last("finished")).toMatchObject({
      end: "stopped",
      seconds: 98,
      wallSeconds: 961,
      interruptedSeconds: 959,
      interruptions: 1,
    });
    // Never found again, so never told as found.
    expect(h.steps()).not.toContain("recording_again");
  });

  it("tells a recording too short to keep, and one whose file is gone", async () => {
    const short = await recording();
    short.recordTo(3);
    await short.controller.stop();
    expect(short.last("finished")).toMatchObject({
      end: "too_short",
      seconds: 3,
    });

    const gone = await recording();
    gone.recordTo(60);
    gone.files.delete(URI);
    await gone.controller.stop();
    expect(gone.last("finished")).toMatchObject({ end: "lost", seconds: 60 });
  });

  it("tells a start that ended as it opened by itself, not by the recording before (#8045 review)", async () => {
    const h = await recording();
    h.recordTo(60);
    takeMicrophone(h);
    for (let i = 0; i < 40; i += 1) h.recordTo(60);
    // Stopped with the microphone still taken, and sent.
    await h.controller.stop();
    expect(h.controller.getState()).toMatchObject({ phase: "idle" });
    h.told.mockClear();

    // The next one: the member signs out as the microphone opens.
    const begin = held();
    h.phone.hangBegin = begin.promise;
    const starting = h.controller.start(subject, true);
    await flush();
    h.time.now += 5 * 60_000;
    h.controller.dispose();
    begin.release();
    await starting;
    expect(h.last("finished")).toMatchObject({
      interruptions: 0,
      interruptedSeconds: 0,
      pausedSeconds: 0,
    });
  });

  it("tells an end nobody here asked for", async () => {
    const h = await recording();
    h.recordTo(60);
    h.phone.ended!();
    await flush();
    expect(h.last("finished")).toMatchObject({ end: "outside", seconds: 60 });
  });

  it("tells a clock that stopped while the recorder says it is recording, once", async () => {
    const h = await recording();
    h.recordTo(5);
    for (let i = 0; i < 9; i += 1) h.recordTo(5);
    expect(h.told).not.toHaveBeenCalled();
    h.recordTo(5);
    expect(h.told).toHaveBeenCalledWith({ step: "clock_stuck", seconds: 5 });
    for (let i = 0; i < 30; i += 1) h.recordTo(5);
    expect(h.told).toHaveBeenCalledTimes(1);

    // It moves, then stops again: a second one, told again.
    h.recordTo(6);
    for (let i = 0; i < 10; i += 1) h.recordTo(6);
    expect(h.steps()).toEqual(["clock_stuck", "clock_stuck"]);
  });

  it("never calls a pause, a call or a healthy recording a stuck clock", async () => {
    const h = await recording();
    for (let i = 1; i <= 30; i += 1) h.recordTo(i);
    h.controller.pause();
    for (let i = 0; i < 30; i += 1) h.recordTo(30);
    h.controller.resume();
    h.recordTo(31);
    takeMicrophone(h);
    for (let i = 0; i < 30; i += 1) h.recordTo(31);
    expect(h.steps()).not.toContain("clock_stuck");
  });
});

describe("End meeting and its Undo (#8045)", () => {
  it("pauses at once, and stops and sends once the Undo lapses", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(900);
    await h.controller.end();
    expect(h.controller.getState()).toMatchObject({
      phase: "recording",
      paused: "ending",
    });
    expect(h.phone.recorder!.isRecording).toBe(false);
    expect(h.disk.value).toMatchObject({
      endingUntil: h.time.now + END_UNDO_MS,
    });
    expect(h.api.start).not.toHaveBeenCalled();
    // A tick meanwhile changes nothing: it is not read as a call.
    h.recordTo(900);
    expect(h.controller.getState()).toMatchObject({ paused: "ending" });

    h.time.now += END_UNDO_MS;
    h.time.ending?.();
    await flush();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
    expect(h.disk.value).toBeNull();
  });

  it("Undo carries on the same recording, the same file and clock", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(900);
    await h.controller.end();
    await h.controller.undoEnd();
    expect(h.controller.getState()).toMatchObject({
      phase: "recording",
      paused: null,
    });
    expect(h.phone.recorder!.isRecording).toBe(true);
    expect(h.time.ending).toBeNull();
    expect(h.disk.value).toMatchObject({ uri: URI, stage: "recording" });
    expect(h.disk.value?.endingUntil).toBeUndefined();
    h.recordTo(901);
    expect(h.controller.getState()).toMatchObject({ seconds: 901 });
    expect(h.api.start).not.toHaveBeenCalled();
  });

  it("Undo after a pause goes back to paused, never to recording", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(300);
    h.controller.pause();
    await h.controller.end();
    await h.controller.undoEnd();
    expect(h.controller.getState()).toMatchObject({ paused: "user" });
    expect(h.phone.recorder!.isRecording).toBe(false);
  });

  it("keeps the officer's End when iOS restarts the recorder meanwhile", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(300);
    await h.controller.end();
    h.phone.recorder!.isRecording = true;
    h.recordTo(300);
    expect(h.phone.recorder!.isRecording).toBe(false);
    expect(h.controller.getState()).toMatchObject({ paused: "ending" });
  });

  it("Resume and a second End do nothing while ending", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(300);
    await h.controller.end();
    h.controller.resume();
    await h.controller.end();
    expect(h.controller.getState()).toMatchObject({ paused: "ending" });
  });

  it("a relaunch that finds an ended recording sends it as stopped", async () => {
    const h = harness({
      v: 1,
      userId: "user-1",
      chapterId: "chapter-1",
      subject,
      uri: URI,
      startedAt: 1_000_000 - 60_000,
      seconds: 900,
      stage: "recording",
      reason: "stopped",
      endingUntil: 1_000_000 + 2_000,
    });
    h.files.set(URI, meetingRecorderBytes(900));
    await h.controller.restore();
    expect(h.api.confirm).toHaveBeenCalledWith("meeting-1", "upload-1");
    expect(h.controller.getState()).toEqual({ phase: "idle", refusal: null });
  });

  it("tells End and its Undo, with numbers", async () => {
    const h = harness();
    const told = vi.fn();
    h.controller.setReporter(told);
    await h.controller.start(subject, true);
    h.recordTo(120);
    await h.controller.end();
    await h.controller.undoEnd();
    expect(told).toHaveBeenCalledWith({
      step: "ended",
      from: "recording",
      seconds: 120,
    });
    expect(told).toHaveBeenCalledWith({ step: "end_undone", seconds: 120 });
  });

  it("a sign-out while ending sends it as stopped, not left waiting", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(300);
    await h.controller.end();
    h.controller.dispose();
    await flush();
    expect(h.disk.value).toMatchObject({ stage: "kept", reason: "stopped" });
  });
});

describe("telling a lost microphone and its gap (#8045)", () => {
  const listen = (controller: MeetingRecorderController) => {
    const signals: RecorderSignal[] = [];
    controller.onSignal((signal) => signals.push(signal));
    return signals;
  };

  it("tells the microphone lost, then a gap with its times and recording again", async () => {
    const h = harness();
    const signals = listen(h.controller);
    await h.controller.start(subject, true);
    h.recordTo(600);
    h.phone.recorder!.isRecording = false;
    h.recordTo(600);
    const lostAt = h.time.now;
    expect(signals).toEqual([{ kind: "lost", subject }]);
    h.time.now += 120_000;
    h.phone.recorder!.isRecording = true;
    h.recordTo(601);
    expect(signals.slice(1)).toEqual([
      { kind: "gap", subject, from: lostAt, to: h.time.now },
      { kind: "again", subject },
    ]);
  });

  it("writes no gap for the moment iOS takes to hand the microphone back", async () => {
    const h = harness();
    const signals = listen(h.controller);
    await h.controller.start(subject, true);
    h.recordTo(600);
    h.phone.recorder!.isRecording = false;
    h.recordTo(600);
    h.phone.recorder!.isRecording = true;
    h.recordTo(601);
    expect(signals.map((signal) => signal.kind)).toEqual(["lost", "again"]);
  });

  it("closes a gap still open when the recording stops, at the stop", async () => {
    const h = harness();
    const signals = listen(h.controller);
    await h.controller.start(subject, true);
    h.recordTo(600);
    h.phone.recorder!.isRecording = false;
    h.recordTo(600);
    const lostAt = h.time.now;
    h.time.now += 30_000;
    await h.controller.end();
    h.time.now += END_UNDO_MS;
    h.time.ending?.();
    await flush();
    expect(signals).toContainEqual({
      kind: "gap",
      subject,
      from: lostAt,
      to: lostAt + 30_000 + END_UNDO_MS,
    });
    expect(signals.map((signal) => signal.kind)).not.toContain("again");
  });

  it("a listener that throws never stops the recording", async () => {
    const h = harness();
    h.controller.onSignal(() => {
      throw new Error("listener broke");
    });
    await h.controller.start(subject, true);
    h.recordTo(600);
    h.phone.recorder!.isRecording = false;
    h.recordTo(600);
    expect(h.controller.getState()).toMatchObject({ paused: "interrupted" });
  });
});

describe("more of End meeting and the stuck clock (#8045 review)", () => {
  it("waits as long as it is asked, for an Undo that stays longer", async () => {
    const h = harness();
    await h.controller.start(subject, true);
    h.recordTo(300);
    await h.controller.end(60_000);
    expect(h.disk.value).toMatchObject({ endingUntil: h.time.now + 60_000 });
  });

  it("a sign-out while ending keeps a recording made for the phone as on_phone", async () => {
    const h = harness();
    await h.controller.start({ ...subject, keepOnPhone: true }, true);
    h.recordTo(300);
    await h.controller.end();
    h.controller.dispose();
    await flush();
    expect(h.disk.value).toMatchObject({ stage: "kept", reason: "on_phone" });
  });

  it("tells a stuck clock as lost, and as recording again once it moves", async () => {
    const h = harness();
    const signals: RecorderSignal[] = [];
    h.controller.onSignal((signal) => signals.push(signal));
    await h.controller.start(subject, true);
    h.recordTo(30);
    for (let tick = 0; tick < 12; tick += 1) h.recordTo(30);
    expect(signals).toEqual([{ kind: "lost", subject }]);
    h.recordTo(31);
    expect(signals).toEqual([
      { kind: "lost", subject },
      { kind: "again", subject },
    ]);
  });
});
