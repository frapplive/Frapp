import { MEETING_RECORDER_COPY } from "@repo/validation";
import { singleLocalNotice } from "@/lib/notifications/single-local-notice";
import type { RecordingSubject } from "./machine";

/**
 * "Recording paused": the phone's own notice when a call or another app
 * takes the microphone while Frapp is not on screen (#8045; Paul,
 * 2026-12-15: a meeting recorded 1:38 of its 18 minutes and nothing said
 * so). Tapping it opens the meeting's page, where the bar says the
 * microphone is taken and Resume asks for it back.
 *
 * One at a time, best effort, and a clear that arrives while a post is
 * still in flight wins (`singleLocalNotice`, which the study pause's notice
 * uses too), so a notice never outlives the recording coming back.
 *
 * Unproven on a device: whether JavaScript runs at all once iOS has paused
 * the recorder in the background. Where it doesn't, the server's push
 * ("Recording may have stopped", once the phone's minute beats stop) is
 * what tells the officer.
 */
const notice = singleLocalNotice();

/** Test seam: this is process state. */
export function resetRecordingPausedNoticeForTests(): void {
  notice.reset();
}

export async function notifyRecordingPaused(
  subject: RecordingSubject,
): Promise<void> {
  await notice.post({
    title: MEETING_RECORDER_COPY.pausedNoticeTitle,
    body: MEETING_RECORDER_COPY.pausedNoticeBody(subject.eventName),
    // The event's page, which holds the recorder; minutes with no event
    // open on their own page (`targets.ts` reads a `meetingId` so).
    data: {
      target: subject.eventId
        ? { screen: "events", eventId: subject.eventId }
        : { screen: "events", meetingId: subject.meetingId },
    },
  });
}

export async function clearRecordingPausedNotice(): Promise<void> {
  await notice.clear();
}
