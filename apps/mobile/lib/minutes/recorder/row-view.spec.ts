import { describe, expect, it } from "vitest";
import { MEETING_RECORDER_COPY } from "@repo/validation";
import { IDLE, type RecorderState, type RecordingSubject } from "./machine";
import {
  recorderBusy,
  recordingBarView,
  recordingPipeline,
  recorderLine,
  recordingRowView,
  recordingStatus,
  type ServerRecording,
} from "./row-view";

/**
 * What the recording row and the bar say in each state. The officer reads
 * this from across a table, so each state has one plain line, at most one
 * full-width button, and a recording that isn't being written never reads as
 * one that is.
 */
const subject: RecordingSubject = {
  meetingId: "meeting-1",
  eventName: "Chapter meeting",
  maxSeconds: 7200,
};
const none: ServerRecording = {
  status: "none",
  duration_seconds: null,
  failure_message: null,
  transcript: null,
};
const view = (local: RecorderState, server: ServerRecording = none) =>
  recordingRowView("meeting-1", local, server);
const does = (local: RecorderState, server: ServerRecording = none) => {
  const row = view(local, server);
  return [row.primary?.does ?? null, ...row.actions.map((a) => a.does)];
};

describe("recordingRowView", () => {
  it("offers Record when nothing has been recorded", () => {
    const row = view(IDLE);
    expect(row.text).toBe(MEETING_RECORDER_COPY.offer);
    expect(row.primary).toEqual({
      label: MEETING_RECORDER_COPY.record,
      does: "record",
    });
    expect(row.dot).toBeNull();
  });

  it("shows a live dot, the clock and the round controls while recording", () => {
    const row = view({
      phase: "recording",
      subject,
      seconds: 3723,
      paused: null,
    });
    expect(row).toMatchObject({
      title: "Recording",
      dot: "live",
      clock: "1:02:03",
      tone: "quiet",
      live: "recording",
    });
    // Pause and Stop are the round controls, never full-width buttons.
    expect(
      does({ phase: "recording", subject, seconds: 1, paused: null }),
    ).toEqual([null]);
  });

  it("says Paused, never Recording, when the officer paused", () => {
    const row = view({
      phase: "recording",
      subject,
      seconds: 60,
      paused: "user",
    });
    expect(row).toMatchObject({
      title: "Paused",
      dot: "paused",
      text: MEETING_RECORDER_COPY.pausedHint,
      tone: "quiet",
      live: "paused",
    });
    // The same two controls in the same places: only the pause one's glyph
    // turns to carry on.
    expect(row.primary).toBeNull();
    expect(row.actions).toEqual([]);
  });

  it("says a microphone that never opened, as a problem (#7947)", () => {
    const row = view({
      phase: "recording",
      subject,
      seconds: 0,
      paused: null,
      stalled: true,
    });
    expect(row.text).toBe(MEETING_RECORDER_COPY.stalledHint);
    expect(row.tone).toBe("problem");
    expect(row.clock).toBe("0:00");
  });

  it("says a call took the microphone, as a problem", () => {
    const row = view({
      phase: "recording",
      subject,
      seconds: 60,
      paused: "interrupted",
    });
    expect(row).toMatchObject({
      title: "Paused",
      text: MEETING_RECORDER_COPY.interruptedHint,
      tone: "problem",
    });
  });

  it("offers nothing to press while the microphone opens or the file closes", () => {
    expect(does({ phase: "starting", subject })).toEqual([null]);
    expect(does({ phase: "saving", subject, seconds: 9 })).toEqual([null]);
    expect(view({ phase: "saving", subject, seconds: 9 }).working).toBe(true);
  });

  it("shows the upload's real progress and a Cancel", () => {
    const row = view({
      phase: "uploading",
      subject,
      seconds: 3600,
      sent: 14 * 1024 * 1024,
      total: 28 * 1024 * 1024,
    });
    expect(row.progress).toBe(0.5);
    expect(row.text).toContain("50% of 28 MB");
    expect(row.working).toBe(true);
    expect(
      does({
        phase: "uploading",
        subject,
        seconds: 3600,
        sent: 1,
        total: 2,
      }),
    ).toEqual([null, "cancel_upload"]);
  });

  it.each([
    ["stopped", MEETING_RECORDER_COPY.kept(3600), "quiet", "Upload"],
    ["recovered", MEETING_RECORDER_COPY.recovered(3600), "quiet", "Upload"],
    ["max_reached", MEETING_RECORDER_COPY.maxReached(7200), "quiet", "Upload"],
    ["storage", MEETING_RECORDER_COPY.storageStopped, "problem", "Upload"],
    ["outside", MEETING_RECORDER_COPY.stoppedOutside, "quiet", "Upload"],
    [
      "upload_failed",
      MEETING_RECORDER_COPY.uploadFailed,
      "problem",
      "Try again",
    ],
    ["upload_cancelled", MEETING_RECORDER_COPY.kept(3600), "quiet", "Upload"],
  ] as const)(
    "a kept recording (%s) says why it is here and offers to send or delete it",
    (reason, text, tone, label) => {
      const row = view({
        phase: "kept",
        subject,
        seconds: 3600,
        bytes: 1,
        reason,
        message: null,
      });
      expect(row).toMatchObject({ text, tone });
      expect(row.primary).toEqual({ label, does: "upload" });
      expect(row.actions.map((a) => a.does)).toEqual(["delete"]);
    },
  );

  it("uses the server's own words for a refused upload when it gave any", () => {
    const kept = {
      phase: "kept",
      subject,
      seconds: 3600,
      bytes: 1,
      reason: "upload_refused",
    } as const;
    expect(view({ ...kept, message: "AI is off for this chapter." }).text).toBe(
      "AI is off for this chapter.",
    );
    expect(view({ ...kept, message: null }).text).toBe(
      MEETING_RECORDER_COPY.uploadRefused,
    );
  });

  it("points at the other meeting when the phone holds its recording", () => {
    const row = recordingRowView(
      "meeting-2",
      { phase: "recording", subject, seconds: 5, paused: null },
      none,
    );
    expect(row.text).toBe(MEETING_RECORDER_COPY.elsewhere("Chapter meeting"));
    expect(row.actions.map((a) => a.does)).toEqual(["open_other"]);
    expect(row.dot).toBeNull();
  });

  it.each([
    ["microphone_denied", ["open_settings", "record"]],
    ["notifications_denied", ["open_settings", "record"]],
    ["low_storage", ["record"]],
    ["too_short", ["record"]],
    ["lost", ["record"]],
    ["start_failed", ["record"]],
    ["start_hung", ["record"]],
  ] as const)(
    "a refusal (%s) says why and offers the way on",
    (kind, buttons) => {
      const state: RecorderState = {
        phase: "idle",
        refusal: {
          kind,
          meetingId: "meeting-1",
          neededBytes: 130 * 1024 * 1024,
        },
      };
      expect(does(state)).toEqual(buttons);
      expect(view(state).text.length).toBeGreaterThan(20);
    },
  );

  it("shows another meeting's refusal nowhere but on that meeting", () => {
    const state: RecorderState = {
      phase: "idle",
      refusal: { kind: "microphone_denied", meetingId: "meeting-2" },
    };
    expect(view(state).text).toBe(MEETING_RECORDER_COPY.offer);
  });

  it("follows the server once the phone holds nothing", () => {
    expect(does(IDLE, { ...none, status: "uploading" })).toEqual([null]);
    expect(view(IDLE, { ...none, status: "uploading" }).text).toBe(
      MEETING_RECORDER_COPY.otherDevice,
    );
    expect(
      does(IDLE, { ...none, status: "transcribing", duration_seconds: 3600 }),
    ).toEqual([null, "stop_transcribing"]);
    expect(
      view(IDLE, { ...none, status: "transcribing", duration_seconds: 3600 }),
    ).toMatchObject({ title: "Transcribing", working: true });
    expect(
      does(IDLE, {
        ...none,
        status: "ready",
        duration_seconds: 3600,
        transcript: "Speaker 1: Call to order.",
      }),
    ).toEqual([null]);
    const failed = view(IDLE, {
      ...none,
      status: "failed",
      failure_message: "No speech could be heard in that recording.",
    });
    expect(failed).toMatchObject({
      tone: "problem",
      text: "No speech could be heard in that recording.",
    });
    expect(failed.primary?.does).toBe("record");
  });

  it("puts the phone's own recording ahead of what the server remembers", () => {
    const row = view(
      { phase: "recording", subject, seconds: 5, paused: null },
      { ...none, status: "ready", transcript: "Old transcript." },
    );
    expect(row.title).toBe("Recording");
  });
});

describe("recorderBusy", () => {
  it("holds the rest of the screen back while this meeting's recording is in hand", () => {
    expect(recorderBusy("meeting-1", IDLE, none)).toBe(false);
    expect(
      recorderBusy(
        "meeting-1",
        { phase: "recording", subject, seconds: 5, paused: "user" },
        none,
      ),
    ).toBe(true);
    expect(recorderBusy("meeting-1", IDLE, { status: "transcribing" })).toBe(
      true,
    );
    expect(recorderBusy("meeting-1", IDLE, { status: "ready" })).toBe(false);
    // Another meeting's recording doesn't hold this one's minutes.
    expect(
      recorderBusy(
        "meeting-2",
        { phase: "recording", subject, seconds: 5, paused: null },
        none,
      ),
    ).toBe(false);
  });
});

describe("recordingBarView", () => {
  it("is absent when the phone holds nothing", () => {
    expect(recordingBarView(IDLE)).toBeNull();
    expect(
      recordingBarView({
        phase: "idle",
        refusal: { kind: "lost", meetingId: "meeting-1" },
      }),
    ).toBeNull();
  });

  it("says Recording with the clock, and names the meeting to a screen reader", () => {
    expect(
      recordingBarView({
        phase: "recording",
        subject,
        seconds: 65,
        paused: null,
      }),
    ).toEqual({
      label: "Recording 1:05",
      description: "Recording Chapter meeting",
      dot: "live",
    });
  });

  it("says Paused when nothing is being recorded", () => {
    expect(
      recordingBarView({
        phase: "recording",
        subject,
        seconds: 65,
        paused: "interrupted",
      }),
    ).toMatchObject({ label: "Paused 1:05", dot: "paused" });
  });

  it("stays up for an upload and for a recording not yet sent", () => {
    expect(
      recordingBarView({
        phase: "uploading",
        subject,
        seconds: 9,
        sent: 1,
        total: 4,
      }),
    ).toMatchObject({ label: "Uploading 25%", dot: "kept" });
    expect(
      recordingBarView({
        phase: "kept",
        subject,
        seconds: 9,
        bytes: 4,
        reason: "upload_failed",
        message: null,
      }),
    ).toMatchObject({ label: MEETING_RECORDER_COPY.barKept, dot: "kept" });
  });
});

describe("kept on the phone where it can't be written out (#5289)", () => {
  const onPhone: RecordingSubject = { ...subject, keepOnPhone: true };
  const until = new Date(2026, 11, 5, 19, 0).getTime();
  const local = (
    reason: Extract<RecorderState, { phase: "kept" }>["reason"] = "on_phone",
  ): RecorderState => ({
    phase: "kept",
    subject: onPhone,
    seconds: 3600,
    bytes: 1000,
    reason,
    message: null,
  });
  const offline = { writable: false, keptUntil: until };
  const online = { writable: true, keptUntil: until };

  it("says before recording that the audio stays on this phone", () => {
    const row = recordingRowView("meeting-1", IDLE, none, offline);
    expect(row.text).toBe(MEETING_RECORDER_COPY.offerOnPhone);
    expect(row.primary?.does).toBe("record");
    expect(row.onPhone).toBe(true);
    expect(view(IDLE).onPhone).toBe(false);
  });

  it("says the day it leaves the phone, offers Delete and nothing to send", () => {
    const row = recordingRowView("meeting-1", local(), none, offline);
    expect(row.text).toBe("On this phone until Saturday, December 5.");
    expect(row.primary).toBeNull();
    expect(row.actions.map((a) => a.does)).toEqual(["delete"]);
    expect(row.onPhone).toBe(true);
    expect(row.tone).toBe("quiet");
  });

  it("offers Write it out once the server can, as a quiet step: never the bottom button, so Post keeps it", () => {
    const row = recordingRowView("meeting-1", local(), none, online);
    expect(row.primary).toBeNull();
    expect(row.actions).toEqual([
      { label: MEETING_RECORDER_COPY.writeOut, does: "upload" },
      { label: MEETING_RECORDER_COPY.delete, does: "delete" },
    ]);
  });

  it("keeps why it stopped beside the day it goes", () => {
    const row = recordingRowView(
      "meeting-1",
      local("max_reached"),
      none,
      offline,
    );
    expect(row.text).toBe(
      `${MEETING_RECORDER_COPY.maxReached(7200)} On this phone until Saturday, December 5.`,
    );
  });

  it("says a Write it out that failed, and offers it again", () => {
    const row = recordingRowView(
      "meeting-1",
      local("upload_failed"),
      none,
      online,
    );
    expect(row.tone).toBe("problem");
    expect(row.actions[0]?.label).toBe(MEETING_RECORDER_COPY.tryAgain);
  });

  it("never holds the minutes back while it waits on the phone", () => {
    expect(recorderBusy("meeting-1", local(), null)).toBe(false);
    expect(
      recorderBusy(
        "meeting-1",
        {
          phase: "uploading",
          subject: onPhone,
          seconds: 60,
          sent: 1,
          total: 2,
        },
        null,
      ),
    ).toBe(true);
  });

  it("keeps a pill that says it is on this phone, not that it wasn't uploaded, since it holds Record elsewhere", () => {
    for (const reason of ["on_phone", "recovered"] as const) {
      expect(recordingBarView(local(reason))).toEqual({
        label: MEETING_RECORDER_COPY.barOnPhone,
        description: MEETING_RECORDER_COPY.barOnPhoneFull("Chapter meeting"),
        dot: "kept",
      });
    }
    expect(recordingBarView(local("upload_failed"))?.label).toBe(
      MEETING_RECORDER_COPY.barKept,
    );
  });

  it("draws no steps to an upload while its file closes, and the steps for a Write it out", () => {
    expect(
      recordingPipeline(
        "meeting-1",
        { phase: "saving", subject: onPhone, seconds: 60 },
        null,
        { drafting: false },
      ),
    ).toBeNull();
    expect(
      recordingPipeline(
        "meeting-1",
        {
          phase: "uploading",
          subject: onPhone,
          seconds: 60,
          sent: 1,
          total: 2,
        },
        null,
        { drafting: false },
      ),
    ).not.toBeNull();
  });
});

describe("recorderLine, the event page's line (#7990)", () => {
  const view = (text: string, tone: "quiet" | "problem" = "quiet") => ({
    text,
    tone,
  });

  it("says the microphone is being got ready while this meeting's start runs", () => {
    expect(
      recorderLine(
        { phase: "starting", subject },
        "meeting-1",
        view(MEETING_RECORDER_COPY.checking),
      ),
    ).toEqual({ text: MEETING_RECORDER_COPY.checking, problem: false });
  });

  it("shows a refused start as a problem, on its own meeting only", () => {
    const state: RecorderState = {
      phase: "idle",
      refusal: { kind: "start_hung", meetingId: "meeting-1" },
    };
    const line = view(MEETING_RECORDER_COPY.startHung, "problem");
    expect(recorderLine(state, "meeting-1", line)).toEqual({
      text: MEETING_RECORDER_COPY.startHung,
      problem: true,
    });
    expect(recorderLine(state, "meeting-2", line)).toBeNull();
  });

  it("shows a recording's problem, and nothing for a quiet one or another meeting's", () => {
    const recording: RecorderState = {
      phase: "recording",
      subject,
      seconds: 0,
      paused: null,
      stalled: true,
    };
    const stalled = view(MEETING_RECORDER_COPY.stalledHint, "problem");
    expect(recorderLine(recording, "meeting-1", stalled)).toEqual({
      text: MEETING_RECORDER_COPY.stalledHint,
      problem: true,
    });
    expect(recorderLine(recording, "meeting-1", view("Recording"))).toBeNull();
    expect(recorderLine(recording, "meeting-2", stalled)).toBeNull();
    expect(
      recorderLine({ phase: "idle", refusal: null }, "meeting-1", view("Offer")),
    ).toBeNull();
  });
});

describe("recordingStatus (#8045)", () => {
  const status = (
    local: RecorderState,
    server: Pick<ServerRecording, "status"> | null = null,
    options: { drafting?: boolean; offline?: boolean } = {},
  ) =>
    recordingStatus("meeting-1", local, server, {
      drafting: options.drafting ?? false,
      offline: options.offline ?? false,
    });
  const kept = (
    reason: Extract<RecorderState, { phase: "kept" }>["reason"],
    more: Partial<RecordingSubject> = {},
  ): RecorderState => ({
    phase: "kept",
    subject: { ...subject, ...more },
    seconds: 900,
    bytes: 1000,
    reason,
    message: null,
  });

  it("says Sending recording while the file closes", () => {
    expect(status({ phase: "saving", subject, seconds: 900 })).toEqual({
      kind: "sending",
      percent: null,
    });
  });

  it("says how much is sent, in whole percent", () => {
    expect(
      status({ phase: "uploading", subject, seconds: 900, sent: 52.9, total: 100 }),
    ).toEqual({ kind: "sending", percent: 52 });
    expect(
      status({ phase: "uploading", subject, seconds: 900, sent: 0, total: 0 }),
    ).toEqual({ kind: "sending", percent: 0 });
  });

  it("says Drafting minutes through the transcript and the draft", () => {
    expect(status(IDLE, { status: "transcribing" })).toEqual({ kind: "drafting" });
    expect(status(IDLE, { status: "ready" }, { drafting: true })).toEqual({
      kind: "drafting",
    });
    expect(status(IDLE, { status: "uploading" })).toEqual({
      kind: "sending",
      percent: null,
    });
  });

  it("waits for a connection, saved on this phone, only while offline", () => {
    expect(status(kept("upload_failed"), null, { offline: true })).toEqual({
      kind: "offline",
    });
    expect(status(kept("stopped"), null, { offline: true })).toEqual({
      kind: "offline",
    });
    expect(status(kept("upload_failed"))).toBeNull();
  });

  it("leaves a refused or failed send to its own line and Try again", () => {
    expect(status(kept("upload_refused"), null, { offline: true })).toBeNull();
    expect(status(kept("upload_refused"))).toBeNull();
  });

  it("is nothing once the draft is in, before a recording, or for one kept on the phone", () => {
    expect(status(IDLE, { status: "ready" })).toBeNull();
    expect(status(IDLE, { status: "none" })).toBeNull();
    expect(status(IDLE, null)).toBeNull();
    expect(
      status(kept("on_phone", { keepOnPhone: true }), null, { offline: true }),
    ).toBeNull();
    expect(
      status({ phase: "recording", subject, seconds: 10, paused: null }),
    ).toBeNull();
  });
});

