import { useSyncExternalStore } from "react";
import {
  MeetingRecorderController,
  type RecorderDevice,
  type RecorderIdentity,
  type RecorderStore,
} from "./recorder-controller";
import { IDLE, recorderIsBusy, type RecorderState } from "./recorder-machine";

/**
 * The device's one meeting recorder, held outside the screens.
 *
 * A recording runs for two hours while the officer reads chat, locks the
 * phone and comes back, so it can't belong to the page that started it.
 * There is one controller per signed-in member and chapter
 * (`bindMeetingRecorder`, called by `useRecorderRuntime` from above every
 * screen); the meeting's page and the recording's mark over every other
 * screen read the same one through `useMeetingRecorder`.
 *
 * Signing out or switching chapter ends that session's recorder: a
 * recording under way is closed and kept on the device, and is found again
 * when the same member is back in the same chapter.
 */
let current: {
  key: string;
  controller: MeetingRecorderController;
  off: () => void;
} | null = null;
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

const keyOf = (identity: RecorderIdentity) =>
  `${identity.userId}:${identity.chapterId}`;

/**
 * Make `identity`'s recorder the device's recorder, or none when `identity`
 * is null (signed out, no chapter, a build that can't record).
 */
export function bindMeetingRecorder(
  identity: RecorderIdentity | null,
  device: RecorderDevice | null,
  store: RecorderStore,
): MeetingRecorderController | null {
  const key = identity && device ? keyOf(identity) : null;
  if (current && current.key === key) return current.controller;
  if (current) {
    current.off();
    current.controller.dispose();
    current = null;
  }
  if (identity && device && key) {
    const controller = new MeetingRecorderController(identity, device, store);
    current = { key, controller, off: controller.subscribe(notify) };
    void controller.restore();
  }
  notify();
  return current?.controller ?? null;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = (): RecorderState => current?.controller.getState() ?? IDLE;
const controllerSnapshot = () => current?.controller ?? null;

/**
 * Is the recorder in the middle of something a reload would cut off: asking
 * the server to start, recording (also in the background, with the phone
 * locked), closing the file, or uploading it (`recorderIsBusy`)? Read
 * outside React by the phone's
 * `lib/updates/use-resume-updates.ts`, which never reloads into an update
 * then, and by the web's tab that holds the recorder
 * (`apps/web/frapp/shell/recorder-runner.tsx`), which asks before it closes
 * and isn't handed over meanwhile.
 */
export function isMeetingRecorderBusy(): boolean {
  return recorderIsBusy(snapshot());
}

/** `isMeetingRecorderBusy`, as a screen reads it. */
export function useMeetingRecorderBusy(): boolean {
  return useSyncExternalStore(
    subscribe,
    isMeetingRecorderBusy,
    isMeetingRecorderBusy,
  );
}

/** What the device's recorder is doing, and the recorder itself when there is one. */
export function useMeetingRecorder(): {
  state: RecorderState;
  recorder: MeetingRecorderController | null;
} {
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const recorder = useSyncExternalStore(
    subscribe,
    controllerSnapshot,
    controllerSnapshot,
  );
  return { state, recorder };
}
