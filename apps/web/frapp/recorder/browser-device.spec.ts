import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecorderDevice } from "@repo/hooks/recorder-controller";
import type { AudioFile, AudioStore } from "./audio-store";
import { createBrowserDevice } from "./browser-device";

/**
 * A browser's microphone as the shared recorder uses it (#8011). The browser
 * is stood in for here (that a real one's recorder makes audio the server
 * takes was proven apart, in Chrome); what these hold is what the device
 * decides: one file across microphones and pauses, a clock that is the
 * audio's own, and a microphone never left open.
 */
class Track extends EventTarget {
  readyState = "live";
  muted = false;
  onended: (() => void) | null = null;
  onmute: (() => void) | null = null;
  onunmute: (() => void) | null = null;
  stop = vi.fn(() => {
    this.readyState = "ended";
  });
  /** Unplugged: the browser ends it. */
  unplug() {
    this.readyState = "ended";
    this.onended?.();
  }
}
class Stream {
  track = new Track();
  getTracks = () => [this.track];
  getAudioTracks = () => [this.track];
}
/** The audio's clock, which runs only while the test says so. */
const audio = { time: 0 };
class Context extends EventTarget {
  static last: Context;
  state = "running";
  sources = 0;
  constructor() {
    super();
    Context.last = this;
  }
  get currentTime() {
    return audio.time;
  }
  createMediaStreamDestination = () => ({ stream: {}, channelCount: 2 });
  createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: vi.fn() });
  createMediaStreamSource = () => {
    this.sources += 1;
    return { connect: vi.fn(), disconnect: vi.fn() };
  };
  resume = vi.fn(async () => {
    this.state = "running";
    this.dispatchEvent(new Event("statechange"));
  });
  close = vi.fn(async () => undefined);
}
class Recorder {
  static last: Recorder;
  static made = 0;
  static isTypeSupported = (type: string) => type.startsWith("audio/webm");
  state = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    Recorder.last = this;
    Recorder.made += 1;
  }
  start = () => (this.state = "recording");
  pause = () => (this.state = "paused");
  resume = () => (this.state = "recording");
  requestData = () => this.hand();
  stop = () => {
    this.state = "inactive";
    this.hand();
    queueMicrotask(() => this.onstop?.());
  };
  /** Hands over a piece, as the browser does every second. */
  hand = () => this.ondataavailable?.({ data: new Blob(["x"]) });
}

const mic = vi.hoisted(() => ({ ask: vi.fn(), active: true }));
let files: Map<string, AudioFile>;
let failWrites: boolean;
let device: RecorderDevice;
let devices: EventTarget & { getUserMedia: typeof mic.ask };

const refusal = (name: string) => new DOMException("No", name);
/** A second of meeting: both clocks move, and a piece is handed over. */
const second = async (count = 1) => {
  for (let i = 0; i < count; i += 1) {
    audio.time += 1;
    await vi.advanceTimersByTimeAsync(1000);
    if (Recorder.last.state === "recording") Recorder.last.hand();
  }
};
const settled = () => vi.advanceTimersByTimeAsync(0);
const begin = async () => {
  await device.microphone();
  return device.begin();
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  audio.time = 0;
  Recorder.made = 0;
  mic.active = true;
  mic.ask.mockReset().mockImplementation(async () => new Stream());
  devices = Object.assign(new EventTarget(), { getUserMedia: mic.ask });
  vi.stubGlobal("navigator", {
    mediaDevices: devices,
    storage: { estimate: async () => ({ quota: 1000, usage: 400 }) },
    wakeLock: { request: async () => Promise.reject(refusal("NotAllowed")) },
    userActivation: {
      get isActive() {
        return mic.active;
      },
    },
  });
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("MediaRecorder", Recorder);
  files = new Map();
  failWrites = false;
  const store: AudioStore = {
    get: (uri) => files.get(uri) ?? null,
    create: async (uri, mimeType) => {
      files.set(uri, { uri, mimeType, bytes: 0, seconds: 0 });
    },
    append: async (uri, data, seconds) => {
      if (failWrites) throw new Error("The disk is full.");
      const file = files.get(uri)!;
      files.set(uri, { ...file, bytes: file.bytes + data.size, seconds });
    },
    settled: async () => undefined,
    read: async () => new Blob(),
    remove: (uri) => files.delete(uri),
    purge: vi.fn(),
  };
  device = createBrowserDevice(store);
});
afterEach(async () => {
  await device.finish();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the microphone", () => {
  it("says no, none or yes as the browser answers", async () => {
    mic.ask.mockRejectedValueOnce(refusal("NotAllowedError"));
    expect(await device.microphone()).toBe("denied");
    mic.ask.mockRejectedValueOnce(refusal("NotFoundError"));
    expect(await device.microphone()).toBe("none");
    mic.ask.mockRejectedValueOnce(refusal("NotReadableError"));
    await expect(device.microphone()).rejects.toThrow();
    expect(await device.microphone()).toBe("granted");
    expect(device.freeBytes()).toBe(600);
  });

  it("is asked for once, and let go when no recording takes it", async () => {
    const unused = new Stream();
    mic.ask.mockResolvedValueOnce(unused);
    await device.microphone();
    await vi.advanceTimersByTimeAsync(3000);
    expect(unused.track.stop).toHaveBeenCalled();

    const used = new Stream();
    mic.ask.mockResolvedValueOnce(used);
    await begin();
    await second(4);
    expect(mic.ask).toHaveBeenCalledTimes(2);
    expect(used.track.stop).not.toHaveBeenCalled();
  });
});

describe("a recording", () => {
  it("counts the audio, from its first piece, and stands still while paused", async () => {
    const { uri } = await begin();
    audio.time = 0.5;
    // Nothing written down yet: not a second of it is safe to count.
    expect(device.status()).toEqual({ isRecording: true, seconds: 0 });
    await second(10);
    expect(device.status()).toEqual({ isRecording: true, seconds: 10.5 });
    device.pause();
    await second(60);
    expect(device.status()).toEqual({ isRecording: false, seconds: 10.5 });
    device.resume();
    await second(2);
    expect(device.status()).toEqual({ isRecording: true, seconds: 12.5 });
    expect(files.get(uri)?.seconds).toBe(12.5);
    expect(Recorder.made).toBe(1);
  });

  it("stands still when nothing more is written, so a stall is seen", async () => {
    await begin();
    await second(5);
    audio.time += 40;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(device.status()?.seconds).toBe(8);
  });

  it("carries on into the same file with the next microphone when one is unplugged", async () => {
    const first = new Stream();
    mic.ask.mockResolvedValueOnce(first);
    const { uri } = await begin();
    await second(3);
    mic.ask.mockRejectedValueOnce(refusal("NotFoundError"));
    first.track.unplug();
    const lostAt = Date.now();
    await settled();
    await second(5);
    expect(device.status()).toEqual({
      isRecording: false,
      seconds: 3,
      since: lostAt,
    });
    // Another one is plugged in.
    devices.dispatchEvent(new Event("devicechange"));
    await settled();
    await second(2);
    expect(device.status()).toEqual({ isRecording: true, seconds: 5 });
    expect(files.size).toBe(1);
    expect(files.get(uri)?.seconds).toBe(5);
  });

  it("asks a browser that said no again only on the officer's own press", async () => {
    const first = new Stream();
    mic.ask.mockResolvedValueOnce(first);
    await begin();
    await second(3);
    mic.ask.mockRejectedValueOnce(refusal("NotAllowedError"));
    first.track.unplug();
    await settled();
    expect(mic.ask).toHaveBeenCalledTimes(2);
    mic.active = false;
    device.resume();
    await settled();
    expect(mic.ask).toHaveBeenCalledTimes(2);
    mic.active = true;
    device.resume();
    await settled();
    expect(mic.ask).toHaveBeenCalledTimes(3);
    expect(device.status()?.isRecording).toBe(true);
  });

  it("dates the gap from when the computer slept, once", async () => {
    await begin();
    await second(3);
    device.status();
    const asleepAt = Date.now();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(device.status()).toEqual({
      isRecording: false,
      seconds: 3,
      since: asleepAt,
    });
    await second(1);
    expect(device.status()).toEqual({ isRecording: true, seconds: 4 });
  });

  it("says so when what it hears can no longer be written down", async () => {
    const told = vi.fn();
    device.onEnded?.(told);
    await begin();
    await second(2);
    expect(told).not.toHaveBeenCalled();
    failWrites = true;
    await second(1);
    expect(told).toHaveBeenCalled();
  });

  it("writes its last piece and closes the microphone when it finishes", async () => {
    const stream = new Stream();
    mic.ask.mockResolvedValueOnce(stream);
    const { uri } = await begin();
    await second(3);
    audio.time += 0.7;
    await device.finish();
    expect(device.fileSeconds?.(uri)).toBe(3);
    expect(device.fileSize(uri)).toBe(4);
    expect(device.fileFormat?.(uri)).toEqual({
      fileName: "Recorded in Frapp.webm",
      mimeType: "audio/webm",
    });
    expect(stream.track.stop).toHaveBeenCalled();
    expect(Context.last.close).toHaveBeenCalled();
    expect(device.status()).toBeNull();
  });
});
