import { useCallback, useSyncExternalStore } from "react";
import * as Sentry from "@sentry/react-native";
import * as Updates from "expo-updates";
import {
  isMeetingRecorderBusy,
  useMeetingRecorder,
} from "@/lib/minutes/recorder/session";
import {
  subscribeUploadsInFlight,
  uploadsInFlight,
} from "@/lib/uploads-in-flight";
import { useKeyboardUp } from "@/lib/use-keyboard-up";
import { reloadIntoUpdate, updatesEnabled } from "./reload";

/**
 * Restart to update on the phone (#7103): once an over-the-air update has
 * downloaded, a pill at the top of the window offers to restart into it now,
 * the way Discord, Slack and VS Code say "update ready, restart" instead of
 * waiting to be closed. The desktop app has the same control in its sidebar,
 * in the same words (`RESTART_TO_UPDATE_WORDS`).
 *
 * The update still runs by itself on the next cold launch, or on the next
 * return after ten minutes away (`resume-updates.ts`); this only lets the
 * member take it sooner. So dismissing it loses nothing: it stays dismissed
 * for that update, and comes back only when a newer one downloads.
 *
 * The member chooses when; the pill steps aside while a restart would cut
 * off work in flight:
 *
 * - while a meeting recording is starting, running, saving or uploading
 *   (`isMeetingRecorderBusy`), or a file is uploading or being filed
 *   (`lib/uploads-in-flight.ts`), which a restart would drop;
 * - while the keyboard is up (iOS says so as it starts to move): the member
 *   is writing something, and a pill appearing then would invite a stray
 *   tap;
 * - in development, Expo Go or an emergency launch, where expo-updates is off
 *   or the last update already failed to start.
 *
 * What a restart keeps is what a cold launch keeps: a chat draft's words and
 * the outbox are on disk (`lib/chat/draft-store.ts`,
 * `lib/chat/outbox-store.ts`). Photos staged in a composer, an open edit or
 * reply, and a sheet left half filled are not, the same as when iOS ends the
 * app; so its hint promises nothing about them.
 *
 * It is only for JavaScript that arrives over the air. A build too old for
 * the API is the minimum-version gate's (`components/client-policy-gate.tsx`,
 * #2526), which covers the whole app, this pill included, and sends the
 * member to the store.
 *
 * {@link showsRestartToUpdate} is the rule, pure so it is tested without a
 * phone; {@link useRestartToUpdate} binds it to expo-updates. Today's app
 * draws it in `components/update-ready-pill.tsx`, the new tree as a status
 * mark (`frapp/shell/status-marks.tsx`); both read this one state, so a dismiss or
 * a restart in one holds in the other.
 */

export interface RestartToUpdateFacts {
  /** expo-updates is on for this launch ({@link updatesEnabled}). */
  enabled: boolean;
  /** A downloaded update is waiting to run. */
  pending: boolean;
  /** Which update is waiting ({@link waitingUpdateKey}). */
  waiting: string;
  /** The update the member dismissed the pill for, if any. */
  dismissed: string | null;
  /** A restart has started. */
  restarting: boolean;
  /** A meeting recording a restart would interrupt. */
  recording: boolean;
  /** A file upload a restart would drop. */
  uploading: boolean;
  /** The keyboard is up. */
  typing: boolean;
}

/**
 * The waiting update's name for a dismiss: its id, or one fixed name when
 * there is none (a roll-back directive, the "Roll back the app update"
 * workflow, downloads no update of its own).
 */
export function waitingUpdateKey(updateId: string | null | undefined): string {
  return updateId ? updateId.toLowerCase() : "embedded";
}

/** Whether to offer Restart to update now. */
export function showsRestartToUpdate(facts: RestartToUpdateFacts): boolean {
  return (
    facts.enabled &&
    facts.pending &&
    facts.dismissed !== facts.waiting &&
    !facts.restarting &&
    !facts.recording &&
    !facts.uploading &&
    !facts.typing
  );
}

// One state for the process, so both trees' pills agree.
let dismissed: string | null = null;
let restarting = false;
let version = 0;
const listeners = new Set<() => void>();

function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => version;

/** Back to a fresh launch, for specs. */
export function resetRestartToUpdateForTests(): void {
  dismissed = null;
  restarting = false;
  changed();
}

export interface RestartToUpdate {
  /** Draw the pill. */
  shown: boolean;
  /** Restart into the waiting update now. */
  restart: () => void;
  /** Hide the pill until a newer update downloads. */
  dismiss: () => void;
}

export function useRestartToUpdate(): RestartToUpdate {
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  // Read for the re-render when the recorder moves; the guard itself is
  // `isMeetingRecorderBusy`, the one the resume rule reads.
  useMeetingRecorder();
  const uploading =
    useSyncExternalStore(subscribeUploadsInFlight, uploadsInFlight) > 0;
  const typing = useKeyboardUp();
  useSyncExternalStore(subscribe, snapshot);
  const waiting = waitingUpdateKey(downloadedUpdate?.updateId);

  const shown = showsRestartToUpdate({
    enabled: updatesEnabled(),
    pending: isUpdatePending,
    waiting,
    dismissed,
    restarting,
    recording: isMeetingRecorderBusy(),
    uploading,
    typing,
  });

  const restart = useCallback(() => {
    // Asked again at the press: a recording or an upload may have started
    // since the pill was drawn.
    if (restarting || isMeetingRecorderBusy() || uploadsInFlight() > 0) return;
    restarting = true;
    changed();
    reloadIntoUpdate().catch((error: unknown) => {
      restarting = false;
      changed();
      Sentry.captureException(error, {
        level: "warning",
        fingerprint: ["expo-updates", "restart"],
        tags: { "expo.updates.step": "restart" },
      });
    });
  }, []);

  const dismiss = useCallback(() => {
    dismissed = waiting;
    changed();
  }, [waiting]);

  return { shown, restart, dismiss };
}
