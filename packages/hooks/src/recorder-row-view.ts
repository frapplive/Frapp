import {
  MEETING_RECORDER_COPY,
  MEETING_RECORDING_FAILURE_COPY,
  meetingRecorderClock,
  type MeetingRecorderCopy,
} from "@repo/validation";
import type { RecorderState } from "./recorder-machine";

/**
 * What a meeting's recording says and offers, worked out from the device's
 * recorder and the server's record of the meeting's recording. Pure, so
 * every state it can be in is covered by a spec. The phone and the web read
 * it, each in its own words (`RowOptions.copy`).
 *
 * The device's own state wins while it holds anything: the server only knows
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
  | "stop_transcribing"
  // The page's own (`recorder-page.ts`): asks again for a draft that failed.
  | "draft";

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
  /**
   * Whether a recording that can't be written out is made anyway, to stay on
   * the device (#5289). The phone does; the web records only what it can
   * send (#8011).
   */
  keeps?: boolean;
  /** The device's own words; the phone's when not given. */
  copy?: MeetingRecorderCopy;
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
 * first. No room under the AI limit doesn't (#8890): the server would refuse it.
 */
export function canWriteOut(
  server: {
    available: boolean;
    blocked: "chapter_off" | "consent_required" | null;
    limit_reached?: boolean;
  } | null,
): boolean {
  return couldWriteOut(server) && !server?.limit_reached;
}

/** `canWriteOut`, the AI limit aside: what the chapter has set up. */
export function couldWriteOut(
  server: Parameters<typeof canWriteOut>[0],
): boolean {
  return !!server && server.available && server.blocked !== "chapter_off";
}

/**
 * What the officer is told before recording at the AI limit (#8890): that the
 * recording will only stay on the device, or, where the device keeps none,
 * that it can't be made. Null when the limit isn't what stops it.
 */
export function recordingLimitLine(
  server: Parameters<typeof canWriteOut>[0],
  keeps: boolean,
  copy: MeetingRecorderCopy,
): string | null {
  if (!couldWriteOut(server) || !server?.limit_reached) return null;
  return keeps ? copy.limitKeeps : copy.limitRefuses;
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

const RECORD: RowButton = {
  label: MEETING_RECORDER_COPY.record,
  does: "record",
};

const copyOf = (options: RowOptions) => options.copy ?? MEETING_RECORDER_COPY;

export function recordingRowView(
  meetingId: string,
  local: RecorderState,
  server: ServerRecording,
  options: RowOptions = WRITABLE,
): RecordingRowView {
  const copy = copyOf(options);
  if (local.phase !== "idle" && local.subject.meetingId !== meetingId) {
    return {
      ...base,
      text: copy.elsewhere(local.subject.eventName),
      actions: [{ label: copy.openElsewhere, does: "open_other" }],
    };
  }

  switch (local.phase) {
    case "starting":
      return { ...base, working: true, text: copy.checking };

    case "recording": {
      const clock = meetingRecorderClock(local.seconds);
      if (
        local.stalled &&
        local.paused !== "user" &&
        local.paused !== "ending"
      ) {
        return {
          ...base,
          title: copy.recording,
          dot: "live",
          clock,
          live: "recording",
          text: copy.stalledHint,
          tone: "problem",
        };
      }
      if (local.paused === null) {
        return {
          ...base,
          title: copy.recording,
          dot: "live",
          clock,
          live: "recording",
          text: copy.recordingHint,
        };
      }
      return {
        ...base,
        title: copy.paused,
        dot: "paused",
        clock,
        live: "paused",
        text:
          local.paused === "interrupted"
            ? copy.interruptedHint
            : copy.pausedHint,
        tone: local.paused === "interrupted" ? "problem" : "quiet",
      };
    }

    case "saving":
      return {
        ...base,
        title: copy.savingTitle,
        working: true,
        text: copy.saving,
      };

    case "uploading":
      return {
        ...base,
        title: copy.uploadingTitle,
        working: true,
        text: copy.uploading(local.sent, local.total),
        progress: local.total > 0 ? local.sent / local.total : 0,
        actions: [{ label: copy.cancel, does: "cancel_upload" }],
      };

    case "kept": {
      if (local.subject.keepOnPhone) return keptOnPhone(local, options);
      const failed = keptFailed(local);
      return {
        ...base,
        text: refusedText(local, options) ?? copy.kept(local.seconds),
        tone: keptTone(local),
        primary: {
          label: failed ? copy.tryAgain : copy.upload,
          does: "upload",
        },
        actions: [{ label: copy.delete, does: "delete" }],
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
      label: copy.openSettings,
      does: "open_settings",
    };
    switch (refusal.kind) {
      case "microphone_denied":
        return {
          ...base,
          tone: "problem",
          text: copy.microphoneDenied,
          primary: settings,
          actions: [RECORD],
        };
      case "no_microphone":
        return {
          ...base,
          tone: "problem",
          text: copy.noMicrophone,
          primary: RECORD,
        };
      case "notifications_denied":
        return {
          ...base,
          tone: "problem",
          text: copy.notificationsDenied,
          primary: settings,
          actions: [RECORD],
        };
      case "low_storage":
        return {
          ...base,
          tone: "problem",
          text: copy.lowStorage(refusal.neededBytes ?? 0),
          primary: RECORD,
        };
      case "too_short":
        return {
          ...base,
          // Said, like any recording that came to nothing: without it the
          // recorder and what it held just leave the page.
          tone: "problem",
          text: copy.tooShort,
          primary: RECORD,
        };
      case "lost":
        return {
          ...base,
          tone: "problem",
          text: copy.lost,
          primary: RECORD,
        };
      case "start_failed":
        return {
          ...base,
          tone: "problem",
          text: copy.startFailed,
          primary: RECORD,
        };
      case "start_hung":
        return {
          ...base,
          tone: "problem",
          text: copy.startHung,
          primary: RECORD,
        };
    }
  }

  switch (server.status) {
    case "uploading":
      // Not from this phone: the web's upload step, or another device.
      return {
        ...base,
        title: copy.uploadingTitle,
        working: true,
        text: copy.otherDevice,
      };
    case "transcribing":
      return {
        ...base,
        title: copy.transcribingTitle,
        working: true,
        text: copy.transcribing(server.duration_seconds ?? 0),
        actions: [
          {
            label: copy.stopTranscribing,
            does: "stop_transcribing",
          },
        ],
      };
    case "ready":
      // No Record again (Paul, 2026-11-17: "I can't re-record a meeting that
      // I already had"). The transcript is read on the screen itself.
      return {
        ...base,
        title: server.transcript ? copy.readyTitle : null,
        text: copy.ready(server.duration_seconds ?? 0),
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
      if (!options.writable && options.keeps === false) return base;
      return options.writable
        ? { ...base, text: copy.offer, primary: RECORD }
        : {
            ...base,
            text: copy.offerOnPhone,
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
function keptReasonText(local: Kept, copy: MeetingRecorderCopy): string | null {
  switch (local.reason) {
    case "recovered":
      return copy.recovered(local.seconds);
    case "max_reached":
      return copy.maxReached(local.subject.maxSeconds);
    case "storage":
      return copy.storageStopped;
    case "outside":
      return copy.stoppedOutside;
    case "upload_failed":
      return copy.uploadFailed;
    case "upload_refused":
      return local.message ?? copy.uploadRefused;
    case "stopped":
    case "on_phone":
    case "upload_cancelled":
      return null;
  }
}

/**
 * The reason, with the day it leaves the device after a refusal in the
 * server's words (#8890): trying again may have to wait until then.
 */
function refusedText(local: Kept, options: RowOptions): string | null {
  const copy = copyOf(options);
  const reason = keptReasonText(local, copy);
  return local.reason === "upload_refused" &&
    local.message &&
    options.keptUntil !== null
    ? `${reason} ${copy.onPhoneUntil(options.keptUntil)}`
    : reason;
}

/**
 * A recording kept on this phone because it couldn't be written out
 * (#5289): played back from the file, with the day it goes, Delete, and
 * Write it out once the server could write it out. Both are quiet steps,
 * never the button at the bottom, so posting the minutes is never held
 * behind sending the audio.
 */
function keptOnPhone(local: Kept, options: RowOptions): RecordingRowView {
  const copy = copyOf(options);
  const until =
    options.keptUntil === null ? null : copy.onPhoneUntil(options.keptUntil);
  const writeOut: RowButton = {
    label: keptFailed(local) ? copy.tryAgain : copy.writeOut,
    does: "upload",
  };
  return {
    ...base,
    text: [keptReasonText(local, copy), until].filter(Boolean).join(" "),
    tone: keptTone(local),
    actions: [
      ...(options.writable ? [writeOut] : []),
      { label: copy.delete, does: "delete" },
    ],
    onPhone: true,
  };
}

/** A recording held on this phone on purpose, waiting on nobody. */
function heldOnPhone(local: RecorderState): boolean {
  return (
    local.phase === "kept" && !!local.subject.keepOnPhone && !keptFailed(local)
  );
}

/** What the bar over every other screen says, or null when it has nothing to. */
export function recordingBarView(
  local: RecorderState,
  copy: MeetingRecorderCopy = MEETING_RECORDER_COPY,
): {
  label: string;
  description: string;
  dot: "live" | "paused" | "kept";
} | null {
  switch (local.phase) {
    case "idle":
      return null;
    case "starting":
    case "saving":
      return {
        label: copy.recording,
        description: copy.bar(local.subject.eventName),
        dot: "live",
      };
    case "recording":
      return local.paused === null
        ? {
            label: `${copy.recording} ${meetingRecorderClock(local.seconds)}`,
            description: copy.bar(local.subject.eventName),
            dot: "live",
          }
        : {
            label: `${copy.paused} ${meetingRecorderClock(local.seconds)}`,
            description: copy.barPaused(local.subject.eventName),
            dot: "paused",
          };
    case "uploading":
      return {
        label: copy.barUploading(local.sent, local.total),
        description: copy.barUploadingFull(local.subject.eventName),
        dot: "kept",
      };
    case "kept":
      // Kept on purpose where it can't be written out (#5289): nothing is
      // waiting to be sent, but it holds Record on every other meeting, so
      // the pill still points to it, in words that don't say "not uploaded".
      if (heldOnPhone(local)) {
        return {
          label: copy.barOnPhone,
          description: copy.barOnPhoneFull(local.subject.eventName),
          dot: "kept",
        };
      }
      return {
        label: copy.barKept,
        description: copy.barKeptFull(local.subject.eventName),
        dot: "kept",
      };
  }
}

/** Where a stopped recording stands, as the new look's status row says it. */
export type RecordingStatus =
  | { kind: "sending"; percent: number | null }
  | { kind: "drafting" }
  | { kind: "offline" };

/**
 * The new look's one status row after a recording stops (#8045), in place
 * of the four steps the old look drew: "Sending recording 52%", then "Drafting minutes" through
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
