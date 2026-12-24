import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AppState, Platform } from "react-native";
import { codeOf } from "@repo/api-sdk";
import {
  useConfirmMeetingRecording,
  useCurrentChapter,
  useRemoveMeetingRecording,
  useStartMeetingRecording,
  useViewerUserId,
} from "@repo/hooks";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  gapNoteLine,
  keepNoteDesksIn,
  queueMeetingNote,
} from "@repo/hooks/meeting-capture";
import {
  MEETING_RECORDING_FAILURE_COPY,
  STANDARDS_MEETING_NOTE,
  isBetaOffModule,
  type AnalyticsProperties,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { useLatestTrack } from "@/lib/use-latest-track";
import type { MeetingRecorderController, RecorderApi } from "./controller";
import { meetingRecorderDevice } from "./device";
import { useLiveRecordingBeat } from "./live-beat";
import {
  clearRecordingPausedNotice,
  notifyRecordingPaused,
} from "./paused-notice";
import { recorderEvent, reportRecorder } from "./report";
import { bindMeetingRecorder } from "./session";
import { recorderStore } from "./store";

/** A refusal from the recording routes, in the words the web's step uses. */
export function describeRecordingRefusal(error: unknown): string | null {
  const code = codeOf(error);
  if (code === "meeting.standards_refused") return STANDARDS_MEETING_NOTE;
  if (code === "ai.consent.required") {
    return MEETING_RECORDING_FAILURE_COPY.consent_required;
  }
  if (code === "ai.chapter_off") return MEETING_RECORDING_FAILURE_COPY.chapter_off;
  if (code === "ai.not_available" || code === "meeting.recording_unavailable") {
    return MEETING_RECORDING_FAILURE_COPY.unavailable;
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
 * Keeps the phone's meeting recorder bound to whoever is signed in
 * (`session.ts`), and hands it the server calls. Mounted once, in
 * `AppRuntime`, so a recording outlives every screen.
 *
 * Nothing is bound, and no audio module is loaded, while the `meetings`
 * module is off for the beta: the app then behaves exactly as it did before
 * the recorder existed.
 */
export function useMeetingRecorderRuntime(): void {
  const { userId, chapterId } = useAuthSession();
  const start = useStartMeetingRecording();
  const confirm = useConfirmMeetingRecording();
  const remove = useRemoveMeetingRecording();
  const startRecording = start.mutateAsync;
  const confirmRecording = confirm.mutateAsync;
  const removeRecording = remove.mutateAsync;

  const api = useMemo<RecorderApi>(
    () => ({
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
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
    [startRecording, confirmRecording, removeRecording],
  );

  // Read when each report is sent: a recording outlives the chapter's
  // opt-out answer arriving, and a captured `track` would be the no-op.
  const track = useLatestTrack();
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
    const mine = waiting.current.filter((event) => event.chapterId === chapterId);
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
  useLiveRecordingBeat(!off);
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
  // foreground (#8045 step 4: the row says it waits for a connection).
  const { isOffline } = useConnection();
  const bound = useRef<MeetingRecorderController | null>(null);
  useEffect(() => {
    if (off || isOffline) return;
    void bound.current?.sendPending();
  }, [off, isOffline]);
  // Notes not yet saved outlive Frapp closing (#8045).
  useEffect(() => {
    keepNoteDesksIn(AsyncStorage);
  }, []);
  useEffect(() => {
    if (off) return;
    const recorder = bindMeetingRecorder(
      userId && chapterId ? { userId, chapterId } : null,
      userId && chapterId ? meetingRecorderDevice() : null,
      recorderStore,
    );
    bound.current = recorder;
    recorder?.setApi(api);
    recorder?.setReporter((report) => {
      reportRecorder(report);
      const event = recorderEvent(report);
      if (!event || !chapterId || active.current.chapterId !== chapterId) return;
      const properties = { ...event.properties, platform: Platform.OS };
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
    // microphone taken while Frapp isn't on screen is said by the phone's
    // own notice, which goes once it is back; a gap is written into the
    // officer's notes on the meeting, so the draft says why it skips.
    const offSignal = recorder?.onSignal((signal) => {
      if (signal.kind === "lost") {
        if (AppState.currentState !== "active") {
          void notifyRecordingPaused(signal.subject);
        }
      } else if (signal.kind === "again") {
        void clearRecordingPausedNotice();
      } else {
        if (!viewer.current) return;
        queueMeetingNote(
          viewer.current,
          signal.subject.meetingId,
          gapNoteLine(new Date(signal.from), new Date(signal.to)),
        );
      }
    });
    // The notice is about a recording under way: it goes when that stops.
    const offState = recorder?.subscribe(() => {
      if (recorder.getState().phase !== "recording") {
        void clearRecordingPausedNotice();
      }
    });
    // Back from the background: read the recorder at once, so a call that
    // paused it shows as paused before the next second passes, let a
    // recording kept on the phone go once its days have passed (#5289), and
    // finish a send the lock screen cut off without a tap (#7946).
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") {
        // Ended, and Frapp left before the Undo ran out: nobody can press
        // it now, and a paused recorder may not keep Frapp running long
        // enough for the wait to end by itself (#8045 step 4).
        const now = recorder?.getState();
        if (now?.phase === "recording" && now.paused === "ending") {
          void recorder?.stop();
        }
        return;
      }
      if (next !== "active") return;
      void clearRecordingPausedNotice();
      recorder?.tick();
      void recorder?.expire().then((gone) => {
        if (!gone) void recorder?.sendPending();
      });
    });
    return () => {
      subscription.remove();
      offSignal?.();
      offState?.();
    };
  }, [off, userId, chapterId, api, track]);
}
