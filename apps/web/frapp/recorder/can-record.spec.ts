import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({ value: null as object | null }));
vi.mock("@/lib/desktop/bridge", () => ({ desktopBridge: () => bridge.value }));

import { browserFormat, canRecordHere } from "./can-record";

/** Where Record is drawn on the web (#8011): only where it can work. */
const supports = (types: string[]) =>
  vi.stubGlobal(
    "MediaRecorder",
    Object.assign(function MediaRecorder() {}, {
      isTypeSupported: (type: string) => types.includes(type),
    }),
  );
const WEBM = "audio/webm;codecs=opus";
const MP4 = "audio/mp4";

beforeEach(() => {
  bridge.value = null;
  supports([WEBM, MP4]);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: vi.fn() },
    locks: { request: vi.fn() },
  });
  vi.stubGlobal("AudioContext", class {});
  vi.stubGlobal("BroadcastChannel", class {});
  vi.stubGlobal("indexedDB", {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("whether a meeting can be recorded in this window", () => {
  it("is so in a browser that has all of it", () => {
    expect(canRecordHere()).toBe(true);
  });

  it("isn't in the desktop app, or where any part is missing", () => {
    bridge.value = {};
    expect(canRecordHere()).toBe(false);
    bridge.value = null;
    for (const missing of [
      "MediaRecorder",
      "AudioContext",
      "BroadcastChannel",
      "indexedDB",
    ]) {
      const had = (globalThis as Record<string, unknown>)[missing];
      vi.stubGlobal(missing, undefined);
      expect(canRecordHere(), missing).toBe(false);
      vi.stubGlobal(missing, had);
    }
    // A page served without HTTPS has no microphone to ask for.
    vi.stubGlobal("navigator", { locks: { request: vi.fn() } });
    expect(canRecordHere()).toBe(false);
  });

  it("records what the browser makes: WebM first, MP4 on Safari, neither elsewhere", () => {
    expect(browserFormat()?.mimeType).toBe("audio/webm");
    supports([MP4]);
    expect(browserFormat()?.mimeType).toBe("audio/mp4");
    supports([]);
    expect(browserFormat()).toBeNull();
    expect(canRecordHere()).toBe(false);
  });
});
