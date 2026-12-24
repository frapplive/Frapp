/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MEETING_RECORDING_FAILURE_COPY,
  STANDARDS_MEETING_NOTE,
} from "@repo/validation";

const auth = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  chapterId: "chapter-1" as string | null,
}));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: () => auth }));
const calls = vi.hoisted(() => ({
  start: vi.fn(),
  confirm: vi.fn(),
  remove: vi.fn(),
}));
const chapter = vi.hoisted(() => ({
  data: { id: "chapter-1" } as { id: string } | undefined,
}));
const viewer = vi.hoisted(() => ({ asked: false }));
vi.mock("@repo/hooks", () => ({
  useCurrentChapter: () => ({ data: chapter.data }),
  useStartMeetingRecording: () => ({ mutateAsync: calls.start }),
  useConfirmMeetingRecording: () => ({ mutateAsync: calls.confirm }),
  useRemoveMeetingRecording: () => ({ mutateAsync: calls.remove }),
  // `users.id`, another id than the sign-in's auth uid ("user-1").
  useViewerUserId: (options?: { enabled?: boolean }) => {
    viewer.asked = options?.enabled ?? true;
    return "users-row-1";
  },
}));
const online = vi.hoisted(() => ({ offline: false }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: online.offline }),
}));
const device = vi.hoisted(() => ({ load: vi.fn(() => ({ fake: "device" })) }));
vi.mock("./device", () => ({ meetingRecorderDevice: device.load }));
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
vi.mock("./session", () => ({ bindMeetingRecorder: session.bind }));
const analytics = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/lib/use-latest-track", () => ({
  useLatestTrack: () => analytics.track,
}));
const sentry = vi.hoisted(() => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock("@sentry/react-native", () => sentry);
const notice = vi.hoisted(() => ({ notify: vi.fn(), clear: vi.fn() }));
vi.mock("./paused-notice", () => ({
  notifyRecordingPaused: notice.notify,
  clearRecordingPausedNotice: notice.clear,
}));
const notes = vi.hoisted(() => ({ queue: vi.fn(), keep: vi.fn() }));
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  queueMeetingNote: notes.queue,
  keepNoteDesksIn: notes.keep,
}));
const appState = vi.hoisted(() => ({
  current: "active",
  listener: null as null | ((next: string) => void),
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    AppState: {
      get currentState() {
        return appState.current;
      },
      addEventListener: (_: string, listener: (next: string) => void) => {
        appState.listener = listener;
        return { remove: () => undefined };
      },
    },
  };
});
// The beat has its own spec (`live-beat.spec.ts`).
vi.mock("./live-beat", () => ({ useLiveRecordingBeat: () => undefined }));
const betaOff = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import type { RecorderApi, RecorderReporter, RecorderSignal } from "./controller";
import {
  describeRecordingRefusal,
  useMeetingRecorderRuntime,
} from "./use-recorder-runtime";

beforeEach(() => {
  vi.clearAllMocks();
  auth.userId = "user-1";
  auth.chapterId = "chapter-1";
  chapter.data = { id: "chapter-1" };
  betaOff.keys = [];
  session.bind.mockReturnValue(session.recorder);
  appState.current = "active";
  online.offline = false;
  session.recorder.getState.mockImplementation(() => ({ phase: "recording" }));
});

describe("what a recording tells beyond its state (#8045)", () => {
  const signal = (value: RecorderSignal) =>
    (session.recorder.onSignal.mock.calls.at(-1) as unknown as [
      (signal: RecorderSignal) => void,
    ])[0](value);
  const subject = {
    meetingId: "meeting-1",
    eventId: "event-1",
    eventName: "Chapter meeting",
    maxSeconds: 7200,
  };

  it("asks who this is only with someone signed in", () => {
    renderHook(() => useMeetingRecorderRuntime());
    expect(viewer.asked).toBe(true);
    auth.userId = null;
    auth.chapterId = null;
    renderHook(() => useMeetingRecorderRuntime());
    expect(viewer.asked).toBe(false);
  });

  it("keeps unsent notes on the phone", () => {
    renderHook(() => useMeetingRecorderRuntime());
    expect(notes.keep).toHaveBeenCalledTimes(1);
  });

  it("posts Recording paused only while Frapp is not on screen", () => {
    renderHook(() => useMeetingRecorderRuntime());
    signal({ kind: "lost", subject });
    expect(notice.notify).not.toHaveBeenCalled();
    appState.current = "background";
    signal({ kind: "lost", subject });
    expect(notice.notify).toHaveBeenCalledWith(subject);
    signal({ kind: "again", subject });
    expect(notice.clear).toHaveBeenCalled();
  });

  it("takes the notice down on opening Frapp, and when the recording stops", () => {
    renderHook(() => useMeetingRecorderRuntime());
    appState.listener?.("active");
    expect(notice.clear).toHaveBeenCalledTimes(1);
    const listener = (session.recorder.subscribe.mock.calls.at(-1) as unknown as [
      () => void,
    ])[0];
    listener();
    expect(notice.clear).toHaveBeenCalledTimes(1);
    session.recorder.getState.mockImplementation(() => ({ phase: "saving" }));
    listener();
    expect(notice.clear).toHaveBeenCalledTimes(2);
  });

  it("stops an ended recording at once when Frapp leaves before its Undo runs out", () => {
    renderHook(() => useMeetingRecorderRuntime());
    appState.listener?.("background");
    expect(session.recorder.stop).not.toHaveBeenCalled();
    session.recorder.getState.mockImplementation(() => ({
      phase: "recording",
      paused: "ending",
    }));
    appState.listener?.("inactive");
    expect(session.recorder.stop).not.toHaveBeenCalled();
    appState.listener?.("background");
    expect(session.recorder.stop).toHaveBeenCalledTimes(1);
  });

  it("sends a waiting recording as soon as the connection is back", () => {
    online.offline = true;
    const { rerender } = renderHook(() => useMeetingRecorderRuntime());
    session.recorder.sendPending.mockClear();
    online.offline = false;
    rerender();
    expect(session.recorder.sendPending).toHaveBeenCalled();
  });

  it("writes a gap into the member's notes on the meeting", () => {
    renderHook(() => useMeetingRecorderRuntime());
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

describe("useMeetingRecorderRuntime", () => {
  it("binds the recorder to the signed-in member's chapter and hands it the server calls", () => {
    renderHook(() => useMeetingRecorderRuntime());
    expect(session.bind).toHaveBeenCalledWith(
      { userId: "user-1", chapterId: "chapter-1" },
      { fake: "device" },
      expect.anything(),
    );
    expect(session.recorder.setApi).toHaveBeenCalledTimes(1);
    // Each step of a start reaches Sentry (#7947).
    expect(session.recorder.setReporter).toHaveBeenCalledTimes(1);
  });

  it("tells a recording's reports to Sentry, and the ones that count as product events", () => {
    renderHook(() => useMeetingRecorderRuntime());
    const report = session.recorder.setReporter.mock.calls.at(-1)?.[0] as RecorderReporter;
    report({ step: "mic_asked" });
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
    // A start's own steps are breadcrumbs only.
    expect(analytics.track).not.toHaveBeenCalled();

    report({ step: "interrupted", seconds: 98, wallSeconds: 100 });
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(2);
    expect(analytics.track).toHaveBeenCalledWith("recorder-interrupted", {
      recorded_seconds: 98,
      wall_seconds: 100,
      platform: expect.any(String),
    });
  });

  it("keeps recording when a report can't be sent", () => {
    renderHook(() => useMeetingRecorderRuntime());
    const report = session.recorder.setReporter.mock.calls.at(-1)?.[0] as RecorderReporter;
    analytics.track.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    expect(() =>
      report({ step: "clock_stuck", seconds: 120 }),
    ).not.toThrow();
  });

  it("sends nothing under another chapter once the member has switched (#8045 review)", () => {
    const { rerender } = renderHook(() => useMeetingRecorderRuntime());
    const report = session.recorder.setReporter.mock.calls[0]?.[0] as RecorderReporter;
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
    expect(analytics.track).not.toHaveBeenCalled();
    // Sentry still hears how it ended.
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it("holds a report until the chapter's opt-out answer is in, then sends it once", () => {
    chapter.data = undefined;
    const { rerender } = renderHook(() => useMeetingRecorderRuntime());
    const report = session.recorder.setReporter.mock.calls.at(-1)?.[0] as RecorderReporter;
    // Found at launch, before the chapter has answered.
    report({ step: "found_after_restart", end: "recovered", seconds: 540 });
    expect(analytics.track).not.toHaveBeenCalled();

    chapter.data = { id: "chapter-1" };
    rerender();
    expect(analytics.track).toHaveBeenCalledTimes(1);
    expect(analytics.track).toHaveBeenCalledWith("recorder-finished", {
      end: "recovered",
      recorded_seconds: 540,
      after_restart: true,
      platform: expect.any(String),
    });
    rerender();
    expect(analytics.track).toHaveBeenCalledTimes(1);
  });

  it("drops what was waiting when the member leaves for another chapter first", () => {
    chapter.data = undefined;
    const { rerender } = renderHook(() => useMeetingRecorderRuntime());
    const report = session.recorder.setReporter.mock.calls[0]?.[0] as RecorderReporter;
    report({ step: "found_after_restart", end: "recovered", seconds: 540 });
    auth.chapterId = "chapter-2";
    chapter.data = { id: "chapter-2" };
    rerender();
    expect(analytics.track).not.toHaveBeenCalled();
  });

  it("binds none, and loads no audio module, when nobody is signed in to a chapter", () => {
    auth.chapterId = null;
    session.bind.mockReturnValue(null);
    renderHook(() => useMeetingRecorderRuntime());
    expect(session.bind).toHaveBeenCalledWith(null, null, expect.anything());
    expect(device.load).not.toHaveBeenCalled();
  });

  it("does nothing at all while meetings are off for the beta", () => {
    betaOff.keys = ["meetings"];
    renderHook(() => useMeetingRecorderRuntime());
    expect(session.bind).not.toHaveBeenCalled();
    expect(device.load).not.toHaveBeenCalled();
  });

  it("uploads through the web's routes: start, then uploaded, or remove to give up", async () => {
    renderHook(() => useMeetingRecorderRuntime());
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
    expect(calls.confirm).toHaveBeenCalledWith({ id: "m1", uploadId: "upload-1" });
    await api().abandon("m1", "upload-1");
    expect(calls.remove).toHaveBeenCalledWith({ id: "m1", uploadId: "upload-1" });
  });

  it("refuses a start that came back with nowhere to upload to", async () => {
    renderHook(() => useMeetingRecorderRuntime());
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
    ["ai.chapter_off", MEETING_RECORDING_FAILURE_COPY.chapter_off],
    ["meeting.recording_unavailable", MEETING_RECORDING_FAILURE_COPY.unavailable],
  ])("says %s in plain words", (code, words) => {
    expect(describeRecordingRefusal(refusal(code))).toBe(words);
  });

  it("leaves a refusal it has no words for to the row's own line", () => {
    expect(describeRecordingRefusal(new Error("boom"))).toBeNull();
  });
});
