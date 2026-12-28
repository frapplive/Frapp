import { useEffect, useRef, useState } from "react";
import {
  MEETING_DRAFT_FAILURE_COPY,
  MEETING_RECORDING_FAILURE_COPY,
  MINUTES_NOT_YET_COPY,
  can,
  isMeetingContentEmpty,
  isMeetingDraftFailure,
  meetingLocalDay,
  readMeetingContent,
} from "@repo/validation";
import {
  RECORDING_SCREEN_WORDS,
  troubledNotes,
  useRecordingScreen,
  type RecordingScreen,
} from "./meeting-capture";
import { meetingDraftRefusal } from "./meeting-transcript";
import {
  recorderBarLive,
  recorderBarView,
  type RecorderBarView,
} from "./recorder-bar-view";
import { recorderMeetingId } from "./recorder-machine";
import {
  useRecorderLevels,
  useRecorderRow,
  type RecorderPlace,
} from "./recorder-row";
import {
  recorderLine,
  recordingStatus,
  writeOutSettled,
  type RecordingStatus,
  type RowAction,
  type RowButton,
} from "./recorder-row-view";
import { useMeetingRecorder } from "./recorder-session";
import { useFailureLine, type FailureToasts } from "./use-failure-line";
import {
  useMeeting,
  useMeetingDraft,
  useMeetingRecording,
  useMeetings,
  useRequestMeetingDraft,
} from "./use-meetings";
import { useMyPermissions } from "./use-user";

/** How long Record waits to hear whether the AI limit is reached by now. */
const FRESH_LIMIT_MS = 2000;

/** An app's toasts (`@repo/ui`'s `toast`), as the recorder says things. */
export type RecorderToasts = FailureToasts & {
  toast: (message: {
    line: string;
    action?: { label: string; onAction: () => void };
  }) => number;
};

/** Where a recording that has stopped stands, above the page's tabs. */
interface RecorderStatus {
  /** Its one row: "Sending recording 52%", "Drafting minutes". */
  steps: RecordingStatus | null;
  /** What became of a recording kept on the device, or why no draft came. */
  line: string | null;
  /** The recording itself, where it stays on the device to play (#5289). */
  file: { uri: string; seconds: number } | null;
  /** Its way on (Try again, Write it out, Draft the minutes). */
  button: RowButton | null;
  /** The quieter ones (Delete, Stop sending). */
  actions: RowButton[];
}

export interface RecorderPage {
  /** What the recorder shows while it holds this page, or null. */
  view: RecorderBarView | null;
  /** The room's level while it records, or null where it isn't read. */
  levels: readonly number[] | null;
  /** The notes taken with the recording, and the box that adds one. */
  screen: RecordingScreen;
  /**
   * Whether the notes belong on the page: while it records, while the
   * recording is on its way to the draft, and after that while something in
   * them isn't saved.
   */
  notesOpen: boolean;
  /**
   * Whether a note can still be added: not once the draft is being written,
   * which would miss it.
   */
  canAddNote: boolean;
  /**
   * This device is starting, recording, saving or sending this meeting's
   * recording: nothing else starts its minutes meanwhile.
   */
  holding: boolean;
  /** This device has this meeting's recording, one kept to be sent included. */
  here: boolean;
  /**
   * This meeting's recording is on its way to minutes: this device holds it
   * (starting, recording, saving, sending or waiting to go), or the status
   * row says it is being sent or drafted. One that only stays on the device
   * isn't: its minutes have to be written from notes (#8890). While the meeting is on, nothing is left
   * to start meanwhile, so the page offers no Start minutes (Paul,
   * 2026-12-16, #7990).
   */
  underWay: boolean;
  /**
   * The recording is being made, sent or drafted, so the page's start card
   * steps aside for it. One only kept on the device isn't: its minutes can
   * still be started from notes.
   */
  coming: boolean;
  /** This device is recording the meeting now. */
  recording: boolean;
  /** Null when there is nothing to say of a recording that has stopped. */
  status: RecorderStatus | null;
  /** A button of the row is being answered. */
  busy: boolean;
  /**
   * The recording notice. `start` is null until the minutes exist and the
   * meeting's reads say it can be recorded: its Record waits for it.
   */
  notice: {
    open: boolean;
    start: (() => void) | null;
    close: () => void;
    /** The AI limit is reached: what happens to this recording (#8890). */
    limit: string | null;
  };
  /**
   * Record this meeting here. The notice opens at the press; `minutes` is
   * the meeting's minutes being started or found meanwhile (null when they
   * couldn't be, which whoever started them has said).
   */
  record: (minutes: Promise<string | null>) => void;
  run: (does: RowAction) => void;
  /**
   * End meeting (#8045): no question. The recording pauses at once and
   * "Meeting ended" is said with Undo for the time the controller waits
   * before it stops and sends. `ask`: a question first instead, where an
   * Undo can't be reached in time (a screen reader on the phone).
   */
  endMeeting: (how?: { ask: boolean }) => void;
  /** Lets go of a refused start. */
  dismiss: () => void;
  /** A note was added from the page's box. */
  noteAdded: () => void;
}

/**
 * Recording a meeting from its own page, with no look of its own (Paul,
 * 2026-12-15: recording lives on the event page, not a screen of its own).
 * The phone draws it as the bar at the page's foot
 * (`apps/mobile/frapp/events/event-recorder.tsx`, #8045), the web in the
 * page's top bar (`apps/web/frapp/events/event-recorder.tsx`, #8011).
 *
 * Record never waits unseen. The notice opens at the press; its Record is
 * grey until the minutes exist and the meeting's reads say whether the
 * recording is written out or kept on the device (#5289). A meeting that
 * can't be recorded from here closes the notice and says why.
 */
export function useRecorderPage({
  eventId,
  eventName,
  draftId,
  draftingShown,
  live: meetingOn,
  notesShown,
  onViewNotes,
  ai,
  isOffline,
  gate,
  place,
  openOther,
  toasts,
  undoMillis,
}: {
  /** The meeting's event, or null for minutes that have none. */
  eventId: string | null;
  eventName: string;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
  /**
   * The page's own minutes row says when a draft is being made, whatever it
   * is made from (`useMinutesNotYet`), so the recorder's doesn't say it too.
   */
  draftingShown: boolean;
  /** The meeting is on, when the page draws no start card. */
  live: boolean;
  /** Whether the page is showing the recording's notes now. */
  notesShown: () => boolean;
  /** Shows them: where a note saved from another tab leads. */
  onViewNotes: () => void;
  /** Which AI surfaces the chapter has on, and whether that is known. */
  ai: { ready: boolean; meetingNotes: boolean };
  isOffline: boolean;
  /** The AI question, and whether it is on screen now. */
  gate: { ensureConsent: () => Promise<boolean>; asking: boolean };
  /** The device's own words and ways. */
  place: RecorderPlace;
  /** Opens the page of the meeting another recording is for. */
  openOther: (other: { eventId: string | null; meetingId: string }) => void;
  toasts: RecorderToasts;
  /** How long End meeting's Undo stays, where it isn't the usual five seconds. */
  undoMillis?: () => Promise<number>;
}): RecorderPage {
  const { state, recorder } = useMeetingRecorder();
  const [asked, setAsked] = useState<string | null>(null);
  // The viewer's own draft on this meeting, even an empty one, so the
  // recorder is back on the page when it is opened again.
  const own = useMeetings({
    eventId: eventId ?? undefined,
    enabled: !!eventId,
  }).data?.find((row) => row.status === "draft");
  // A recording this device holds for this page says which minutes it is
  // for by itself: its controls, its line and its ways on never wait on a
  // read (no connection, an event since deleted).
  const held =
    state.phase !== "idle" &&
    (eventId
      ? state.subject.eventId === eventId
      : !!draftId && state.subject.meetingId === draftId)
      ? state.subject.meetingId
      : null;
  const meetingId = asked ?? held ?? draftId ?? own?.id ?? null;
  const heldId = recorderMeetingId(state);
  const heldHere = heldId !== null && heldId === meetingId;
  const ours = heldHere && state.phase !== "idle" ? state : null;
  const shown = recorderBarView(state, meetingId);
  // A refused microphone holds the page's place only where a button there
  // opens the setting; elsewhere it is said and gone, like any refusal.
  const view = shown?.kind === "mic_off" && !place.openSettings ? null : shown;

  const meeting = useMeeting(meetingId);
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const draft = meeting.data?.status === "draft" && meeting.data.can_edit;
  const reads = !!draft && ai.meetingNotes;
  const recordingRead = useMeetingRecording(meetingId, { enabled: reads });
  const server = (reads ? recordingRead.data : null) ?? null;
  const row = useRecorderRow({
    meetingId: meetingId ?? "",
    eventId,
    eventName,
    server,
    mayRecord:
      !!draft &&
      can("meetings:record", permissions) &&
      writeOutSettled(ai, reads ? recordingRead : null),
    ensureConsent: gate.ensureConsent,
    // Another meeting's recording is on that meeting's page.
    openOther: (other) =>
      openOther({
        eventId:
          state.phase !== "idle" ? (state.subject.eventId ?? null) : null,
        meetingId: other,
      }),
    place,
  });
  const levels = useRecorderLevels(
    recorderBarLive(view),
    recorder?.readLevel ?? null,
  );
  const screen = useRecordingScreen(meetingId ?? "");
  const draftRead = useMeetingDraft(meetingId ?? "", {
    enabled: reads && server?.status === "ready",
  });
  const drafting =
    server?.status === "ready" && draftRead.data?.status === "drafting";
  // A draft that failed under words already in the minutes has no start card
  // to say so, nor has any draft while the meeting is on (#8890): its line and
  // its way on are here.
  const failedDraft =
    server?.status === "ready" &&
    !(draftingShown && !meetingOn) &&
    draftRead.data?.status === "failed"
      ? draftRead.data
      : null;
  // What became of a recording the server took and couldn't write out, until
  // the minutes have words. One it never took is still on its device, which
  // says so itself.
  const lost =
    server?.status === "failed" &&
    server.failure !== "upload_incomplete" &&
    state.phase === "idle" &&
    !!meeting.data &&
    isMeetingContentEmpty(readMeetingContent(meeting.data.content))
      ? (server.failure_message ?? MEETING_RECORDING_FAILURE_COPY.failed)
      : null;
  const askDraft = useRequestMeetingDraft();
  const [redrafting, setRedrafting] = useState(false);
  const draftAgain = async () => {
    if (!meetingId || redrafting) return;
    setRedrafting(true);
    try {
      // The version it is asked against, read now.
      const fresh = await meeting.refetch({ throwOnError: true });
      await askDraft.mutateAsync({
        id: meetingId,
        body: {
          expected_updated_at: fresh.data!.updated_at,
          meeting_date: meetingLocalDay(fresh.data!.event_start_time),
        },
      });
    } catch (error) {
      toasts.errorToast({
        line: meetingDraftRefusal(error),
        track: "event-recorder: draft again",
      });
    } finally {
      setRedrafting(false);
    }
  };
  const steps = meetingId
    ? recordingStatus(meetingId, state, server, {
        drafting,
        offline: isOffline,
      })
    : null;
  const shownSteps = drafting && draftingShown ? null : steps;

  // Record: the notice is open from the press. `press` names the press it
  // is open for, so an answer that comes back after Not now, or after a
  // second press, is dropped. `decide` is that press waiting for the
  // meeting's reads: the effect below answers it with why the meeting can't
  // be recorded from here, or null when it can. `settled` says its
  // recording is settled (written out or kept here), which is when the
  // notice's Record is live.
  const press = useRef(0);
  const decide = useRef<((refusal: string | null) => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [settled, setSettled] = useState(false);
  const [presses, setPresses] = useState(0);
  const close = () => {
    press.current += 1;
    decide.current = null;
    setOpen(false);
    setSettled(false);
  };
  const primary = row.primary?.does ?? null;
  // Every read Record depends on has answered, either way.
  const answered =
    !!meetingId &&
    !meeting.isPending &&
    // A read that failed has answered too: Record says it can't, and why.
    (permissions !== undefined || permissionsRead.isError) &&
    ai.ready &&
    (!reads || !recordingRead.isPending);
  // Where no recording is kept, the AI limit is why there is none to make.
  const why =
    state.phase === "idle" && !place.keeps && row.limit
      ? row.limit
      : row.view.text;
  // The row as the latest reads make it: the press's own closure is from
  // before the meeting was known.
  const settle = useRef(row.record);
  useEffect(() => {
    settle.current = row.record;
  });
  useEffect(() => {
    const answer = decide.current;
    if (!answer || !meetingId) return;
    if (primary === "record") {
      decide.current = null;
      answer(null);
    } else if (answered) {
      // It can't be recorded from here (another meeting is being recorded,
      // a recording is already kept, the minutes are posted, no permission).
      decide.current = null;
      answer(why || RECORDING_SCREEN_WORDS.cantRecord);
    }
  }, [presses, meetingId, primary, answered, why]);
  const record = async (minutes: Promise<string | null>) => {
    press.current += 1;
    const mine = press.current;
    decide.current = null;
    setSettled(false);
    setOpen(true);
    const id = await minutes.catch(() => null);
    if (press.current !== mine) return;
    if (!id) {
      close();
      return;
    }
    // The limit may have been reached since the page read it (#8890). Not
    // waited on for long, and not offline: the notice is already open.
    if (id === meetingId && server && !isOffline) {
      await Promise.race([
        recordingRead.refetch(),
        new Promise((resolve) => setTimeout(resolve, FRESH_LIMIT_MS)),
      ]);
      if (press.current !== mine) return;
    }
    const refusal = await new Promise<string | null>((resolve) => {
      decide.current = resolve;
      setAsked(id);
      setPresses((count) => count + 1);
    });
    if (press.current !== mine) return;
    if (refusal !== null) {
      close();
      toasts.errorToast({ line: refusal, track: "event-recorder: refusal" });
      return;
    }
    const goes = await settle.current();
    if (press.current !== mine) return;
    // A No to the AI question, on a device that keeps nothing: that was
    // the answer, so nothing more is asked or said.
    if (!goes) close();
    else setSettled(true);
  };

  // A note saved while another tab is open says so, with the way to it. One
  // that didn't save says so on its own row, and to a screen reader.
  // `telling` holds how many notes were already in trouble when the note
  // was added: only a new one calls the toast off, so a note refused an
  // hour ago doesn't silence every note after it.
  const telling = useRef<number | null>(null);
  const troubled = troubledNotes(screen.notes).length;
  useEffect(() => {
    if (telling.current === null) return;
    if (troubled > telling.current) {
      telling.current = null;
      return;
    }
    if (screen.notes.some((note) => note.state === "waiting")) return;
    telling.current = null;
    toasts.toast({
      line: RECORDING_SCREEN_WORDS.noteSaved,
      action: { label: RECORDING_SCREEN_WORDS.viewNote, onAction: onViewNotes },
    });
  });

  // A refused start leaves with the page, so opening it again neither shows
  // the microphone's bar in place of Start minutes nor says it a second time.
  const refused = useRef(false);
  const wasRefused = state.phase === "idle" && state.refusal != null;
  useEffect(() => {
    refused.current = wasRefused;
  }, [wasRefused]);
  useEffect(
    () => () => {
      if (refused.current) recorder?.clearRefusal();
    },
    [recorder],
  );

  // Why a start was refused, when the recorder's own place doesn't say it
  // (no room, no notification permission, the recorder didn't open).
  const line = recorderLine(state, meetingId, row.view);
  const problem = line?.problem && !view ? line.text : null;
  useFailureLine(toasts, problem, { track: "event-recorder: start refused" });

  // A recording kept on this device, or one that didn't go: its line, its
  // sound where it stays here, and its ways on (Try again, Write it out,
  // Delete), each asking first where it can't be undone.
  const kept = heldHere && ours?.phase === "kept";
  // Record is Start minutes' own; another meeting's recording is said when
  // Record is pressed.
  // Waiting for a connection: it goes by itself once there is one, so no
  // Upload or Try again that could only fail meanwhile.
  const waiting = steps?.kind === "offline";
  const button: RowButton | null =
    (kept || problem) &&
    row.primary &&
    row.primary.does !== "record" &&
    !(waiting && row.primary.does === "upload")
      ? row.primary
      : failedDraft
        ? { label: MINUTES_NOT_YET_COPY.draft, does: "draft" }
        : null;
  const quiet =
    !view && (heldHere || shownSteps)
      ? row.actions
          .filter(
            (action) =>
              action.does !== "record" &&
              action.does !== "open_other" &&
              !(waiting && action.does === "upload"),
          )
          .map((action) =>
            action.does === "cancel_upload"
              ? { ...action, label: RECORDING_SCREEN_WORDS.stopSending }
              : action,
          )
      : [];

  const live = ours?.phase === "recording";
  // Kept on the device, and not going by itself: on purpose (#5289), or
  // because the server refused it (#8890).
  const stays =
    ours?.phase === "kept" &&
    (!!ours.subject.keepOnPhone || ours.reason === "upload_refused");
  const { canNote } = screen;
  const canAddNote = canNote && !drafting;
  const holding =
    !!ours &&
    (ours.phase === "starting" ||
      ours.phase === "recording" ||
      ours.phase === "saving" ||
      ours.phase === "uploading");

  return {
    view,
    levels,
    screen,
    notesOpen:
      (live && canNote) ||
      (steps !== null && screen.notes.length > 0) ||
      (screen.unsaved && (canNote || screen.notes.length > 0)),
    canAddNote,
    here: !!ours,
    holding,
    underWay: (!!ours && !stays) || steps !== null,
    coming: holding || steps !== null,
    recording: !!live,
    status:
      shownSteps || kept || button || lost || quiet.length > 0
        ? {
            steps: shownSteps,
            line:
              kept && row.view.text && !waiting
                ? row.view.text
                : failedDraft && isMeetingDraftFailure(failedDraft.failure)
                  ? (failedDraft.failure_message ??
                    MEETING_DRAFT_FAILURE_COPY[failedDraft.failure])
                  : lost,
            file: kept ? row.keptFile : null,
            button,
            actions: quiet,
          }
        : null,
    busy: row.busy || redrafting,
    notice: {
      // The AI question is a sheet of its own: the notice steps aside for
      // it, and is back with the answer.
      open: open && !gate.asking,
      start: settled ? row.start : null,
      close,
      limit: settled ? row.limit : null,
    },
    record: (minutes) => {
      // This meeting's start is already under way: a second press would
      // only wait behind it (#7990). Another meeting's start is not this
      // press's: it goes on, and is told why it can't record.
      if (state.phase === "starting" && heldHere) return;
      void record(minutes);
    },
    run: (does) => void (does === "draft" ? draftAgain() : row.run(does)),
    endMeeting: (how) => {
      if (how?.ask) {
        void row.finish({
          title: RECORDING_SCREEN_WORDS.endTitle,
          confirmLabel: RECORDING_SCREEN_WORDS.endMeeting,
        });
      } else if (recorder) void endMeeting(recorder, toasts, undoMillis);
    },
    dismiss: () => recorder?.clearRefusal(),
    noteAdded: () => {
      if (!notesShown()) telling.current = troubled;
    },
  };
}

type Recorder = NonNullable<ReturnType<typeof useMeetingRecorder>["recorder"]>;

/**
 * End meeting (#8045): no question. The recording pauses at once, the bar
 * leaves, and "Meeting ended" is said with Undo for the time the controller
 * waits before it stops and sends (`MeetingRecorderController.end`). The
 * toast goes when the recording stops, wherever the officer is by then, so
 * its Undo is never offered for a recording already sent.
 */
async function endMeeting(
  recorder: Recorder,
  { toast, dismissToast }: RecorderToasts,
  undoMillis?: () => Promise<number>,
): Promise<void> {
  // As long as the toast stays.
  await recorder.end(await undoMillis?.());
  const now = recorder.getState();
  if (now.phase !== "recording" || now.paused !== "ending") return;
  const id = toast({
    line: RECORDING_SCREEN_WORDS.meetingEnded,
    action: {
      label: RECORDING_SCREEN_WORDS.undo,
      onAction: () => void recorder.undoEnd(),
    },
  });
  const off = recorder.subscribe(() => {
    const next = recorder.getState();
    if (next.phase === "recording" && next.paused === "ending") return;
    off();
    dismissToast(id);
  });
}
