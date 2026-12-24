// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import {
  MEETING_RECORDER_COPY,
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
  start: vi.fn(),
  clearRefusal: vi.fn(),
}));
vi.mock("./recorder-session", () => ({
  useMeetingRecorder: () => ({
    state: state.recorder,
    recorder: {
      start: state.start,
      clearRefusal: state.clearRefusal,
      keptFile: () => null,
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
const server = (blocked: string | null, available = true) =>
  ({
    available,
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
