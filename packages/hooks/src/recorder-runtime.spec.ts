/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MEETING_RECORDING_FAILURE_COPY,
  MEETING_RECORDING_REFUSAL_COPY,
  STANDARDS_MEETING_NOTE,
} from "@repo/validation";

const auth = {
  userId: "user-1" as string | null,
  chapterId: "chapter-1" as string | null,
  offline: false,
};
const calls = vi.hoisted(() => ({
  start: vi.fn(),
  confirm: vi.fn(),
  remove: vi.fn(),
}));
const chapter = vi.hoisted(() => ({
  data: { id: "chapter-1" } as { id: string } | undefined,
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: chapter.data }),
}));
vi.mock("./use-meetings", () => ({
  useStartMeetingRecording: () => ({ mutateAsync: calls.start }),
  useConfirmMeetingRecording: () => ({ mutateAsync: calls.confirm }),
  useRemoveMeetingRecording: () => ({ mutateAsync: calls.remove }),
}));
// `users.id`, another id than the sign-in's auth uid ("user-1").
const viewer = vi.hoisted(() => ({ asked: false }));
vi.mock("./use-user", () => ({
  useViewerUserId: (options?: { enabled?: boolean }) => {
    viewer.asked = options?.enabled ?? true;
    return "users-row-1";
  },
}));
const session = vi.hoisted(() => ({
  bind: vi.fn(),
  recorder: {
    setApi: vi.fn(),
    setReporter: vi.fn(),
    tick: vi.fn(),
    onSignal: vi.fn(() => () => undefined),
    subscribe: vi.fn(() => () => undefined),
    getState: vi.fn(() => ({ phase: "recording" }) as Record<string, unknown>),
    stop: vi.fn(),
    sendPending: vi.fn(),
    expire: vi.fn(async () => false),
  },
}));
vi.mock("./recorder-session", () => ({ bindMeetingRecorder: session.bind }));
const notes = vi.hoisted(() => ({ queue: vi.fn(), keep: vi.fn() }));
vi.mock("./meeting-capture", () => ({
  gapNoteLine: () => "Not recorded 4:14 to 4:16 PM",
  queueMeetingNote: notes.queue,
  keepNoteDesksIn: notes.keep,
}));
// The beat has its own spec (`recorder-live-beat.spec.ts`).
const beat = vi.hoisted(() => vi.fn());
vi.mock("./recorder-live-beat", () => ({ useLiveRecordingBeat: beat }));
const betaOff = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import type {
  RecorderApi,
  RecorderDevice,
  RecorderReporter,
  RecorderSignal,
} from "./recorder-controller";
import {
  describeRecordingRefusal,
  useRecorderRuntime,
  type RecorderHost,
} from "./recorder-runtime";

/** The app around the recorder, as the phone and the web each hand one in. */
const screen: { tell: (way: "away" | "back") => void } = {
  tell: () => undefined,
};
const host = {
  platform: "web",
  supabaseUrl: "https://example.supabase.co",
  store: { all: vi.fn(), save: vi.fn(), clear: vi.fn() },
  notes: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
  report: vi.fn(),
  onLost: vi.fn(),
  onSettled: vi.fn(),
  watchScreen: (listener) => {
    screen.tell = listener;
    return () => undefined;
  },
} satisfies RecorderHost;
const device = vi.fn(() => ({ fake: "device" }) as unknown as RecorderDevice);
const track = vi.fn();
const useRuntime = () =>
  useRecorderRuntime({
    host,
    device,
    userId: auth.userId,
    chapterId: auth.chapterId,
    isOffline: auth.offline,
    track,
  });

beforeEach(() => {
  vi.clearAllMocks();
  auth.userId = "user-1";
  auth.chapterId = "chapter-1";
  chapter.data = { id: "chapter-1" };
  betaOff.keys = [];
  session.bind.mockReturnValue(session.recorder);
  auth.offline = false;
  session.recorder.getState.mockImplementation(() => ({ phase: "recording" }));
});

describe("what a recording tells beyond its state (#8045)", () => {
  const signal = (value: RecorderSignal) =>
    (
      session.recorder.onSignal.mock.calls.at(-1) as unknown as [
        (signal: RecorderSignal) => void,
      ]
    )[0](value);
  const subject = {
    meetingId: "meeting-1",
    eventId: "event-1",
    eventName: "Chapter meeting",
    maxSeconds: 7200,
  };

  it("asks who this is only with someone signed in", () => {
    renderHook(() => useRuntime());
    expect(viewer.asked).toBe(true);
    auth.userId = null;
    auth.chapterId = null;
    renderHook(() => useRuntime());
    expect(viewer.asked).toBe(false);
  });

  it("keeps unsent notes on the device", () => {
    renderHook(() => useRuntime());
    expect(notes.keep).toHaveBeenCalledExactlyOnceWith(host.notes);
  });

  it("hands the app a lost microphone, and its coming back", () => {
    renderHook(() => useRuntime());
    signal({ kind: "lost", subject });
    expect(host.onLost).toHaveBeenCalledWith(subject);
    expect(host.onSettled).not.toHaveBeenCalled();
    signal({ kind: "again", subject });
    expect(host.onSettled).toHaveBeenCalledTimes(1);
  });

  it("settles it on coming back to Frapp, and when the recording stops", () => {
    renderHook(() => useRuntime());
    screen.tell("back");
    expect(host.onSettled).toHaveBeenCalledTimes(1);
    const listener = (
      session.recorder.subscribe.mock.calls.at(-1) as unknown as [() => void]
    )[0];
    listener();
    expect(host.onSettled).toHaveBeenCalledTimes(1);
    session.recorder.getState.mockImplementation(() => ({ phase: "saving" }));
    listener();
    expect(host.onSettled).toHaveBeenCalledTimes(2);
  });

  it("stops an ended recording at once when Frapp leaves before its Undo runs out", () => {
    renderHook(() => useRuntime());
    screen.tell("away");
    expect(session.recorder.stop).not.toHaveBeenCalled();
    session.recorder.getState.mockImplementation(() => ({
      phase: "recording",
      paused: "ending",
    }));
    screen.tell("away");
    expect(session.recorder.stop).toHaveBeenCalledTimes(1);
  });

  it("sends a waiting recording as soon as the connection is back", () => {
    auth.offline = true;
    const { rerender } = renderHook(() => useRuntime());
    session.recorder.sendPending.mockClear();
    auth.offline = false;
    rerender();
    expect(session.recorder.sendPending).toHaveBeenCalled();
  });

  it("writes a gap into the member's notes on the meeting", () => {
    renderHook(() => useRuntime());
    const from = new Date(2026, 11, 15, 16, 14).getTime();
    const to = new Date(2026, 11, 15, 16, 16).getTime();
    signal({ kind: "gap", subject, from, to });
    // Under `users.id`, where the meeting's page reads the notes.
    expect(notes.queue).toHaveBeenCalledWith(
      "users-row-1",
      "meeting-1",
      "Not recorded 4:14 to 4:16 PM",
    );
  });
});

const api = () => session.recorder.setApi.mock.calls.at(-1)?.[0] as RecorderApi;

describe("useRecorderRuntime", () => {
  it("binds the recorder to the signed-in member's chapter and hands it the server calls", () => {
    renderHook(() => useRuntime());
    expect(session.bind).toHaveBeenCalledWith(
      { userId: "user-1", chapterId: "chapter-1" },
      { fake: "device" },
      host.store,
    );
    expect(session.recorder.setApi).toHaveBeenCalledTimes(1);
    // Each step of a start reaches Sentry (#7947).
    expect(session.recorder.setReporter).toHaveBeenCalledTimes(1);
  });

  it("tells a recording's reports to Sentry, and the ones that count as product events", () => {
    renderHook(() => useRuntime());
    const report = session.recorder.setReporter.mock.calls.at(
      -1,
    )?.[0] as RecorderReporter;
    report({ step: "mic_asked" });
    expect(host.report).toHaveBeenCalledTimes(1);
    // A start's own steps are breadcrumbs only.
    expect(track).not.toHaveBeenCalled();

    report({ step: "interrupted", seconds: 98, wallSeconds: 100 });
    expect(host.report).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledWith("recorder-interrupted", {
      recorded_seconds: 98,
      wall_seconds: 100,
      platform: "web",
    });
  });

  it("keeps recording when a report can't be sent", () => {
    renderHook(() => useRuntime());
    const report = session.recorder.setReporter.mock.calls.at(
      -1,
    )?.[0] as RecorderReporter;
    track.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    expect(() => report({ step: "clock_stuck", seconds: 120 })).not.toThrow();
  });

  it("sends nothing under another chapter once the member has switched (#8045 review)", () => {
    const { rerender } = renderHook(() => useRuntime());
    const report = session.recorder.setReporter.mock
      .calls[0]?.[0] as RecorderReporter;
    // The switch ends chapter-1's recording, and its last report arrives
    // after the other chapter is the active one.
    auth.chapterId = "chapter-2";
    chapter.data = { id: "chapter-2" };
    rerender();
    report({
      step: "finished",
      end: "outside",
      seconds: 600,
      wallSeconds: 610,
      interruptedSeconds: 0,
      pausedSeconds: 0,
      interruptions: 0,
    });
    expect(track).not.toHaveBeenCalled();
    // Sentry still hears how it ended.
    expect(host.report).toHaveBeenCalledTimes(1);
  });

  it("holds a report until the chapter's opt-out answer is in, then sends it once", () => {
    chapter.data = undefined;
    const { rerender } = renderHook(() => useRuntime());
    const report = session.recorder.setReporter.mock.calls.at(
      -1,
    )?.[0] as RecorderReporter;
    // Found at launch, before the chapter has answered.
    report({ step: "found_after_restart", end: "recovered", seconds: 540 });
    expect(track).not.toHaveBeenCalled();

    chapter.data = { id: "chapter-1" };
    rerender();
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("recorder-finished", {
      end: "recovered",
      recorded_seconds: 540,
      after_restart: true,
      platform: "web",
    });
    rerender();
    expect(track).toHaveBeenCalledTimes(1);
  });

  it("drops what was waiting when the member leaves for another chapter first", () => {
    chapter.data = undefined;
    const { rerender } = renderHook(() => useRuntime());
    const report = session.recorder.setReporter.mock
      .calls[0]?.[0] as RecorderReporter;
    report({ step: "found_after_restart", end: "recovered", seconds: 540 });
    auth.chapterId = "chapter-2";
    chapter.data = { id: "chapter-2" };
    rerender();
    expect(track).not.toHaveBeenCalled();
  });

  it("binds none, and loads no audio module, when nobody is signed in to a chapter", () => {
    auth.chapterId = null;
    session.bind.mockReturnValue(null);
    renderHook(() => useRuntime());
    expect(session.bind).toHaveBeenCalledWith(null, null, expect.anything());
    expect(device).not.toHaveBeenCalled();
  });

  it("does nothing at all while meetings are off for the beta", () => {
    betaOff.keys = ["meetings"];
    renderHook(() => useRuntime());
    expect(session.bind).not.toHaveBeenCalled();
    expect(device).not.toHaveBeenCalled();
  });

  it("uploads through the web's routes: start, then uploaded, or remove to give up", async () => {
    renderHook(() => useRuntime());
    calls.start.mockResolvedValue({
      upload: {
        upload_id: "upload-1",
        bucket: "meeting-recordings",
        path: "c/m/u.aac",
        token: "signed",
        content_type: "audio/aac",
      },
    });
    const file = {
      file_name: "Recorded in Frapp.aac",
      mime_type: "audio/aac",
      size_bytes: 10,
      duration_seconds: 60,
      notice_confirmed: true as const,
    };
    expect(await api().start("m1", file)).toEqual({
      uploadId: "upload-1",
      bucket: "meeting-recordings",
      path: "c/m/u.aac",
      token: "signed",
      contentType: "audio/aac",
    });
    expect(calls.start).toHaveBeenCalledWith({ id: "m1", body: file });

    await api().confirm("m1", "upload-1");
    expect(calls.confirm).toHaveBeenCalledWith({
      id: "m1",
      uploadId: "upload-1",
    });
    await api().abandon("m1", "upload-1");
    expect(calls.remove).toHaveBeenCalledWith({
      id: "m1",
      uploadId: "upload-1",
    });
  });

  it("refuses a start that came back with nowhere to upload to", async () => {
    renderHook(() => useRuntime());
    calls.start.mockResolvedValue({ upload: null });
    await expect(
      api().start("m1", {
        file_name: "a.aac",
        mime_type: "audio/aac",
        size_bytes: 1,
        duration_seconds: 60,
        notice_confirmed: true,
      }),
    ).rejects.toThrow();
  });
});

/** A refused upload says why in the words the web's upload step uses. */
describe("describeRecordingRefusal", () => {
  const refusal = (code: string) => ({ statusCode: 400, code });

  it.each([
    ["meeting.standards_refused", STANDARDS_MEETING_NOTE],
    ["ai.consent.required", MEETING_RECORDING_FAILURE_COPY.consent_required],
    ["ai.chapter_off", MEETING_RECORDING_REFUSAL_COPY.chapterOff],
    [
      "meeting.recording_unavailable",
      MEETING_RECORDING_REFUSAL_COPY.unavailable,
    ],
    ["meeting.recording_limit", MEETING_RECORDING_REFUSAL_COPY.limit],
    ["meeting.recording_ended", MEETING_RECORDING_REFUSAL_COPY.ended],
  ])("says %s in plain words", (code, words) => {
    expect(describeRecordingRefusal(refusal(code))).toBe(words);
    // The device still has the recording it is said over (#8890).
    expect(words).not.toMatch(/deleted/);
  });

  it("leaves a refusal it has no words for to the row's own line", () => {
    expect(describeRecordingRefusal(new Error("boom"))).toBeNull();
  });
});
