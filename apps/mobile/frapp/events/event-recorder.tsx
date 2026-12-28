import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useRecorderPage } from "@repo/hooks/recorder-page";
import { useAiSurfaces } from "@/lib/ai/availability";
import { useConnection } from "@/lib/connection/use-connection";
import { recorderPlace } from "@/lib/minutes/recorder/place";
import { color, size, space, text } from "@repo/theme/phone";
import { useMeetGate } from "../ask/meet-sheet";
import { RecordingNotes } from "../minutes/notes";
import { NoteComposer, recorderBar } from "../minutes/recorder-bar";
import { RecordAsk, StatusRow } from "../minutes/recorder-parts";
import { eventPath, minutesPath } from "../shell/places";
import { AudioRow } from "../ui/audio-row";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { Button } from "@repo/ui/phone/button";
import { LinkButton } from "@repo/ui/phone/link-button";
import { useUi } from "@repo/ui/phone/around";
import {
  actionToastMillis,
  dismissToast,
  errorToast,
  toast,
} from "@repo/ui/phone/toast";

const toasts = { toast, errorToast, dismissToast };

export interface EventRecorder {
  /**
   * The page's bar while the recorder holds it: the recorder itself from
   * the press on Record until the recording stops. Undefined otherwise, and
   * the page's own bar shows.
   */
  bar: Pick<BarAsks, "holds" | "main"> | undefined;
  /**
   * This phone is starting, recording, saving or sending this meeting's
   * recording: nothing else starts its minutes meanwhile.
   */
  holding: boolean;
  /**
   * This meeting's recording is on its way to minutes: this phone holds it
   * (starting, recording, saving, sending or waiting to go), or the status row says
   * it is being sent or drafted. While the meeting is on, nothing is left
   * to start meanwhile, so the page's bar offers no Start minutes (Paul,
   * 2026-12-16, #7990).
   */
  underWay: boolean;
  /** Being recorded, sent or drafted, so the start card steps aside. */
  coming: boolean;
  /**
   * This phone has the meeting's recording, so it says itself whether the
   * meeting is still being recorded: the server hears of the end later, or,
   * with no connection, not yet.
   */
  here: boolean;
  /** This phone is recording the meeting now. */
  recording: boolean;
  /**
   * The notes taken with the recording, for the Notes tab: while it
   * records, until its draft is in, and while something in them isn't
   * saved.
   */
  notes: ReactNode | undefined;
  /**
   * Above the tabs, once the recording has stopped: one row for where it
   * stands on its way to the draft, a recording kept on the phone with its
   * way on, or why a start was refused.
   */
  status: ReactNode | undefined;
  /** The notice and the AI question Record asks, and the note box. */
  sheets: ReactNode;
  /**
   * Record this meeting here. The notice opens at the press; `minutes` is
   * the meeting's minutes being started or found meanwhile (null when they
   * couldn't be, which whoever started them has said).
   */
  record: (minutes: Promise<string | null>) => void;
}

/**
 * Recording a meeting from its own page (Paul, 2026-12-15: recording lives
 * on the event page, not a screen of its own; #8045: and at its foot, not
 * in its header): the phone's drawing of `useRecorderPage`, which holds what
 * the recorder does and when. The recorder is the page's bar (`recorderBar`)
 * from the press on Record: grey while the microphone opens, then the clock,
 * the room's level, a note and Pause; paused, Resume and End meeting. Notes
 * are typed in a box over the keyboard
 * (`NoteComposer`) and land in the Notes tab; they stay there after the
 * recording stops while a typed note or one that didn't save is left. Once
 * it has stopped the bar is the page's again, and one status row above the
 * tabs says where it stands on its way to the draft.
 *
 * The same hook serves minutes with no event, on their own page
 * (`minutes-editor.tsx`), so a recording always has its controls where its
 * mark leads.
 */
export function useEventRecorder({
  eventId,
  eventName,
  draftId,
  draftingShown,
  startCardShown,
  notesShown,
  onViewNotes,
}: {
  /** The meeting's event, or null for minutes that have none. */
  eventId: string | null;
  eventName: string;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
  /** The page says Drafting minutes in its own row (`MinutesNotYet`). */
  draftingShown: boolean;
  /** The start card is on screen: it says why a draft failed. */
  startCardShown: boolean;
  /** Whether the page is showing the recording's notes now. */
  notesShown: () => boolean;
  /** Shows them: where a note saved from another tab leads. */
  onViewNotes: () => void;
}): EventRecorder {
  const router = useRouter();
  const { screenReader } = useUi();
  const { isOffline } = useConnection();
  const ai = useAiSurfaces();
  const { ensureConsent, consentSheet, asking } = useMeetGate();
  const page = useRecorderPage({
    eventId,
    eventName,
    draftId,
    draftingShown,
    startCardShown,
    notesShown,
    onViewNotes,
    ai,
    isOffline,
    gate: { ensureConsent, asking },
    place: recorderPlace,
    openOther: (other) =>
      router.push(
        other.eventId ? eventPath(other.eventId) : minutesPath(other.meetingId),
      ),
    toasts,
    undoMillis: actionToastMillis,
  });
  const { view, levels, screen, status } = page;

  // The note box, over the keyboard.
  const [composing, setComposing] = useState(false);
  const compose = page.canAddNote ? () => setComposing(true) : undefined;

  return {
    bar: view
      ? recorderBar({
          view,
          levels,
          onNote: compose,
          onPause: () => page.run("pause"),
          onResume: () => page.run("resume"),
          // Five seconds is too short to reach an Undo by screen reader.
          onEnd: () => page.endMeeting({ ask: screenReader }),
          onDismiss: page.dismiss,
          onSettings: () => {
            // Back from Settings the bar is Start minutes again, and Record
            // asks the phone once more.
            page.dismiss();
            page.run("open_settings");
          },
        })
      : undefined,
    holding: page.holding,
    underWay: page.underWay,
    coming: page.coming,
    here: page.here,
    recording: page.recording,
    notes: page.notesOpen ? (
      <RecordingNotes screen={screen} onAdd={compose} />
    ) : undefined,
    status: status ? (
      <View style={styles.status}>
        {status.steps ? <StatusRow status={status.steps} /> : null}
        {status.line ? <Text style={styles.line}>{status.line}</Text> : null}
        {status.file ? (
          <AudioRow
            url={status.file.uri}
            durationSeconds={status.file.seconds}
          />
        ) : null}
        {status.button || status.actions.length > 0 ? (
          <View style={styles.actions}>
            {status.button ? (
              <Button
                track="event-recorder: button label"
                label={status.button.label}
                pending={page.busy}
                onPress={() => page.run(status.button!.does)}
              />
            ) : null}
            {status.actions.map((action) => (
              <LinkButton
                track="event-recorder: stop sending"
                key={action.does}
                label={action.label}
                disabled={page.busy}
                onPress={() => page.run(action.does)}
              />
            ))}
          </View>
        ) : null}
      </View>
    ) : undefined,
    sheets: (
      <>
        <RecordAsk
          open={page.notice.open}
          onClose={page.notice.close}
          start={page.notice.start}
          limit={page.notice.limit}
        />
        {consentSheet}
        {composing && page.canAddNote ? (
          <NoteComposer
            screen={screen}
            view={view}
            levels={levels}
            onAdded={page.noteAdded}
            onClose={() => setComposing(false)}
          />
        ) : null}
      </>
    ),
    record: page.record,
  };
}

const styles = StyleSheet.create({
  status: { gap: space[2], paddingHorizontal: size.screenInset },
  line: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[4],
  },
});
