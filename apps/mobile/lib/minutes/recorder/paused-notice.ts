import { MEETING_RECORDER_COPY } from "@repo/validation";
import {
  clearLocalNotification,
  presentLocalNotification,
} from "@/lib/notifications/push";
import type { RecordingSubject } from "./machine";

/**
 * "Recording paused": the phone's own notice when a call or another app
 * takes the microphone while Frapp is not on screen (#8045; Paul,
 * 2026-12-15: a meeting recorded 1:38 of its 18 minutes and nothing said
 * so). Tapping it opens the meeting's page, where the bar says the
 * microphone is taken and Resume asks for it back.
 *
 * Shaped like the study pause's notice (`lib/notifications/study-pause.ts`):
 * at most one outstanding, every call best effort, and a clear that arrives
 * while a post is still in flight wins, so a notice never outlives the
 * recording coming back.
 *
 * Unproven on a device: whether JavaScript runs at all once iOS has paused
 * the recorder in the background. Where it doesn't, the server's push
 * ("Recording may have stopped", once the phone's minute beats stop) is
 * what tells the officer.
 */
let outstandingId: string | null = null;
let generation = 0;

/** Test seam: this is process state. */
export function resetRecordingPausedNoticeForTests(): void {
  outstandingId = null;
  generation = 0;
}

async function withdraw(): Promise<void> {
  const id = outstandingId;
  if (!id) return;
  outstandingId = null;
  try {
    await clearLocalNotification(id);
  } catch {
    // Already gone, or no notification module.
  }
}

export async function notifyRecordingPaused(
  subject: RecordingSubject,
): Promise<void> {
  const mine = ++generation;
  await withdraw();
  if (mine !== generation) return;
  let id: string | null = null;
  try {
    id = await presentLocalNotification({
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
  } catch {
    return;
  }
  if (!id) return;
  if (mine !== generation) {
    try {
      await clearLocalNotification(id);
    } catch {
      // Best effort.
    }
    return;
  }
  outstandingId = id;
}

export async function clearRecordingPausedNotice(): Promise<void> {
  generation += 1;
  await withdraw();
}
