import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { codeOf } from "@repo/api-sdk";
import {
  MEETING_RECORDING_FAILURE_COPY,
  MEETING_RECORDING_REFUSAL_COPY,
  STANDARDS_MEETING_NOTE,
  isBetaOffModule,
  type AnalyticsProperties,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import {
  gapNoteLine,
  keepNoteDesksIn,
  queueMeetingNote,
  type NoteDeskStorage,
} from "./meeting-capture";
import type {
  MeetingRecorderController,
  RecorderApi,
  RecorderDevice,
  RecorderReporter,
  RecorderStore,
} from "./recorder-controller";
import {
  useLiveRecordingBeat,
  type RecorderPlatform,
} from "./recorder-live-beat";
import type { RecordingSubject } from "./recorder-machine";
import { recorderEvent } from "./recorder-report";
import { bindMeetingRecorder } from "./recorder-session";
import { useCurrentChapter } from "./use-chapters";
import {
  useConfirmMeetingRecording,
  useRemoveMeetingRecording,
  useStartMeetingRecording,
} from "./use-meetings";
import { useViewerUserId } from "./use-user";

/** A refusal from the recording routes, in plain words. */
export function describeRecordingRefusal(error: unknown): string | null {
  const code = codeOf(error);
  if (code === "meeting.standards_refused") return STANDARDS_MEETING_NOTE;
  if (code === "ai.consent.required") {
    return MEETING_RECORDING_FAILURE_COPY.consent_required;
  }
  // Said over a recording still on this device, so never the failure lines
  // that say it was deleted (#8890).
  if (code === "ai.chapter_off")
    return MEETING_RECORDING_REFUSAL_COPY.chapterOff;
  if (code === "ai.not_available" || code === "meeting.recording_unavailable") {
    return MEETING_RECORDING_REFUSAL_COPY.unavailable;
  }
  if (code === "meeting.recording_limit") {
    return MEETING_RECORDING_REFUSAL_COPY.limit;
  }
  if (code === "meeting.recording_ended") {
    return MEETING_RECORDING_REFUSAL_COPY.ended;
  }
  return errorCopy(error, "") || null;
}

/** Product events held until the chapter's opt-out answer is in. */
const WAITING_EVENTS_MAX = 20;

type WaitingEvent = {
  chapterId: string;
  name: string;
  properties: AnalyticsProperties;
};

/**
 * What the recorder's runtime needs from the app it runs in: the phone's, or
 * Frapp in a browser (#8011). One object per app, made outside React.
 */
export interface RecorderHost {
  platform: RecorderPlatform;
  /** Where the recording is sent: the project's Supabase address. */
  supabaseUrl: string;
  /** Where the device remembers its recordings. */
  store: RecorderStore;
  /** Where notes not yet saved outlive the app closing (#8045). */
  notes: NoteDeskStorage;
  /** Each step, told to the app's Sentry. */
  report: RecorderReporter;
  /** The microphone was taken, or its clock stopped. */
  onLost?: (subject: RecordingSubject) => void;
  /** Recording again, no longer recording, or Frapp back on screen. */
  onSettled?: () => void;
  /**
   * Told `away` when Frapp leaves the screen and may stop running, and
   * `back` when it returns. Returns the way to stop listening.
   */
  watchScreen: (listener: (where: "away" | "back") => void) => () => void;
}

/**
 * Keeps the device's meeting recorder bound to whoever is signed in
 * (`recorder-session.ts`), and hands it the server calls. Mounted once, above
 * every screen, so a recording outlives each of them. The phone mounts it in
 * `AppRuntime`, the web in its shell.
 *
 * Nothing is bound, and no audio is loaded, while the `meetings` module is
 * off for the beta: the app then behaves exactly as it did before the
 * recorder existed.
 */
export function useRecorderRuntime({
  host,
  device,
  userId,
  chapterId,
  isOffline,
  track,
}: {
  host: RecorderHost;
  /**
   * The device, or null while there is none to record with. Called only once
   * someone is signed in to a chapter; a new function is asked again.
   */
  device: () => RecorderDevice | null;
  userId: string | null;
  chapterId: string | null;
  isOffline: boolean;
  /** The product events' `track`, one function for as long as it is mounted. */
  track: (name: string, properties?: AnalyticsProperties) => void;
}): void {
  const start = useStartMeetingRecording();
  const confirm = useConfirmMeetingRecording();
  const remove = useRemoveMeetingRecording();
  const startRecording = start.mutateAsync;
  const confirmRecording = confirm.mutateAsync;
  const removeRecording = remove.mutateAsync;

  const api = useMemo<RecorderApi>(
    () => ({
      supabaseUrl: host.supabaseUrl,
      async start(meetingId, file) {
        const started = await startRecording({ id: meetingId, body: file });
        const target = started.upload;
        if (!target) throw new Error("The upload could not be started.");
        return {
          uploadId: target.upload_id,
          bucket: target.bucket,
          path: target.path,
          token: target.token,
          contentType: target.content_type,
        };
      },
      async confirm(meetingId, uploadId) {
        await confirmRecording({ id: meetingId, uploadId });
      },
      async abandon(meetingId, uploadId) {
        await removeRecording({ id: meetingId, uploadId });
      },
      describe: describeRecordingRefusal,
    }),
    [host, startRecording, confirmRecording, removeRecording],
  );

  // A recorder belongs to one chapter, and `track` sends under whichever is
  // active when it is called. So a report is sent only while its own chapter
  // is the active one: a recording a chapter switch or a sign-out ended tells
  // Sentry and sends no product event, never one under the other chapter and
  // its opt-out. Until the chapter's opt-out answer is in (just after
  // launch, when a recording Frapp died in is found) `track` sends nothing,
  // so reports wait for it here.
  const answered = useCurrentChapter({ chapterId }).data !== undefined;
  const active = useRef({ chapterId, answered });
  const waiting = useRef<WaitingEvent[]>([]);
  useLayoutEffect(() => {
    active.current = { chapterId, answered };
  }, [chapterId, answered]);
  useEffect(() => {
    const mine = waiting.current.filter(
      (event) => event.chapterId === chapterId,
    );
    if (!answered && mine.length === waiting.current.length) return;
    // Another chapter's are dropped; this chapter's go once it has answered.
    waiting.current = answered ? [] : mine;
    if (!answered) return;
    for (const event of mine) {
      try {
        track(event.name, event.properties);
      } catch {
        // Reporting never stops a recording.
      }
    }
  }, [answered, chapterId, track]);
  const off = isBetaOffModule("meetings");
  useLiveRecordingBeat(!off, host.platform, isOffline);
  // The notes are keyed by `users.id`, not the sign-in's auth uid
  // (`noteDeskId`): read when a gap is written, so a late answer of who
  // this is never rebinds the recorder. Nobody is asked about signed out: this
  // runs on every screen, sign-in and an invite among them.
  const viewerId = useViewerUserId({ enabled: userId !== null });
  const viewer = useRef(viewerId);
  useLayoutEffect(() => {
    viewer.current = viewerId;
  }, [viewerId]);
  // Back online: a recording waiting to go goes now, not at the next
  // return (#8045 step 4: the row says it waits for a connection).
  const bound = useRef<MeetingRecorderController | null>(null);
  useEffect(() => {
    if (off || isOffline) return;
    void bound.current?.sendPending();
  }, [off, isOffline]);
  // Notes not yet saved outlive Frapp closing (#8045).
  useEffect(() => {
    keepNoteDesksIn(host.notes);
  }, [host]);
  useEffect(() => {
    if (off) return;
    const recorder = bindMeetingRecorder(
      userId && chapterId ? { userId, chapterId } : null,
      userId && chapterId ? device() : null,
      host.store,
    );
    bound.current = recorder;
    recorder?.setApi(api);
    recorder?.setReporter((report) => {
      host.report(report);
      const event = recorderEvent(report);
      if (!event || !chapterId || active.current.chapterId !== chapterId)
        return;
      const properties = { ...event.properties, platform: host.platform };
      if (!active.current.answered) {
        if (waiting.current.length < WAITING_EVENTS_MAX) {
          waiting.current.push({ chapterId, name: event.name, properties });
        }
        return;
      }
      try {
        track(event.name, properties);
      } catch {
        // Reporting never stops a recording.
      }
    });
    // What a recording under way tells beyond its state (#8045): the
    // microphone taken is the app's to say, and to take back once it
    // records again; a gap is written into the officer's notes on the
    // meeting, so the draft says why it skips.
    const offSignal = recorder?.onSignal((signal) => {
      if (signal.kind === "lost") {
        host.onLost?.(signal.subject);
      } else if (signal.kind === "again") {
        host.onSettled?.();
      } else {
        if (!viewer.current) return;
        queueMeetingNote(
          viewer.current,
          signal.subject.meetingId,
          gapNoteLine(new Date(signal.from), new Date(signal.to)),
        );
      }
    });
    // What was said is about a recording under way: it goes when that stops.
    const offState = recorder?.subscribe(() => {
      if (recorder.getState().phase !== "recording") host.onSettled?.();
    });
    // Back on screen: read the recorder at once, so a call that paused it
    // shows as paused before the next second passes, let a recording kept
    // on the device go once its days have passed (#5289), and finish a send
    // that was cut off without a tap (#7946).
    const offScreen = host.watchScreen((where) => {
      if (where === "away") {
        // Ended, and Frapp left before the Undo ran out: nobody can press
        // it now, and a paused recorder may not keep Frapp running long
        // enough for the wait to end by itself (#8045 step 4).
        const now = recorder?.getState();
        if (now?.phase === "recording" && now.paused === "ending") {
          void recorder?.stop();
        }
        return;
      }
      host.onSettled?.();
      recorder?.tick();
      void recorder?.expire().then((gone) => {
        if (!gone) void recorder?.sendPending();
      });
    });
    return () => {
      offScreen();
      offSignal?.();
      offState?.();
    };
  }, [off, userId, chapterId, api, track, host, device]);
}
