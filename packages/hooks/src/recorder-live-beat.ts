import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { RecorderState } from "./recorder-machine";
import { useMeetingRecorder } from "./recorder-session";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { liveMeetingRecordingsKey } from "./use-meetings";

/** What is recording: a phone's app, or Frapp in a browser. */
export type RecorderPlatform = "ios" | "android" | "web";

/** How often a recording device tells the server it is still recording. */
export const LIVE_BEAT_MS = 60_000;

/** The minutes this device is recording right now, else null. */
export function liveRecordingMeetingId(state: RecorderState): string | null {
  return state.phase === "starting" || state.phase === "recording"
    ? state.subject.meetingId
    : null;
}

/**
 * Whether this device's beats keep coming while it records, so the server
 * tells the member when they stop (#8045 step 4): an iPhone recording, whose
 * audio keeps Frapp running in the background, and a browser recording, whose
 * beats stop when the tab closes or the computer sleeps (#8011). Not while
 * paused or ending, when nothing keeps it running, and never on Android,
 * which holds the app's timers with the screen off while its recording
 * carries on.
 */
export function beatWatched(
  state: RecorderState,
  platform: RecorderPlatform,
): boolean {
  return (
    platform !== "android" &&
    state.phase === "recording" &&
    state.paused !== "user" &&
    state.paused !== "ending"
  );
}

/**
 * How many times a stop the connection dropped is tried again: a minute apart,
 * or as soon as the device is back online.
 */
export const STOP_TRIES = 30;

/**
 * Tells the server who is recording (Paul, 2026-11-20: "Winston Hewitt is
 * recording"; `spec/behavior/meetings.md` § Where a draft stands): once when
 * a device starts recording a meeting and every minute while it records,
 * and once more when it stops, so the event's Minutes row and a series'
 * rows can say so (the Minutes list did too, until #5949). Each call is best effort: a missed beat only lets
 * the line lapse after three minutes, and a recording never waits on one.
 * Nothing about the recording goes with it, only which minutes.
 *
 * This device's own read of who is recording is read again after its first
 * beat and after its last word, so its Recording mark is there once it
 * records and gone once it stops, not a minute later (#8045). A stop that
 * had no connection goes the moment there is one: the recording is sent then
 * too, and its page would go on saying Recording beside the draft (#8011).
 */
export function useLiveRecordingBeat(
  enabled: boolean,
  platform: RecorderPlatform,
  isOffline: boolean,
): void {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  // Read when the re-read runs, so a chapter that changes under a recording
  // doesn't end and restart its beat.
  const chapterId = useActiveChapterId();
  const readKey = useRef(liveMeetingRecordingsKey(chapterId));
  useEffect(() => {
    readKey.current = liveMeetingRecordingsKey(chapterId);
  }, [chapterId]);
  const { state } = useMeetingRecorder();
  const meetingId = enabled ? liveRecordingMeetingId(state) : null;
  const watched = beatWatched(state, platform);
  const watchedNow = useRef(watched);
  const beatNow = useRef<(() => void) | null>(null);
  const stopNow = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!isOffline) stopNow.current?.();
  }, [isOffline]);
  // A pause, an End or a resume changes what the server may read into a
  // silence: it hears at once, not at the next minute.
  useEffect(() => {
    if (watchedNow.current === watched) return;
    watchedNow.current = watched;
    beatNow.current?.();
  }, [watched]);
  useEffect(() => {
    if (!meetingId) return;
    const path = { params: { path: { id: meetingId } } };
    // One request at a time, in order: a beat still in flight when the
    // recording stops must not land after the DELETE and bring the line
    // back for three minutes with nobody recording.
    let queue: Promise<unknown> = Promise.resolve();
    const send = (call: () => Promise<unknown>) => {
      queue = queue.then(call).catch(() => undefined);
    };
    const beat = () =>
      send(() =>
        client.PUT("/v1/meetings/{id}/live-recording", {
          ...path,
          body: { watched: watchedNow.current },
        }),
      );
    beatNow.current = beat;
    const reread = () =>
      send(() => queryClient.invalidateQueries({ queryKey: readKey.current }));
    beat();
    reread();
    const timer = setInterval(beat, LIVE_BEAT_MS);
    return () => {
      clearInterval(timer);
      if (beatNow.current === beat) beatNow.current = null;
      // The stop is tried again while the connection is down (#8045 step 4):
      // a row left behind would read as a recording that went silent.
      const stop = (left: number) => {
        send(async () => {
          let ok = false;
          try {
            const { response } = await client.DELETE(
              "/v1/meetings/{id}/live-recording",
              path,
            );
            ok = response.status < 500;
          } catch {
            ok = false;
          }
          if (ok || left <= 1) return;
          const again = () => {
            clearTimeout(timer);
            if (stopNow.current === again) stopNow.current = null;
            stop(left - 1);
          };
          const timer = setTimeout(again, LIVE_BEAT_MS);
          stopNow.current = again;
        });
        reread();
      };
      stop(STOP_TRIES);
    };
  }, [client, queryClient, meetingId]);
}
