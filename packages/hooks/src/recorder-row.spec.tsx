// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import {
  MEETING_RECORDER_COPY,
  MEETING_RECORDING_REFUSAL_COPY,
  WEB_MEETING_RECORDER_COPY,
} from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecorderState } from "./recorder-machine";
import type { MeetingRecordingState } from "./use-meetings";

/**
 * Where the phone and the web part (#8011): the phone keeps a recording that
 * can't be written out (#5289), the web records only what it can send.
 */
const state = vi.hoisted(() => ({
  recorder: { phase: "idle", refusal: null } as RecorderState,
  file: null as null | { uri: string; until: number },
  start: vi.fn(),
  clearRefusal: vi.fn(),
}));
vi.mock("./recorder-session", () => ({
  useMeetingRecorder: () => ({
    state: state.recorder,
    recorder: {
      start: state.start,
      clearRefusal: state.clearRefusal,
      keptFile: () => state.file,
      expire: async () => false,
    },
  }),
}));
vi.mock("./use-meetings", () => ({
  useRemoveMeetingRecording: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { useRecorderRow, type RecorderPlace } from "./recorder-row";

const phone: RecorderPlace = {
  copy: MEETING_RECORDER_COPY,
  keeps: true,
  confirm: async () => true,
  openSettings: () => undefined,
};
const web: RecorderPlace = {
  copy: WEB_MEETING_RECORDER_COPY,
  keeps: false,
  confirm: async () => true,
};
const server = (
  blocked: string | null,
  available = true,
  limit_reached = false,
) =>
  ({
    available,
    limit_reached,
    blocked,
    status: "none",
    duration_seconds: null,
    failure_message: null,
    transcript: null,
    max_seconds: 7200,
  }) as unknown as MeetingRecordingState;

const draw = (
  place: RecorderPlace,
  read: MeetingRecordingState | null,
  ensureConsent = async () => true,
) =>
  renderHook(() =>
    useRecorderRow({
      meetingId: "m1",
      eventId: "e1",
      eventName: "Chapter",
      server: read,
      mayRecord: true,
      ensureConsent,
      openOther: vi.fn(),
      place,
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  state.recorder = { phase: "idle", refusal: null };
  state.file = null;
});

describe("Record at the AI limit (#8890)", () => {
  it("on the phone, says so first, still records, and keeps it there", async () => {
    const { result } = draw(phone, server(null, true, true));
    expect(result.current.limit).toBe(MEETING_RECORDER_COPY.limitKeeps);
    await act(async () => {
      expect(await result.current.record()).toBe(true);
    });
    result.current.start!();
    expect(state.start).toHaveBeenCalledWith(
      expect.objectContaining({ keepOnPhone: true }),
      true,
    );
  });

  it("on the web, which keeps none it can't send, says why there is no Record", () => {
    const { result } = draw(web, server(null, true, true));
    expect(result.current.limit).toBe(WEB_MEETING_RECORDER_COPY.limitRefuses);
    expect(result.current.start).toBeNull();
  });

  it("says nothing of a limit where there is room, or where something else stops it", () => {
    for (const read of [
      server(null),
      server("chapter_off", true, true),
      server(null, false, true),
      null,
    ]) {
      expect(draw(phone, read).result.current.limit).toBeNull();
    }
  });

  it("reached during the meeting: the refused recording plays on the phone, with the day it goes", () => {
    state.recorder = {
      phase: "kept",
      subject: { meetingId: "m1", eventName: "Chapter", maxSeconds: 7200 },
      seconds: 3600,
      bytes: 10,
      reason: "upload_refused",
      message: MEETING_RECORDING_REFUSAL_COPY.limit,
    };
    state.file = {
      uri: "file:///a.aac",
      until: new Date(2026, 11, 5, 19).getTime(),
    };
    const read = server(null, true, true);
    const onPhone = draw(phone, read).result.current;
    expect(onPhone.keptFile).toEqual({ uri: "file:///a.aac", seconds: 3600 });
    expect(onPhone.view.text).toBe(
      "The AI limit is reached, so the recording wasn't written out. On this phone until Saturday, December 5.",
    );
    expect(onPhone.primary?.label).toBe(MEETING_RECORDER_COPY.tryAgain);
    expect(draw(web, read).result.current.keptFile).toBeNull();
  });
});

describe("Record where the recording can be written out", () => {
  it.each([
    ["the phone", phone],
    ["the web", web],
  ])("starts one to be sent, on %s", async (_name, place) => {
    const { result } = draw(place, server(null));
    expect(result.current.primary?.does).toBe("record");
    await act(async () => {
      expect(await result.current.record()).toBe(true);
    });
    result.current.start!();
    expect(state.start).toHaveBeenCalledWith(
      {
        meetingId: "m1",
        eventId: "e1",
        eventName: "Chapter",
        maxSeconds: 7200,
      },
      true,
    );
  });
});

describe("Record where it can't be", () => {
  it("is kept on the phone, and not offered at all on the web", async () => {
    expect(draw(phone, server(null, false)).result.current.primary?.does).toBe(
      "record",
    );
    const { result } = draw(web, server(null, false));
    expect(result.current.primary).toBeNull();
    expect(result.current.start).toBeNull();
    await act(async () => {
      expect(await result.current.record()).toBe(false);
    });
  });

  it("after a No to the AI question, still records on the phone to stay there, and records nothing on the web", async () => {
    const no = async () => false;
    const onPhone = draw(phone, server("consent_required"), no).result;
    await act(async () => {
      expect(await onPhone.current.record()).toBe(true);
    });
    onPhone.current.start!();
    expect(state.start).toHaveBeenCalledWith(
      expect.objectContaining({ keepOnPhone: true }),
      true,
    );
    state.start.mockClear();

    const onWeb = draw(web, server("consent_required"), no).result;
    await act(async () => {
      expect(await onWeb.current.record()).toBe(false);
    });
    expect(state.start).not.toHaveBeenCalled();
  });
});

describe("a refused microphone", () => {
  beforeEach(() => {
    state.recorder = {
      phase: "idle",
      refusal: { kind: "microphone_denied", meetingId: "m1" },
    };
  });

  it("offers Settings only where the app can open it", () => {
    expect(draw(phone, server(null)).result.current.primary?.does).toBe(
      "open_settings",
    );
    const { result } = draw(web, server(null));
    expect(result.current.primary).toBeNull();
    expect(result.current.view.text).toBe(
      WEB_MEETING_RECORDER_COPY.microphoneDenied,
    );
  });
});
