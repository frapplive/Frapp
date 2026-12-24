import type { RecorderDevice } from "@repo/hooks/recorder-controller";
import { recorderLevelOf } from "@repo/hooks/recorder-row";
import {
  BROWSER_RECORDER_FORMATS,
  MEETING_RECORDER_FORMAT,
} from "@repo/validation";
import type { AudioStore } from "./audio-store";
import { browserFormat } from "./can-record";

/**
 * The browser's microphone, recorder and disk, as the shared recorder uses
 * them (`RecorderDevice`; the phone's is `lib/minutes/recorder/device.ts`).
 *
 * What this file decides, because nothing above it can:
 * - **The microphone goes through Web Audio into `MediaRecorder`**, not
 *   straight in. A `MediaRecorder` ends for good when its track does, so a
 *   headset unplugged ten minutes in would end the meeting's file; with a node
 *   between them the next microphone carries on into the same one. The level
 *   is read from the same graph.
 * - **The clock is the audio's own** (`AudioContext.currentTime` while the
 *   recorder runs), never the wall's: a laptop that sleeps through half a
 *   meeting has recorded half of it.
 * - **It is written down every second** (`AudioStore`), so nothing waits in
 *   memory for the end of the meeting.
 * - **The room is recorded as it is.** Echo cancelling would take out whoever
 *   is speaking through this computer's own speakers (a video call), and
 *   noise suppression the voice at the far end of the table.
 */
const MICROPHONE: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
};

/** How often the recorder hands over what it has. */
const PIECE_INTERVAL_MS = 1000;
/** Seconds the clock may run past the last piece before it stands still. */
const PIECE_GRACE_SECONDS = 3;
/** Wall time the audio didn't cover: longer than this, the computer slept. */
const SLEPT_SECONDS = 5;
/** A microphone allowed and then not used is let go after this. */
const UNUSED_TIMEOUT_MS = 3_000;
/** How long the recorder may take to hand over its last piece. */
const CLOSE_TIMEOUT_MS = 5_000;
/** How often the browser's free space is read while recording. */
const ROOM_RECHECK_MS = 30_000;

const letGo = (stream: MediaStream | null | undefined) => {
  for (const track of stream?.getTracks() ?? []) {
    track.onended = null;
    track.onmute = null;
    track.onunmute = null;
    track.stop();
  }
};

/** The recording under way. */
interface Live {
  uri: string;
  context: AudioContext;
  /** What the recorder records: whichever microphone feeds it. */
  into: MediaStreamAudioDestinationNode;
  analyser: AnalyserNode;
  samples: Float32Array<ArrayBuffer>;
  recorder: MediaRecorder;
  stream: MediaStream | null;
  source: MediaStreamAudioSourceNode | null;
  /** The length at the last piece handed over. */
  written: number;
  /** The length of the stretches already recorded, in seconds. */
  before: number;
  /** The audio clock when the stretch under way began; null between them. */
  from: number | null;
  /** The officer wants it recording: false while they paused it. */
  wanted: boolean;
  /** When the sound was lost, while it is. */
  lostAt: number | null;
  /** The last time it was seen recording, by both clocks. */
  seen: { wall: number; audio: number };
  /** A new microphone is being asked for. */
  asking: boolean;
  /** The browser said no to one: only the officer's own press asks again. */
  refused: boolean;
  awake: WakeLockSentinel | null;
  stopListening: () => void;
}

export function createBrowserDevice(files: AudioStore): RecorderDevice {
  let live: Live | null = null;
  /** Counts each `begin`, so one a newer `begin` replaced knows it. */
  let begun = 0;
  /** The microphone the officer allowed, until `begin` takes it. */
  let allowed: {
    stream: MediaStream;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  let room: number | null = null;
  const endedListeners = new Set<() => void>();

  const readRoom = async () => {
    try {
      const { quota, usage } = await navigator.storage.estimate();
      room = quota === undefined ? null : Math.max(0, quota - (usage ?? 0));
    } catch {
      room = null;
    }
  };

  const takeAllowed = () => {
    const stream = allowed?.stream ?? null;
    if (allowed) clearTimeout(allowed.timer);
    allowed = null;
    return stream;
  };

  const lengthOf = (now: Live) =>
    now.before + (now.from === null ? 0 : now.context.currentTime - now.from);

  /** When the sound stopped: before now if the computer slept since. */
  const stoppedAt = (now: Live) => {
    const wall = Date.now();
    const unheard =
      wall - now.seen.wall - (lengthOf(now) - now.seen.audio) * 1000;
    return unheard > SLEPT_SECONDS * 1000 ? now.seen.wall : wall;
  };

  /** Ends the stretch under way; the file stays open for the next one. */
  const hold = (now: Live) => {
    now.before = lengthOf(now);
    now.from = null;
    if (now.recorder.state !== "recording") return;
    now.recorder.pause();
    // What it holds is written down now, not when it carries on.
    now.recorder.requestData();
  };

  const lose = (now: Live) => {
    if (live !== now || !now.wanted || now.lostAt !== null) return;
    now.lostAt = stoppedAt(now);
    hold(now);
  };

  const hears = (now: Live) => {
    const track = now.stream?.getAudioTracks()[0];
    return (
      now.context.state === "running" &&
      track?.readyState === "live" &&
      !track.muted
    );
  };

  /** Carries on into the same file, if the officer wants it and it can hear. */
  const carryOn = (now: Live) => {
    if (live !== now || !now.wanted || !hears(now)) return;
    if (now.recorder.state === "paused") now.recorder.resume();
    if (now.from === null) now.from = now.context.currentTime;
    now.lostAt = null;
    now.seen = { wall: Date.now(), audio: lengthOf(now) };
  };

  const plugIn = (now: Live, stream: MediaStream) => {
    now.source?.disconnect();
    letGo(now.stream);
    now.stream = stream;
    now.source = now.context.createMediaStreamSource(stream);
    now.source.connect(now.into);
    now.source.connect(now.analyser);
    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        lose(now);
        void findAnother(now);
      };
      track.onmute = () => lose(now);
      track.onunmute = () => carryOn(now);
    }
  };

  /** Asks for a microphone in place of one that went. */
  const findAnother = async (now: Live) => {
    if (live !== now || now.asking || !now.wanted) return;
    // Asked again by itself every few seconds, a browser would put its
    // question up each time: after a No only the officer's press asks.
    if (now.refused && navigator.userActivation?.isActive === false) return;
    now.asking = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: MICROPHONE,
      });
      if (live !== now) {
        letGo(stream);
        return;
      }
      now.refused = false;
      plugIn(now, stream);
      carryOn(now);
    } catch (error) {
      now.refused = isRefusal(error);
    } finally {
      now.asking = false;
    }
  };

  /** Keeps the screen, and with it the computer, awake while it records. */
  const stayAwake = async (now: Live) => {
    if (document.visibilityState !== "visible" || now.awake) return;
    try {
      const awake = await navigator.wakeLock.request("screen");
      if (live !== now) {
        await awake.release();
        return;
      }
      now.awake = awake;
      awake.addEventListener("release", () => {
        if (now.awake === awake) now.awake = null;
      });
    } catch {
      // Not offered, or the battery is low: a sleep is told as a gap.
    }
  };

  const listen = (now: Live) => {
    const onContext = () => {
      if (now.context.state === "running") carryOn(now);
      else lose(now);
    };
    const onDevices = () => {
      if (now.lostAt !== null && !hears(now)) void findAnother(now);
    };
    const onVisible = () => void stayAwake(now);
    now.context.addEventListener("statechange", onContext);
    navigator.mediaDevices.addEventListener("devicechange", onDevices);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => void readRoom(), ROOM_RECHECK_MS);
    return () => {
      now.context.removeEventListener("statechange", onContext);
      navigator.mediaDevices.removeEventListener("devicechange", onDevices);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  };

  const close = async (now: Live) => {
    now.stopListening();
    if (live === now) live = null;
    if (now.recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, CLOSE_TIMEOUT_MS);
        now.recorder.onstop = () => {
          clearTimeout(timer);
          resolve();
        };
        now.recorder.stop();
      });
    }
    await files.settled();
    letGo(now.stream);
    void now.awake?.release().catch(() => undefined);
    await now.context.close().catch(() => undefined);
  };

  return {
    async microphone() {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: MICROPHONE,
        });
      } catch (error) {
        if (isRefusal(error)) return "denied";
        if (nameOf(error) === "NotFoundError") return "none";
        throw error;
      }
      letGo(takeAllowed());
      // Open from here, so `begin` never asks a second time. A start given up
      // on in between never calls it: the microphone doesn't stay open.
      allowed = {
        stream,
        timer: setTimeout(() => letGo(takeAllowed()), UNUSED_TIMEOUT_MS),
      };
      await readRoom();
      return "granted";
    },

    // A tab keeps recording behind another one, with nothing to allow.
    backgroundAllowed: async () => true,

    freeBytes: () => room,

    async begin(onStep) {
      const mine = ++begun;
      const stream = takeAllowed();
      const format = browserFormat();
      if (!stream || !format) {
        letGo(stream);
        throw new Error("No microphone to record.");
      }
      const context = new AudioContext();
      const giveUp = async () => {
        letGo(stream);
        await context.close().catch(() => undefined);
      };
      try {
        if (context.state !== "running") await context.resume();
        onStep?.("mode_set");
        const into = context.createMediaStreamDestination();
        into.channelCount = 1;
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        const recorder = new MediaRecorder(into.stream, {
          mimeType: format.recorderType,
          audioBitsPerSecond: MEETING_RECORDER_FORMAT.bitRate,
        });
        const uri = `recording:${crypto.randomUUID()}`;
        await files.create(uri, format.mimeType);
        onStep?.("prepared");
        if (mine !== begun) throw new Error("A newer recording has begun.");
        if (live) await close(live);

        const now: Live = {
          uri,
          context,
          into,
          analyser,
          samples: new Float32Array(analyser.fftSize),
          recorder,
          stream: null,
          source: null,
          written: 0,
          before: 0,
          from: null,
          wanted: true,
          lostAt: null,
          seen: { wall: Date.now(), audio: 0 },
          asking: false,
          refused: false,
          awake: null,
          stopListening: () => undefined,
        };
        const broke = () => {
          if (live === now) for (const told of endedListeners) told();
        };
        recorder.ondataavailable = ({ data }) => {
          if (data.size === 0) return;
          const seconds = lengthOf(now);
          now.written = seconds;
          files.append(uri, data, seconds).catch(broke);
        };
        recorder.onerror = broke;
        live = now;
        plugIn(now, stream);
        now.stopListening = listen(now);
        recorder.start(PIECE_INTERVAL_MS);
        now.from = context.currentTime;
        now.seen = { wall: Date.now(), audio: 0 };
        onStep?.("recording");
        void stayAwake(now);
        return { uri };
      } catch (error) {
        await giveUp();
        throw error;
      }
    },

    pause() {
      if (!live) return;
      live.wanted = false;
      live.lostAt = null;
      hold(live);
    },

    resume() {
      if (!live) return;
      const now = live;
      now.wanted = true;
      if (now.context.state !== "running") {
        // Its own event carries on once it runs.
        void now.context.resume().catch(() => undefined);
      }
      carryOn(now);
      if (now.from === null) {
        now.lostAt ??= Date.now();
        if (now.context.state === "running") void findAnother(now);
      }
    },

    status() {
      if (!live) return null;
      const now = live;
      const length = lengthOf(now);
      // Nothing written yet reads as zero, and nothing more written as a
      // clock that stands still: both are what the recorder watches for.
      const seconds =
        now.written === 0
          ? 0
          : Math.min(length, now.written + PIECE_GRACE_SECONDS);
      if (now.lostAt !== null) {
        return { isRecording: false, seconds, since: now.lostAt };
      }
      if (now.from === null) return { isRecording: false, seconds };
      const since = stoppedAt(now);
      const wall = Date.now();
      const slept = wall - since > 0;
      now.seen = { wall, audio: length };
      // Awake again and recording again, but not all along: said once, so the
      // gap is dated from when the computer slept.
      return slept
        ? { isRecording: false, seconds, since }
        : { isRecording: true, seconds };
    },

    level() {
      if (!live || live.from === null) return null;
      live.analyser.getFloatTimeDomainData(live.samples);
      let sum = 0;
      for (const sample of live.samples) sum += sample * sample;
      const loudness = Math.sqrt(sum / live.samples.length);
      return recorderLevelOf(20 * Math.log10(loudness));
    },

    async finish() {
      letGo(takeAllowed());
      if (live) await close(live);
    },

    onEnded(listener) {
      endedListeners.add(listener);
      return () => endedListeners.delete(listener);
    },

    locate: (uri) => (files.get(uri) ? uri : null),
    fileSize: (uri) => files.get(uri)?.bytes || null,
    fileSeconds: (uri) => {
      const file = files.get(uri);
      return file ? Math.floor(file.seconds) : null;
    },
    fileFormat: (uri) => {
      const mimeType = files.get(uri)?.mimeType;
      const format =
        BROWSER_RECORDER_FORMATS.find((one) => one.mimeType === mimeType) ??
        BROWSER_RECORDER_FORMATS[0];
      return { fileName: format.fileName, mimeType: format.mimeType };
    },
    remove: files.remove,
    purge: files.purge,
    source: (uri, size) => ({
      size,
      read: (from, to) => files.read(uri, from, to),
    }),
  };
}

const nameOf = (error: unknown) =>
  error instanceof Error || error instanceof DOMException ? error.name : "";

/** The member, their browser or its owner said no to the microphone. */
const isRefusal = (error: unknown) =>
  nameOf(error) === "NotAllowedError" || nameOf(error) === "SecurityError";
