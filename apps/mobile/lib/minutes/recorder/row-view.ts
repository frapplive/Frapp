import {
  MEETING_RECORDER_COPY,
  MEETING_RECORDING_FAILURE_COPY,
  meetingRecorderClock,
} from "@repo/validation";
import type { RecorderState } from "./machine";

/**
 * What the recording row on a meeting's minutes says and offers
 * (`components/minutes/recorder-controls.tsx`), worked out from the phone's
 * recorder and the server's record of the meeting's recording. Pure, so
 * every state the row can be in is covered by a spec.
 *
 * The phone's own state wins while it holds anything: the server only knows
 * a recording once it is uploaded.
 */

/** The server's record, as `useMeetingRecording` reads it. */
export interface ServerRecording {
  status: "none" | "uploading" | "transcribing" | "ready" | "failed";
  duration_seconds: number | null;
  failure_message: string | null;
  transcript: string | null;
}

export type RowAction =
  | "record"
  | "pause"
  | "resume"
  | "stop"
  | "upload"
  | "cancel_upload"
  | "delete"
  | "open_settings"
  | "open_other"
  | "stop_transcribing";

export interface RowButton {
  label: string;
  does: RowAction;
}

/**
 * The row, redrawn after Paul's 2026-11-17 pass ("You don't need like four
 * humongous buttons everywhere"): at most one full-width button, the
 * recorder's own controls as two round icons that never trade places, a
 * moving sign while work goes on, and the rare steps in quiet words.
 */
export interface RecordingRowView {
  /** The bold word on the status line, or null when it has none. */
  title: string | null;
  /** The dot: red while audio is being written, amber while it isn't. */
  dot: "live" | "paused" | null;
  /** The recorder's clock, shown beside the title. */
  clock: string | null;
  /** While recording or paused: the round pause / carry-on and stop. */
  live: "recording" | "paused" | null;
  /** Something is being worked on (saving, uploading, transcribing). */
  working: boolean;
  text: string;
  tone: "quiet" | "problem";
  /** 0 to 1 while uploading. */
  progress: number | null;
  /** The one full-width button, or null. */
  primary: RowButton | null;
  /** The quieter steps, in words. */
  actions: RowButton[];
  /**
   * The recording is made to stay on this phone, or is held there now, where
   * it can't be written out (#5289): the row says so, and a kept one is
   * played back from the file.
   */
  onPhone: boolean;
}

/** What the server can do with a recording now, beside its record of one. */
export interface RowOptions {
  /**
   * Whether a recording could be written out now (AI on, a provider set up,
   * meeting notes on). Without it Record keeps the audio on the phone and
   * nothing offers to send it.
   */
  writable: boolean;
  /** When a kept recording leaves the phone, in milliseconds. */
  keptUntil: number | null;
}

const base: RecordingRowView = {
  title: null,
  dot: null,
  clock: null,
  live: null,
  working: false,
  text: "",
  tone: "quiet",
  progress: null,
  primary: null,
  actions: [],
  onPhone: false,
};

/**
 * Whether the server could write a recording out for this member now: AI
 * on with a provider set up, and meeting notes on. Not yet having said yes
 * on the AI question still counts, since Record and Write it out ask it
 * first.
 */
export function canWriteOut(
  server: {
    available: boolean;
    blocked: "chapter_off" | "consent_required" | null;
  } | null,
): boolean {
  return !!server && server.available && server.blocked !== "chapter_off";
}

/**
 * Whether it is settled that a recording made now could, or couldn't, be
 * written out: the AI reads have answered, and the server's own read (when
 * it is asked) answered rather than failed. Until then Record isn't
 * offered, so a recording that could be written out is never kept on the
 * phone by mistake, and a failed read never reads as "isn't on" (#5289).
 * `read` is null when the server isn't asked (drafting off, AI off).
 */
export function writeOutSettled(
  ai: { ready: boolean },
  read: { isSuccess: boolean } | null,
): boolean {
  return ai.ready && (read === null || read.isSuccess);
}

const WRITABLE: RowOptions = { writable: true, keptUntil: null };

const RECORD: RowButton = { label: MEETING_RECORDER_COPY.record, does: "record" };

export function recordingRowView(
  meetingId: string,
  local: RecorderState,
  server: ServerRecording,
  options: RowOptions = WRITABLE,
): RecordingRowView {
  if (local.phase !== "idle" && local.subject.meetingId !== meetingId) {
    return {
      ...base,
      text: MEETING_RECORDER_COPY.elsewhere(local.subject.eventName),
      actions: [
        { label: MEETING_RECORDER_COPY.openElsewhere, does: "open_other" },
      ],
    };
  }

  switch (local.phase) {
    case "starting":
      return { ...base, working: true, text: MEETING_RECORDER_COPY.checking };

    case "recording": {
      const clock = meetingRecorderClock(local.seconds);
      if (local.stalled && local.paused !== "user" && local.paused !== "ending") {
        return {
          ...base,
          title: MEETING_RECORDER_COPY.recording,
          dot: "live",
          clock,
          live: "recording",
          text: MEETING_RECORDER_COPY.stalledHint,
          tone: "problem",
        };
      }
      if (local.paused === null) {
        return {
          ...base,
          title: MEETING_RECORDER_COPY.recording,
          dot: "live",
          clock,
          live: "recording",
          text: MEETING_RECORDER_COPY.recordingHint,
        };
      }
      return {
        ...base,
        title: MEETING_RECORDER_COPY.paused,
        dot: "paused",
        clock,
        live: "paused",
        text:
          local.paused === "interrupted"
            ? MEETING_RECORDER_COPY.interruptedHint
            : MEETING_RECORDER_COPY.pausedHint,
        tone: local.paused === "interrupted" ? "problem" : "quiet",
      };
    }

    case "saving":
      return {
        ...base,
        title: MEETING_RECORDER_COPY.savingTitle,
        working: true,
        text: MEETING_RECORDER_COPY.saving,
      };

    case "uploading":
      return {
        ...base,
        title: MEETING_RECORDER_COPY.uploadingTitle,
        working: true,
        text: MEETING_RECORDER_COPY.uploading(local.sent, local.total),
        progress: local.total > 0 ? local.sent / local.total : 0,
        actions: [
          { label: MEETING_RECORDER_COPY.cancel, does: "cancel_upload" },
        ],
      };

    case "kept": {
      if (local.subject.keepOnPhone) return keptOnPhone(local, options);
      const failed = keptFailed(local);
      return {
        ...base,
        text: keptReasonText(local) ?? MEETING_RECORDER_COPY.kept(local.seconds),
        tone: keptTone(local),
        primary: {
          label: failed
            ? MEETING_RECORDER_COPY.tryAgain
            : MEETING_RECORDER_COPY.upload,
          does: "upload",
        },
        actions: [{ label: MEETING_RECORDER_COPY.delete, does: "delete" }],
      };
    }

    case "idle":
      break;
  }

  const refusal =
    local.refusal && local.refusal.meetingId === meetingId
      ? local.refusal
      : null;
  if (refusal) {
    const settings: RowButton = {
      label: MEETING_RECORDER_COPY.openSettings,
      does: "open_settings",
    };
    switch (refusal.kind) {
      case "microphone_denied":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.microphoneDenied,
          primary: settings,
          actions: [RECORD],
        };
      case "notifications_denied":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.notificationsDenied,
          primary: settings,
          actions: [RECORD],
        };
      case "low_storage":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.lowStorage(refusal.neededBytes ?? 0),
          primary: RECORD,
        };
      case "too_short":
        return {
          ...base,
          text: MEETING_RECORDER_COPY.tooShort,
          primary: RECORD,
        };
      case "lost":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.lost,
          primary: RECORD,
        };
      case "start_failed":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.startFailed,
          primary: RECORD,
        };
      case "start_hung":
        return {
          ...base,
          tone: "problem",
          text: MEETING_RECORDER_COPY.startHung,
          primary: RECORD,
        };
    }
  }

  switch (server.status) {
    case "uploading":
      // Not from this phone: the web's upload step, or another device.
      return {
        ...base,
        title: MEETING_RECORDER_COPY.uploadingTitle,
        working: true,
        text: MEETING_RECORDER_COPY.otherDevice,
      };
    case "transcribing":
      return {
        ...base,
        title: MEETING_RECORDER_COPY.transcribingTitle,
        working: true,
        text: MEETING_RECORDER_COPY.transcribing(server.duration_seconds ?? 0),
        actions: [
          {
            label: MEETING_RECORDER_COPY.stopTranscribing,
            does: "stop_transcribing",
          },
        ],
      };
    case "ready":
      // No Record again (Paul, 2026-11-17: "I can't re-record a meeting that
      // I already had"). The transcript is read on the screen itself.
      return {
        ...base,
        title: server.transcript ? MEETING_RECORDER_COPY.readyTitle : null,
        text: MEETING_RECORDER_COPY.ready(server.duration_seconds ?? 0),
        primary: server.transcript ? null : RECORD,
      };
    case "failed":
      return {
        ...base,
        tone: "problem",
        text: server.failure_message ?? MEETING_RECORDING_FAILURE_COPY.failed,
        primary: RECORD,
      };
    case "none":
      return options.writable
        ? { ...base, text: MEETING_RECORDER_COPY.offer, primary: RECORD }
        : {
            ...base,
            text: MEETING_RECORDER_COPY.offerOnPhone,
            primary: RECORD,
            onPhone: true,
          };
  }
}

type Kept = Extract<RecorderState, { phase: "kept" }>;

const keptFailed = (local: Kept) =>
  local.reason === "upload_failed" || local.reason === "upload_refused";

const keptTone = (local: Kept): RecordingRowView["tone"] =>
  keptFailed(local) || local.reason === "storage" ? "problem" : "quiet";

/**
 * Why a finished recording is on the phone, in the row's words, or null for
 * a plain Stop (the caller says what that means for its recording).
 */
function keptReasonText(local: Kept): string | null {
  switch (local.reason) {
    case "recovered":
      return MEETING_RECORDER_COPY.recovered(local.seconds);
    case "max_reached":
      return MEETING_RECORDER_COPY.maxReached(local.subject.maxSeconds);
    case "storage":
      return MEETING_RECORDER_COPY.storageStopped;
    case "outside":
      return MEETING_RECORDER_COPY.stoppedOutside;
    case "upload_failed":
      return MEETING_RECORDER_COPY.uploadFailed;
    case "upload_refused":
      return local.message ?? MEETING_RECORDER_COPY.uploadRefused;
    case "stopped":
    case "on_phone":
    case "upload_cancelled":
      return null;
  }
}

/**
 * A recording kept on this phone because it couldn't be written out
 * (#5289): played back from the file, with the day it goes, Delete, and
 * Write it out once the server could write it out. Both are quiet steps,
 * never the button at the bottom, so posting the minutes is never held
 * behind sending the audio.
 */
function keptOnPhone(local: Kept, options: RowOptions): RecordingRowView {
  const until =
    options.keptUntil === null
      ? null
      : MEETING_RECORDER_COPY.onPhoneUntil(options.keptUntil);
  const writeOut: RowButton = {
    label: keptFailed(local)
      ? MEETING_RECORDER_COPY.tryAgain
      : MEETING_RECORDER_COPY.writeOut,
    does: "upload",
  };
  return {
    ...base,
    text: [keptReasonText(local), until].filter(Boolean).join(" "),
    tone: keptTone(local),
    actions: [
      ...(options.writable ? [writeOut] : []),
      { label: MEETING_RECORDER_COPY.delete, does: "delete" },
    ],
    onPhone: true,
  };
}

/** A recording held on this phone on purpose, waiting on nobody. */
function heldOnPhone(local: RecorderState): boolean {
  return (
    local.phase === "kept" &&
    !!local.subject.keepOnPhone &&
    !keptFailed(local)
  );
}

/**
 * Whether the recorder is busy with this meeting: recording, paused, saving,
 * uploading, holding an unsent file, or the server transcribing. The minutes
 * screen holds Draft minutes and Post back meanwhile, so the recorder is the
 * one thing on it.
 */
export function recorderBusy(
  meetingId: string,
  local: RecorderState,
  server: Pick<ServerRecording, "status"> | null,
): boolean {
  if (local.phase !== "idle" && local.subject.meetingId === meetingId) {
    // A recording kept on the phone for a week to listen back to never
    // holds up posting the minutes (#5289).
    return !(local.phase === "kept" && local.subject.keepOnPhone);
  }
  return server?.status === "uploading" || server?.status === "transcribing";
}

/** What the bar over every other screen says, or null when it has nothing to. */
export function recordingBarView(
  local: RecorderState,
): { label: string; description: string; dot: "live" | "paused" | "kept" } | null {
  switch (local.phase) {
    case "idle":
      return null;
    case "starting":
    case "saving":
      return {
        label: MEETING_RECORDER_COPY.recording,
        description: MEETING_RECORDER_COPY.bar(local.subject.eventName),
        dot: "live",
      };
    case "recording":
      return local.paused === null
        ? {
            label: `${MEETING_RECORDER_COPY.recording} ${meetingRecorderClock(local.seconds)}`,
            description: MEETING_RECORDER_COPY.bar(local.subject.eventName),
            dot: "live",
          }
        : {
            label: `${MEETING_RECORDER_COPY.paused} ${meetingRecorderClock(local.seconds)}`,
            description: MEETING_RECORDER_COPY.barPaused(
              local.subject.eventName,
            ),
            dot: "paused",
          };
    case "uploading":
      return {
        label: MEETING_RECORDER_COPY.barUploading(local.sent, local.total),
        description: MEETING_RECORDER_COPY.barUploadingFull(
          local.subject.eventName,
        ),
        dot: "kept",
      };
    case "kept":
      // Kept on purpose where it can't be written out (#5289): nothing is
      // waiting to be sent, but it holds Record on every other meeting, so
      // the pill still points to it, in words that don't say "not uploaded".
      if (heldOnPhone(local)) {
        return {
          label: MEETING_RECORDER_COPY.barOnPhone,
          description: MEETING_RECORDER_COPY.barOnPhoneFull(
            local.subject.eventName,
          ),
          dot: "kept",
        };
      }
      return {
        label: MEETING_RECORDER_COPY.barKept,
        description: MEETING_RECORDER_COPY.barKeptFull(local.subject.eventName),
        dot: "kept",
      };
  }
}

/** One step from the end of a recording to its draft, as the screen draws it. */
export interface PipelineStep {
  key: "recorded" | "uploaded" | "transcribed" | "drafted";
  label: string;
  state: "done" | "active" | "waiting";
  /** 0 to 1 for an active step that knows how far it is (the upload). */
  progress: number | null;
}

/**
 * What happens after Stop, drawn as four steps that tick off (Paul,
 * 2026-11-17: "I thought that it lost my minutes because there's no clear
 * indicator that the whole thing worked ... Show me, not tell me"): recorded,
 * uploaded, transcribed, drafted. Null when nothing is on its way: before a
 * recording, while one is live, and once the draft is in (the screen then
 * shows the minutes themselves).
 */
export function recordingPipeline(
  meetingId: string,
  local: RecorderState,
  server: Pick<ServerRecording, "status"> | null,
  draft: { drafting: boolean },
): PipelineStep[] | null {
  const mine = local.phase !== "idle" && local.subject.meetingId === meetingId;
  // A recording kept on the phone is never sent: no steps to an upload
  // (#5289).
  if (mine && local.subject.keepOnPhone && local.phase !== "uploading") {
    return null;
  }
  const status = server?.status ?? "none";
  let at: number;
  let uploadProgress: number | null = null;
  if (mine && local.phase === "saving") at = 0;
  else if (mine && local.phase === "uploading") {
    at = 1;
    uploadProgress = local.total > 0 ? local.sent / local.total : 0;
  } else if (mine) return null;
  else if (status === "uploading") at = 1;
  else if (status === "transcribing") at = 2;
  else if (status === "ready" && draft.drafting) at = 3;
  else return null;

  const keys = ["recorded", "uploaded", "transcribed", "drafted"] as const;
  return keys.map((key, index) => ({
    key,
    label:
      index === at
        ? MEETING_RECORDER_COPY.stepsRunning[key]
        : MEETING_RECORDER_COPY.steps[key],
    state: index < at ? "done" : index === at ? "active" : "waiting",
    progress: index === at && key === "uploaded" ? uploadProgress : null,
  }));
}

/** Where a stopped recording stands, as the new look's status row says it. */
export type RecordingStatus =
  | { kind: "sending"; percent: number | null }
  | { kind: "drafting" }
  | { kind: "offline" };

/**
 * The new look's one status row after a recording stops (#8045), in place
 * of `recordingPipeline`'s four steps (which today's minutes screen keeps
 * until it goes): "Sending recording 52%", then "Drafting minutes" through
 * the transcript and the draft, or "Waiting for a connection · Saved on this
 * phone" while a recording that sends by itself has no connection to go
 * on. Null while recording, before, once the draft is in, for a recording
 * kept on the phone on purpose (#5289), and for a send that failed or was
 * refused with a connection, whose own line and Try again say it.
 */
export function recordingStatus(
  meetingId: string,
  local: RecorderState,
  server: Pick<ServerRecording, "status"> | null,
  options: { drafting: boolean; offline: boolean },
): RecordingStatus | null {
  const mine = local.phase !== "idle" && local.subject.meetingId === meetingId;
  if (mine) {
    if (local.subject.keepOnPhone && local.phase !== "uploading") return null;
    if (local.phase === "saving") return { kind: "sending", percent: null };
    if (local.phase === "uploading") {
      return {
        kind: "sending",
        percent:
          local.total > 0
            ? Math.min(100, Math.floor((local.sent / local.total) * 100))
            : 0,
      };
    }
    if (
      local.phase === "kept" &&
      options.offline &&
      (local.reason === "stopped" || local.reason === "upload_failed")
    ) {
      return { kind: "offline" };
    }
    return null;
  }
  const status = server?.status ?? "none";
  if (status === "uploading") return { kind: "sending", percent: null };
  if (status === "transcribing") return { kind: "drafting" };
  if (status === "ready" && options.drafting) return { kind: "drafting" };
  return null;
}

/**
 * The recorder's line for this meeting above the event page's tabs
 * (`frapp/events/event-recorder.tsx`), besides its steps
 * and a kept recording (#7990): "Getting the microphone ready" while a start
 * is under way, and a problem while recording (the clock never moved, a call
 * took the microphone) or once a start was refused (the microphone didn't
 * open, no permission, no room), so a refusal is never silent on this page.
 */
export function recorderLine(
  state: RecorderState,
  meetingId: string | null,
  view: Pick<RecordingRowView, "text" | "tone">,
): { text: string; problem: boolean } | null {
  if (!meetingId || !view.text) return null;
  if (state.phase === "idle") {
    return state.refusal?.meetingId === meetingId && view.tone === "problem"
      ? { text: view.text, problem: true }
      : null;
  }
  if (state.subject.meetingId !== meetingId) return null;
  if (state.phase === "starting") return { text: view.text, problem: false };
  if (state.phase === "recording" && view.tone === "problem") {
    return { text: view.text, problem: true };
  }
  return null;
}
