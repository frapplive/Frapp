"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { useRecorderPage } from "@repo/hooks/recorder-page";
import type { RecorderPlace, RecorderQuestion } from "@repo/hooks/recorder-row";
import { useMeetingRecorder } from "@repo/hooks/recorder-session";
import { useAiSurfaces } from "@repo/hooks/use-ai-surfaces";
import {
  eventWebHref,
  minutesEditorWebHref,
  MINUTES_NOT_YET_COPY,
  WEB_MEETING_RECORDER_COPY,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useShowsRecorder } from "@/frapp/recorder/recorder-on-page";
import { useMeetGate } from "../ask/meet-dialog";
import { RecordingNotes } from "../minutes/notes";
import {
  RecordAsk,
  RecorderCapsule,
  StatusRow,
} from "../minutes/recorder-parts";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { LinkButton } from "@repo/ui/web/link-button";
import { dismissToast, errorToast, toast } from "@repo/ui/web/toast";

const toasts = { toast, errorToast, dismissToast };

export interface EventRecorder {
  /**
   * The recorder itself, from the press on Record until the recording
   * stops: in the page's top bar, or as a row under it where that has no
   * room (`row`).
   */
  capsule: ((row: boolean) => ReactNode) | null;
  /** This window is starting, recording, saving or sending this meeting. */
  holding: boolean;
  /**
   * This meeting's recording is on its way to minutes, so while the meeting
   * is on nothing is left to start (Paul, 2026-12-16, #7990).
   */
  underWay: boolean;
  /** Being recorded, sent or drafted, so the start card steps aside. */
  coming: boolean;
  /**
   * This window has the meeting's recording, so it says itself whether the
   * meeting is still being recorded: the server hears of the end later, or,
   * with no connection, not yet.
   */
  here: boolean;
  /** This window is recording the meeting now. */
  recording: boolean;
  /**
   * The notes taken with the recording, for the Notes tab: while it
   * records, until its draft is in, and while something in them isn't
   * saved.
   */
  notes: ReactNode | undefined;
  /** Above the tabs, once the recording has stopped: where it stands. */
  status: ReactNode | undefined;
  /** The notice and the questions the recorder asks. */
  dialogs: ReactNode;
  /**
   * Record this meeting here, handed its minutes while they start, or
   * undefined where this window can't: no microphone or storage a page can
   * use, another tab holds the recorder, or the chapter writes nothing out
   * (the web keeps no recording it can't send).
   */
  record: ((minutes: Promise<string | null>) => void) | undefined;
}

/**
 * Recording a meeting from its own page on the web (#8011): the web's
 * drawing of `useRecorderPage`, which holds what the recorder does and when,
 * as `apps/mobile/frapp/events/event-recorder.tsx` is the phone's. The
 * recorder sits in the page's top bar and everything else stays where it
 * was; notes are the Notes tab; once it has stopped, one row above the tabs
 * says where it stands on its way to the draft.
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
  eventId: string;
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
  const { isOffline } = useNetwork();
  const ai = useAiSurfaces({
    council: useShellAccess().access.kind === "council",
  });
  const { recorder } = useMeetingRecorder();
  const { ensureConsent, consentDialog, asking } = useMeetGate();
  const { confirm, question } = useQuestion();
  const place = useMemo<RecorderPlace>(
    () => ({ copy: WEB_MEETING_RECORDER_COPY, keeps: false, confirm }),
    [confirm],
  );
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
    place,
    openOther: (other) =>
      router.push(
        other.eventId
          ? eventWebHref(other.eventId)
          : minutesEditorWebHref(other.meetingId),
      ),
    toasts,
  });
  const { view, status } = page;
  // The microphone's own refusal is a toast here (`useRecorderPage`).
  const shown = view && view.kind !== "mic_off" ? view : null;

  return {
    capsule: shown
      ? (row) => (
          <RecorderCapsule
            view={shown}
            levels={page.levels}
            row={row}
            onPause={() => page.run("pause")}
            onResume={() => page.run("resume")}
            onEnd={() => page.endMeeting()}
          />
        )
      : null,
    holding: page.holding,
    underWay: page.underWay,
    coming: page.coming,
    here: page.here,
    recording: page.recording,
    notes: page.notesOpen ? (
      <RecordingNotes
        screen={page.screen}
        canAdd={page.canAddNote}
        onAdded={page.noteAdded}
      />
    ) : undefined,
    status: status ? (
      <div className="fr:flex fr:flex-col fr:gap-2">
        {status.steps ? (
          <StatusRow
            label={MINUTES_NOT_YET_COPY.heading}
            status={status.steps}
          />
        ) : null}
        {status.line ? (
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {status.line}
          </p>
        ) : null}
        {status.button || status.actions.length > 0 ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-4">
            {status.button ? (
              <Button
                label={status.button.label}
                size="small"
                track="event-recorder: button label"
                pending={page.busy}
                onClick={() => page.run(status.button!.does)}
              />
            ) : null}
            {status.actions.map((action) => (
              <LinkButton
                label={action.label}
                key={action.does}
                track="event-recorder: stop sending"
                disabled={page.busy}
                onClick={() => page.run(action.does)}
              />
            ))}
          </div>
        ) : null}
      </div>
    ) : undefined,
    dialogs: (
      <>
        {page.here ? <OnThisPage /> : null}
        <RecordAsk
          open={page.notice.open}
          onClose={page.notice.close}
          start={page.notice.start}
        />
        {consentDialog}
        {question}
      </>
    ),
    record: recorder && ai.meetingNotes ? page.record : undefined,
  };
}

/**
 * While it is drawn, the sidebar's row for the recording steps aside: this
 * page has all of it, the seconds End meeting's Undo is up included.
 */
function OnThisPage() {
  useShowsRecorder();
  return null;
}

/** The recorder's yes or no questions (Delete, Stop sending), as a dialog. */
function useQuestion(): {
  confirm: (question: RecorderQuestion) => Promise<boolean>;
  question: ReactNode;
} {
  const [asked, setAsked] = useState<RecorderQuestion | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const settle = (yes: boolean) => {
    setOpen(false);
    answer.current?.(yes);
    answer.current = null;
  };
  const confirm = useCallback(
    (question: RecorderQuestion) =>
      new Promise<boolean>((resolve) => {
        // A question a second one replaces was not said yes to.
        answer.current?.(false);
        answer.current = resolve;
        setAsked(question);
        setOpen(true);
      }),
    [],
  );
  return {
    confirm,
    question: (
      <Dialog
        track="event-recorder: question"
        open={open}
        onOpenChange={(next) => {
          if (!next) settle(false);
        }}
        title={asked?.title ?? ""}
        line={asked?.body}
        actions={
          <>
            <DialogCancel />
            <Button
              label={asked?.confirmLabel ?? ""}
              track="event-recorder: confirm"
              variant={asked?.destructive ? "danger" : "main"}
              onClick={() => settle(true)}
            />
          </>
        }
      />
    ),
  };
}
