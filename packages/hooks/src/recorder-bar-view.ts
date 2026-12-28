import { MEETING_RECORDER_COPY, meetingRecorderClock } from "@repo/validation";
import { RECORDING_SCREEN_WORDS } from "./meeting-capture";
import type { RecorderState } from "./recorder-machine";

/**
 * What the recorder's bar at the foot of a meeting's page shows (#8045;
 * `frapp/minutes/recorder-bar.tsx`), or null when the bar isn't the
 * recorder's: nothing held for this meeting, or a recording already stopped,
 * whose saving and sending are the page's status line, not a bar.
 *
 * One kind per thing the officer can do next:
 *
 * - `starting`: Start recording was pressed. The bar is there at once with
 *   its clock at 0:00 and its controls grey, so the press is seen to have
 *   been taken while the microphone opens (Paul, 2026-12-15: five to ten
 *   seconds with nothing on screen).
 * - `recording`: the clock, the room's level, a note and Pause.
 * - `paused`: the officer paused it. Resume, or End meeting.
 * - `taken`: another app took the microphone (a call, dictation). Nothing
 *   is being recorded and the bar says so; the recorder also tries by
 *   itself, and Resume tries now.
 * - `stalled`: it says it records and the clock never moved (#7990).
 * - `mic_off`: the phone's setting refused the microphone for this meeting.
 */
export type RecorderBarView =
  | { kind: "starting"; clock: string }
  | { kind: "recording"; clock: string }
  | { kind: "paused"; clock: string }
  | { kind: "taken"; clock: string }
  | { kind: "stalled"; clock: string }
  | { kind: "mic_off" };

export function recorderBarView(
  state: RecorderState,
  meetingId: string | null,
): RecorderBarView | null {
  if (!meetingId) return null;
  if (state.phase === "idle") {
    return state.refusal?.meetingId === meetingId &&
      state.refusal.kind === "microphone_denied"
      ? { kind: "mic_off" }
      : null;
  }
  if (state.subject.meetingId !== meetingId) return null;
  if (state.phase === "starting") {
    return { kind: "starting", clock: meetingRecorderClock(0) };
  }
  if (state.phase !== "recording") return null;
  // Ended, with its Undo on screen: the bar has left (#8045).
  if (state.paused === "ending") return null;
  const clock = meetingRecorderClock(state.seconds);
  // The officer's own pause wins: a clock that stands still while paused
  // is no fault, and a microphone taken meanwhile is theirs to find on
  // Resume.
  if (state.paused === "user") return { kind: "paused", clock };
  if (state.paused === "interrupted") return { kind: "taken", clock };
  if (state.stalled) return { kind: "stalled", clock };
  return { kind: "recording", clock };
}

/** Whether the bar's level moves: only while sound is being written. */
export function recorderBarLive(view: RecorderBarView | null): boolean {
  return view?.kind === "recording";
}

/** The dot before the bar's clock, and the word a screen reader has for it. */
export function recorderBarDot(view: RecorderBarView) {
  if (recorderBarLive(view))
    return { tone: "live", label: RECORDING_SCREEN_WORDS.recording } as const;
  return {
    tone: "paused",
    label:
      view.kind === "starting"
        ? MEETING_RECORDER_COPY.checking
        : RECORDING_SCREEN_WORDS.paused,
  } as const;
}
