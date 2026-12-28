"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useActiveChapterId } from "@repo/hooks";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import type { RecorderDevice } from "@repo/hooks/recorder-controller";
import { useRecorderRuntime } from "@repo/hooks/recorder-runtime";
import {
  bindMeetingRecorder,
  isMeetingRecorderBusy,
  useMeetingRecorder,
  useMeetingRecorderBusy,
} from "@repo/hooks/recorder-session";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { useNetwork } from "@/lib/providers/network-provider";
import {
  browserRecorder,
  browserRecorderStore,
  loadBrowserDevice,
} from "@/frapp/recorder/browser-recorder";
import { holdRecorder, type TabHold } from "@/frapp/recorder/tab-hold";
import { toast } from "@repo/ui/web/toast";
import { useLeaveWarning } from "@repo/ui/web/unsaved-guard";

const noTrack = () => {};

/**
 * Runs the browser's meeting recorder (`useRecorderRuntime`, the phone's own
 * rules) in the one tab that holds it (`tab-hold.ts`), and asks before that
 * tab closes in the middle of a recording. If it closes all the same, or the
 * browser dies, what was recorded is in the browser and is offered on the
 * meeting's page the next time Frapp opens.
 */
export default function RecorderRunner() {
  const { userId } = useFrappUser();
  const chapterId = useActiveChapterId();
  const { isOffline } = useNetwork();
  const track = useContext(AnalyticsContext) ?? noTrack;
  const held = useHeldDevice();
  const device = useCallback(() => held, [held]);
  useRecorderRuntime({
    host: browserRecorder,
    device,
    userId,
    chapterId,
    isOffline,
    track,
  });
  // Signed out: a recording under way is closed and kept, as on the phone.
  useEffect(
    () => () => {
      bindMeetingRecorder(null, null, browserRecorderStore);
    },
    [],
  );

  const { recorder } = useMeetingRecorder();
  useLeaveWarning(useMeetingRecorderBusy());

  // "Recording again", on whatever page the officer is on: what said the
  // microphone was gone is only on the meeting's.
  useEffect(
    () =>
      recorder?.onSignal((signal) => {
        if (signal.kind === "again") {
          toast({ line: RECORDING_SCREEN_WORDS.recordingAgain });
        }
      }),
    [recorder],
  );
  return null;
}

/** The device while this tab holds the recorder, or null. */
function useHeldDevice(): RecorderDevice | null {
  const [device, setDevice] = useState<RecorderDevice | null>(null);
  const hold = useRef<TabHold | null>(null);
  useEffect(() => {
    let turn = 0;
    let over = false;
    // Loaded before this tab asks for the recorder: one that held it and
    // couldn't open it would hide what another tab kept.
    const load = () => {
      loadBrowserDevice().then(
        (open) => {
          if (over || hold.current) return;
          hold.current = holdRecorder({
            busy: isMeetingRecorderBusy,
            onChange: (has) => {
              turn += 1;
              const now = turn;
              if (!has) {
                setDevice(null);
                return;
              }
              open().then(
                (opened) => {
                  if (turn === now) setDevice(opened);
                },
                // The browser keeps nothing here (a private window with
                // storage blocked): Record isn't offered.
                () => undefined,
              );
            },
          });
        },
        // The connection went first: again once it is back.
        () => undefined,
      );
    };
    load();
    window.addEventListener("online", load);
    return () => {
      over = true;
      turn += 1;
      window.removeEventListener("online", load);
      hold.current?.stop();
      hold.current = null;
    };
  }, []);
  // Done with a recording: another tab may have asked for it meanwhile.
  const busy = useMeetingRecorderBusy();
  useEffect(() => {
    if (!busy) hold.current?.freed();
  }, [busy]);
  return device;
}
