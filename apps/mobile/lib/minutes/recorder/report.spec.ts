import { beforeEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock("@sentry/react-native", () => sentry);

import { assertContentFreeProperties } from "@repo/validation";
import type { RecorderReport } from "./controller";
import { RECORDER_EVENTS, recorderEvent, reportRecorder } from "./report";

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * What reaches Sentry from a start (#7947, #7990): each step a breadcrumb,
 * and only a start that went wrong an event of its own.
 */
describe("reportRecorder", () => {
  it("leaves a healthy start's steps as breadcrumbs only", () => {
    reportRecorder({ step: "start_requested" });
    reportRecorder({ step: "mic_asked" });
    reportRecorder({ step: "mic_answered", granted: true });
    reportRecorder({ step: "background_answered", allowed: true });
    reportRecorder({ step: "mode_set" });
    reportRecorder({ step: "prepared" });
    reportRecorder({ step: "recording" });
    reportRecorder({ step: "saved" });
    reportRecorder({
      step: "started",
      ms: 640,
      marks: { mic_answered: 20, prepared: 600 },
    });
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(9);
    // How long the start took, and where the time went.
    expect(sentry.addBreadcrumb).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: "started",
        data: { ms: 640, mic_answered: 20, prepared: 600 },
      }),
    );
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ message: "mic_answered", data: { granted: true } }),
    );
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("sends a hung start with the step it stopped at", () => {
    reportRecorder({ step: "start_hung", lastStep: "mode_set" });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: the start never finished",
      {
        level: "error",
        tags: {
          area: "recorder",
          recorder_step: "start_hung",
          recorder_last_step: "mode_set",
        },
        fingerprint: ["recorder", "start_hung", "mode_set"],
      },
    );
  });

  it("sends a start still on the microphone question as a warning", () => {
    reportRecorder({ step: "start_hung", lastStep: "mic_asked" });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: the start never finished",
      expect.objectContaining({ level: "warning" }),
    );
  });

  it("sends the hung start once, not again as its refusal", () => {
    reportRecorder({
      step: "start_refused",
      kind: "start_hung",
      lastStep: "mode_set",
      ms: 8000,
    });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    reportRecorder({
      step: "start_refused",
      kind: "microphone_denied",
      lastStep: "mic_answered",
      ms: 900,
    });
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
  });
});

/** A whole recording's reports, as a call in the middle of a meeting makes them. */
const MEETING: RecorderReport[] = [
  { step: "started", ms: 640, marks: { mic_answered: 20, saved: 630 } },
  { step: "paused", ok: true },
  { step: "resumed", ok: true },
  { step: "interrupted", seconds: 98, wallSeconds: 100 },
  { step: "interruption_long", gapSeconds: 60, tries: 12 },
  { step: "recording_again", by: "itself", gapSeconds: 300, tries: 60 },
  { step: "clock_stuck", seconds: 120 },
  {
    step: "finished",
    end: "stopped",
    seconds: 780,
    wallSeconds: 1080,
    interruptedSeconds: 300,
    pausedSeconds: 0,
    interruptions: 1,
  },
];

/**
 * A recording under way (#8045): on 2026-12-15 a meeting recorded 1:38 of
 * its 18 minutes and neither Sentry nor PostHog held a thing about it.
 */
describe("a recording under way, told to Sentry", () => {
  it("leaves the microphone lost and found, and the end, as breadcrumbs", () => {
    for (const report of MEETING) reportRecorder(report);
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(MEETING.length);
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: "recorder",
      level: "warning",
      message: "interrupted",
      data: { seconds: 98, wallSeconds: 100 },
    });
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "finished",
        data: {
          end: "stopped",
          seconds: 780,
          wallSeconds: 1080,
          interruptedSeconds: 300,
          pausedSeconds: 0,
          interruptions: 1,
        },
      }),
    );
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("sends a microphone that stayed taken as its own event", () => {
    reportRecorder({ step: "interrupted", seconds: 98, wallSeconds: 100 });
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    reportRecorder({ step: "interruption_long", gapSeconds: 60, tries: 12 });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: the microphone was taken and hasn't come back",
      {
        level: "warning",
        tags: { area: "recorder", recorder_step: "interruption_long" },
        extra: { gapSeconds: 60, tries: 12 },
        fingerprint: ["recorder", "interruption_long"],
      },
    );
  });

  it("sends a clock that stopped while recording as an error", () => {
    reportRecorder({ step: "clock_stuck", seconds: 120 });
    expect(sentry.captureMessage).toHaveBeenCalledWith(
      "Recorder: recording, and the clock stopped moving",
      expect.objectContaining({
        level: "error",
        fingerprint: ["recorder", "clock_stuck"],
      }),
    );
  });

  it("marks a Pause or Resume the phone refused", () => {
    reportRecorder({ step: "resumed", ok: false });
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ level: "warning", data: { ok: false } }),
    );
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe("recorderEvent", () => {
  it("sends how long a start took and when each step answered", () => {
    expect(
      recorderEvent({
        step: "started",
        ms: 640,
        marks: { mic_answered: 20, saved: 630 },
      }),
    ).toEqual({
      name: RECORDER_EVENTS.started,
      properties: { total_ms: 640, mic_answered_ms: 20, saved_ms: 630 },
    });
  });

  it("sends a start that was refused with how far it got", () => {
    expect(
      recorderEvent({
        step: "start_refused",
        kind: "start_hung",
        lastStep: "mode_set",
        ms: 8000,
      }),
    ).toEqual({
      name: "recorder-start-refused",
      properties: { kind: "start_hung", last_step: "mode_set", ms: 8000 },
    });
  });

  it("sends how a recording ended against how long it ran", () => {
    expect(recorderEvent(MEETING.at(-1)!)).toEqual({
      name: "recorder-finished",
      properties: {
        end: "stopped",
        recorded_seconds: 780,
        wall_seconds: 1080,
        interrupted_seconds: 300,
        paused_seconds: 0,
        interruptions: 1,
      },
    });
  });

  it("keeps the start's own steps, and each Pause, to Sentry's breadcrumbs", () => {
    const quiet: RecorderReport[] = [
      { step: "start_requested" },
      { step: "mic_asked" },
      { step: "mic_answered", granted: true },
      { step: "saved" },
      { step: "paused", ok: true },
      { step: "resumed", ok: true },
      { step: "interruption_long", gapSeconds: 60, tries: 12 },
      { step: "stalled", isRecording: true, seconds: 0 },
      { step: "start_failed", error: new Error("no microphone") },
    ];
    for (const report of quiet) expect(recorderEvent(report)).toBeNull();
  });

  it("carries lengths and counts only, as the API's own gate reads them", () => {
    const sent = MEETING.map(recorderEvent).filter((event) => event !== null);
    expect(sent.map((event) => event.name)).toEqual([
      "recorder-started",
      "recorder-interrupted",
      "recorder-recording-again",
      "recorder-clock-stuck",
      "recorder-finished",
    ]);
    for (const event of sent) {
      expect(() => assertContentFreeProperties(event)).not.toThrow();
    }
  });
});
