/**
 * The local notification that fires when a study session pauses (#1065).
 *
 * `spec/behavior/study-sessions.md` § Anti-Distraction specifies it verbatim:
 *
 * > A local notification fires: "Your study session is paused. Return to Frapp
 * > to resume."
 *
 * C5 built the study screen and deliberately did not build this, because
 * `expo-notifications` was not a dependency and `package.json` is a frozen
 * hotspot. C7 owns the dependency, the Android channel and the primer, so it
 * lands here.
 *
 * ## Local, not remote
 *
 * It never leaves the device: no push token, no APNs/FCM credential, no EAS
 * build. That matters because it means this is the **one part of C7 that
 * actually works in a real build today** — everything token-shaped is blocked
 * on #938. It still needs the native module, so it does nothing in Expo Go.
 */

import { singleLocalNotice } from "./single-local-notice";

// At most one outstanding, cleared even when a clear lands while the post is
// in flight: `single-local-notice.ts` says how. `study.tsx` fires
// `void notifyStudyPaused()` and applies the response synchronously, so a
// `/pause` that comes back terminal clears in the very same tick.
const notice = singleLocalNotice();

/** Test seam — this is process state, so a spec must be able to reset it. */
export function resetStudyPauseNotificationForTests(): void {
  notice.reset();
}

export async function notifyStudyPaused(): Promise<void> {
  await notice.post({
    title: "Study session paused",
    body: "Your study session is paused. Return to Frapp to resume.",
  });
}

export async function clearStudyPausedNotification(): Promise<void> {
  await notice.clear();
}
