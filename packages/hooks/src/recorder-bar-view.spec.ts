import { describe, expect, it } from "vitest";
import {
  IDLE,
  type RecorderState,
  type RecordingSubject,
} from "./recorder-machine";
import {
  recorderBarDot,
  recorderBarLive,
  recorderBarView,
} from "./recorder-bar-view";

/**
 * The recorder's bar at the foot of a meeting's page, state by state
 * (#8045). The bar is the only place the recording's controls are while it
 * records, so every state a microphone can be open in has a kind, and a
 * recording that isn't being written never reads as one that is.
 */
const subject: RecordingSubject = {
  meetingId: "meeting-1",
  eventId: "event-1",
  eventName: "Chapter meeting",
  maxSeconds: 7200,
};
const recording = (
  more: Partial<Extract<RecorderState, { phase: "recording" }>> = {},
): RecorderState => ({
  phase: "recording",
  subject,
  seconds: 252,
  paused: null,
  ...more,
});
const bar = (state: RecorderState, meetingId: string | null = "meeting-1") =>
  recorderBarView(state, meetingId);

describe("recorderBarView", () => {
  it("is there from the press: 0:00 while the microphone opens (#8045)", () => {
    expect(bar({ phase: "starting", subject })).toEqual({
      kind: "starting",
      clock: "0:00",
    });
  });

  it("shows the clock while it records", () => {
    expect(bar(recording())).toEqual({ kind: "recording", clock: "4:12" });
  });

  it("says paused for the officer's own pause", () => {
    expect(bar(recording({ paused: "user" }))).toEqual({
      kind: "paused",
      clock: "4:12",
    });
  });

  it("says the microphone was taken, never that it records", () => {
    expect(bar(recording({ paused: "interrupted" }))).toEqual({
      kind: "taken",
      clock: "4:12",
    });
  });

  it("says the microphone never started when the clock didn't move (#7990)", () => {
    expect(bar(recording({ seconds: 0, stalled: true }))).toEqual({
      kind: "stalled",
      clock: "0:00",
    });
  });

  it("keeps the officer's pause over a clock that stands still", () => {
    expect(
      bar(recording({ seconds: 0, stalled: true, paused: "user" })),
    ).toEqual({ kind: "paused", clock: "0:00" });
  });

  it("keeps a taken microphone over a clock that stands still", () => {
    expect(
      bar(recording({ seconds: 0, stalled: true, paused: "interrupted" }))
        ?.kind,
    ).toBe("taken");
  });

  it("offers Settings when the phone refused the microphone for this meeting", () => {
    expect(
      bar({
        phase: "idle",
        refusal: { kind: "microphone_denied", meetingId: "meeting-1" },
      }),
    ).toEqual({ kind: "mic_off" });
  });

  it("is not the recorder's for any other refusal: the page's line says those", () => {
    for (const kind of [
      "notifications_denied",
      "low_storage",
      "start_failed",
      "start_hung",
      "too_short",
      "lost",
    ] as const) {
      expect(
        bar({ phase: "idle", refusal: { kind, meetingId: "meeting-1" } }),
      ).toBeNull();
    }
  });

  it("is not the recorder's with nothing held", () => {
    expect(bar(IDLE)).toBeNull();
    expect(bar(recording(), null)).toBeNull();
  });

  it("is not the recorder's on another meeting's page", () => {
    expect(bar(recording(), "meeting-2")).toBeNull();
    expect(bar({ phase: "starting", subject }, "meeting-2")).toBeNull();
    expect(
      bar(
        {
          phase: "idle",
          refusal: { kind: "microphone_denied", meetingId: "meeting-1" },
        },
        "meeting-2",
      ),
    ).toBeNull();
  });

  it("leaves a stopped recording to the page's status: saving, sending, kept", () => {
    expect(bar({ phase: "saving", subject, seconds: 252 })).toBeNull();
    expect(
      bar({ phase: "uploading", subject, seconds: 252, sent: 1, total: 4 }),
    ).toBeNull();
    expect(
      bar({
        phase: "kept",
        subject,
        seconds: 252,
        bytes: 4,
        reason: "upload_failed",
        message: null,
      }),
    ).toBeNull();
  });
});

describe("recorderBarLive", () => {
  it("moves the level only while sound is being written", () => {
    expect(recorderBarLive(bar(recording()))).toBe(true);
    for (const state of [
      { phase: "starting", subject } as RecorderState,
      recording({ paused: "user" }),
      recording({ paused: "interrupted" }),
      recording({ seconds: 0, stalled: true }),
    ]) {
      expect(recorderBarLive(bar(state))).toBe(false);
    }
    expect(recorderBarLive(null)).toBe(false);
  });
});

describe("recorderBarDot", () => {
  it("says it records only while sound is being written", () => {
    const dot = (state: RecorderState) => recorderBarDot(bar(state)!);
    expect(dot(recording())).toEqual({ tone: "live", label: "Recording" });
    expect(dot({ phase: "starting", subject } as RecorderState)).toEqual({
      tone: "paused",
      label: "Getting the microphone ready",
    });
    for (const more of [
      { paused: "user" },
      { paused: "interrupted" },
      { seconds: 0, stalled: true },
    ] as const) {
      expect(dot(recording(more))).toEqual({ tone: "paused", label: "Paused" });
    }
  });
});

describe("ending (#8045)", () => {
  it("is gone while End meeting's Undo is on screen", () => {
    expect(bar(recording({ paused: "ending" }))).toBeNull();
  });
});
