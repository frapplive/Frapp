/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecorderHost } from "@repo/hooks/recorder-runtime";

const runtime = vi.hoisted(() => vi.fn());
vi.mock("@repo/hooks/recorder-runtime", () => ({
  useRecorderRuntime: runtime,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "user-1", chapterId: "chapter-1" }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: true }),
}));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/use-latest-track", () => ({ useLatestTrack: () => track }));
const device = vi.hoisted(() => vi.fn());
vi.mock("./device", () => ({ meetingRecorderDevice: device }));
const report = vi.hoisted(() => vi.fn());
vi.mock("./report", () => ({ reportRecorder: report }));
const notice = vi.hoisted(() => ({ notify: vi.fn(), clear: vi.fn() }));
vi.mock("./paused-notice", () => ({
  notifyRecordingPaused: notice.notify,
  clearRecordingPausedNotice: notice.clear,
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
        return { remove: () => (appState.listener = null) };
      },
    },
  };
});

import { useMeetingRecorderRuntime } from "./use-recorder-runtime";

/**
 * What the phone hands the shared recorder runtime, whose own rules are
 * specified in `packages/hooks/src/recorder-runtime.spec.ts`.
 */
const given = () => {
  renderHook(() => useMeetingRecorderRuntime());
  return runtime.mock.calls.at(-1)![0] as {
    host: RecorderHost;
  } & Record<string, unknown>;
};
const subject = {
  meetingId: "meeting-1",
  eventId: "event-1",
  eventName: "Chapter meeting",
  maxSeconds: 7200,
};

beforeEach(() => {
  vi.clearAllMocks();
  appState.current = "active";
});

describe("useMeetingRecorderRuntime", () => {
  it("runs the recorder for whoever is signed in, with the phone's own parts", () => {
    const { host, ...rest } = given();
    expect(rest).toEqual({
      device,
      userId: "user-1",
      chapterId: "chapter-1",
      isOffline: true,
      track,
    });
    expect(host.report).toBe(report);
  });

  it("posts Recording paused only while Frapp is not on screen", () => {
    const { host } = given();
    host.onLost?.(subject);
    expect(notice.notify).not.toHaveBeenCalled();
    appState.current = "background";
    host.onLost?.(subject);
    expect(notice.notify).toHaveBeenCalledWith(subject);
    host.onSettled?.();
    expect(notice.clear).toHaveBeenCalledTimes(1);
  });

  it("tells going to the background and coming back, and nothing in between", () => {
    const { host } = given();
    const heard: string[] = [];
    const stop = host.watchScreen((where) => heard.push(where));
    appState.listener?.("inactive");
    appState.listener?.("background");
    appState.listener?.("active");
    expect(heard).toEqual(["away", "back"]);
    stop();
    expect(appState.listener).toBeNull();
  });
});
