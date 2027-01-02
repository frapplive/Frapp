"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  MEETING_DRAFT_FAILURE_COPY,
  MEETING_DRAFT_OFF_WORD,
  MEETING_NOTES_COPY,
  MEETING_NOTES_MAX_LENGTH,
  MINUTES_NOT_YET_COPY,
  can,
  isMeetingContentEmpty,
  isMeetingDraftFailure,
  liveRecordingLine,
  meetingLocalDay,
  minutesDraftStateLabel,
  minutesStateWho,
  notesWithTranscript,
  readMeetingContent,
} from "@repo/validation";
import { useChatOnly, useMeetingsOn } from "./chapter-gates";
import { canTryAgain, failureLine } from "./error-copy";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { meetingDraftRefusal } from "./meeting-transcript";
import { useActiveChapterId } from "./use-frapp-client";
import { useNotesAutosave } from "./notes-autosave";
import { MinutesStartError, useStartMinutes } from "./start-minutes";
import { useMinutesRequest, useRequestMinutes } from "./use-minutes-request";
import { useMemberDisplayNames } from "./use-members";
import {
  useAddMeetingNoteTaker,
  useLiveMeetingRecordings,
  useMeeting,
  useMeetingDraft,
  useMeetingNoteTaking,
  useMeetingNotes,
  useMeetingRecording,
  useMeetings,
  useRequestMeetingDraft,
} from "./use-meetings";
import { usePermissionList, useViewerUserId } from "./use-user";

/**
 * A meeting with no posted minutes, on its event page in the new tree
 * (cutover 3B5, #7281; boards R15Meetings "A meeting with no minutes yet",
 * R7Phones 7). Posted minutes are `useEventMinutes`' (#7280); this answers
 * every other state, in this order, for web
 * (`apps/web/frapp/events/minutes-not-yet.tsx`) and the phone
 * (`apps/mobile/frapp/events/minutes-not-yet.tsx`) alike:
 *
 * - `hidden`: the meetings module is off, the minutes are posted, or there
 *   is nothing this member may do or know.
 * - `loading`: someone who records minutes always gets a row, so it holds
 *   its place while the reads answer.
 * - `drafting`: the member's own minutes are being drafted: one status row.
 * - `start`: the start card, for whoever records minutes on an event with
 *   none (`meetingId` null until the first keystroke starts them), on their
 *   own empty draft, or for a note-taker the author added.
 * - `others`: someone else is recording or drafting minutes this member
 *   can't open yet: say who, offer nothing.
 * - `ask`: a member who can't open the unposted minutes: Not posted yet and
 *   Ask for them, which reads Asked after a press
 *   (`spec/behavior/meetings.md` § Asking for minutes).
 */
export type MinutesNotYet =
  | { status: "hidden" }
  | {
      status: "loading";
      /** The viewer's own draft: its row or its card is what is coming. */
      own: boolean;
    }
  | {
      status: "drafting";
      meetingId: string;
    }
  | {
      status: "start";
      /** Null until the minutes start, on the first keystroke or press. */
      meetingId: string | null;
      /** A note-taker writes notes only; the author drafts and writes. */
      role: "author" | "note_taker";
      /** Whose minutes a note-taker's notes go into. */
      authorName: string | null;
    }
  | { status: "others"; line: string }
  | {
      status: "ask";
      meetingId: string;
      requested: boolean;
      asking: boolean;
      /** Ask; answers whether it pinged anyone, or throws. */
      ask: () => Promise<{ pinged: boolean }>;
    };

export function useMinutesNotYet(eventId: string): MinutesNotYet {
  const on = useMeetingsOn();
  // Nothing to start, draft or ask for while the chapter is chat only
  // (#8877); a draft of the viewer's own reads under the tabs.
  const chatOnly = useChatOnly();
  const enabled = on && !!eventId && !chatOnly;
  const list = useMeetings({ enabled, eventId, fromList: true });
  const own = list.data?.[0] ?? null;
  const ownDraft = own && own.status === "draft" ? own : null;
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const permissions = usePermissionList();
  const canRecord = can("meetings:record", permissions);
  const ownRead = useMeeting(ownDraft?.id ?? null);
  const draftRead = useMeetingDraft(ownDraft?.id ?? null, {
    enabled: !!ownDraft,
  });
  const noneOfMine = list.isSuccess && !own;
  const taking = useMeetingNoteTaking({
    enabled: enabled && noneOfMine,
    eventId,
  });
  const live = useLiveMeetingRecordings({ enabled: enabled && noneOfMine });
  const request = useMinutesRequest({
    enabled: enabled && noneOfMine,
    eventId,
  });
  const asking = useRequestMinutes();

  if (!enabled) return { status: "hidden" };
  if (list.isPending) {
    return canRecord ? { status: "loading", own: false } : { status: "hidden" };
  }
  // Unknown is not "nobody wrote them": offering a start on a failed read
  // would only meet a 409.
  if (list.isError) return { status: "hidden" };
  if (own && own.status !== "draft") return { status: "hidden" };

  if (ownDraft) {
    // Someone else's minutes listed to this member (an officer who may read
    // them) say who is on them. Whose they are is `created_by`, never
    // whether a name was found: a roster still loading must not hand an
    // officer someone else's start card.
    if (ownDraft.created_by !== viewerId) {
      const about = ownDraft.recording_by ?? ownDraft.created_by;
      const who =
        minutesStateWho(ownDraft, viewerId, names.nameFor) ??
        (about === viewerId ? null : MINUTES_NOT_YET_COPY.someone);
      return {
        status: "others",
        line: minutesDraftStateLabel(
          ownDraft.recording_by ? "recording" : "drafting",
          who,
        ),
      };
    }
    const draft = draftRead.data;
    if (draft?.status === "drafting") {
      return { status: "drafting", meetingId: ownDraft.id };
    }
    // A meeting that can't be read (gone, or no longer theirs) shows no
    // row, rather than a loading one that never ends (#7604: it also held
    // the event page's click-to-content timer open).
    if (!ownRead.data) {
      return ownRead.isError
        ? { status: "hidden" }
        : { status: "loading", own: true };
    }
    const empty = isMeetingContentEmpty(
      readMeetingContent(ownRead.data.content),
    );
    // One with words in it is the event page's own (`useEventMinutes`), which
    // draws it in this row's place as soon as it knows Frapp isn't drafting it.
    return empty
      ? {
          status: "start",
          meetingId: ownDraft.id,
          role: "author",
          authorName: null,
        }
      : { status: "loading", own: true };
  }

  if (taking.isPending || live.isPending) {
    return canRecord ? { status: "loading", own: false } : { status: "hidden" };
  }
  const notes = taking.data?.[0];
  if (notes) {
    return {
      status: "start",
      meetingId: notes.meeting_id,
      role: "note_taker",
      authorName: notes.author_name,
    };
  }
  const liveLine = liveRecordingLine(live.data, eventId, names.nameFor);
  if (liveLine) return { status: "others", line: liveLine };
  const askable = request.data;
  if (askable) {
    return {
      status: "ask",
      meetingId: askable.meeting_id,
      requested: askable.requested,
      asking: asking.isPending,
      ask: async () => {
        const sent = await asking.mutateAsync(askable.meeting_id);
        return { pinged: sent.pinged };
      },
    };
  }
  if (canRecord) {
    return {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
  }
  return { status: "hidden" };
}

/** A press on the start card that failed, and which one, to do it again. */
export type MinutesStartFailure = ActionFailure &
  ({ of: "start" | "draft" } | { of: "note-taker"; userId: string });

/** What the start card draws and does, for one event. */
export interface MinutesStartCard {
  /** The notes as typed, saved as typing rests. */
  notes: string;
  /** "Saving…", "Saved", or the failure, under the box. */
  saveStatus: ReturnType<typeof useNotesAutosave>["status"];
  /** Typing waits to be stored: each app guards leaving with it. */
  unsaved: boolean;
  /** The notes read is still out for minutes already started. */
  loadingNotes: boolean;
  /**
   * Why started minutes' notes couldn't be read, while nothing has read them.
   * The app draws this in place of the box, with `retryNotes`.
   */
  notesError: Error | null;
  retryNotes: () => void;
  change: (text: string) => void;
  /** Draft the minutes is grey until there are notes. */
  canDraft: boolean;
  drafting: boolean;
  draft: () => Promise<void>;
  /**
   * Upload a transcript (#8045 step 5): the transcript goes under
   * what is in the box, after a blank line, and the minutes are drafted from
   * it. A refusal leaves it in the box and says why.
   */
  addTranscript: (transcript: string) => Promise<void>;
  /** Upload a transcript can be pressed: grey on Draft's terms and until the notes load. */
  canAddTranscript: boolean;
  /** The word on a grey Upload a transcript; null while it can be pressed or is held. */
  transcriptUnmet: string | null;
  /** From the pick until the draft request answers. */
  addingTranscript: boolean;
  /** Start the minutes if they aren't, then answer their id for the editor. */
  byHand: () => Promise<string | null>;
  /** The others taking notes, by name. */
  others: string[];
  /** "Only you", "You and Tess Vaughn"; null until started minutes say who. */
  noteTakersLine: string | null;
  canAddNoteTaker: boolean;
  addNoteTaker: (userId: string) => Promise<boolean>;
  /** The member ids already taking notes, so a picker leaves them out. */
  takerIds: string[];
  /** Started minutes' id, once there are some. */
  meetingId: string | null;
  starting: boolean;
  /**
   * What stops Draft the minutes, said on the card: the notes as they stand,
   * or why the last draft came to nothing. The notes stay.
   */
  problem: string | null;
  /** The press that failed, for the error toast. */
  failure: MinutesStartFailure | null;
  /** Does what failed again. */
  retry: () => void;
  clearProblem: () => void;
}

/**
 * The start card's work (R15Meetings, "The same meeting, for whoever takes
 * the minutes"): the notes box, Draft the minutes, Upload a transcript,
 * Own notes only, and
 * the note-takers. The first keystroke, by-hand press or added note-taker
 * starts the minutes (`useStartMinutes`), then carries on. A note-taker
 * someone added writes notes only.
 *
 * Mounted per `meetingId`: the apps key the card by it, so the notes read
 * for started minutes is the box's first text.
 */
export function useMinutesStartCard({
  eventId,
  eventName,
  eventStart,
  meetingId: givenId,
  role,
}: {
  eventId: string;
  eventName: string;
  eventStart: string;
  meetingId: string | null;
  role: "author" | "note_taker";
}): MinutesStartCard {
  const [startedId, setStartedId] = useState<string | null>(null);
  const meetingId = givenId ?? startedId;
  const notesRead = useMeetingNotes(meetingId);
  const draftRead = useMeetingDraft(meetingId, { enabled: role === "author" });
  const meetingRead = useMeeting(role === "author" ? meetingId : null);
  // An uploaded recording, written out, is enough to draft from with no
  // notes typed.
  const recordingRead = useMeetingRecording(meetingId, {
    enabled: role === "author",
  });
  const recordingReady =
    recordingRead.data?.status === "ready" && !!recordingRead.data.transcript;
  const initial = notesRead.data?.mine.notes ?? draftRead.data?.notes ?? "";
  const [seeded, setSeeded] = useState(!givenId);
  const autosave = useNotesAutosave(
    meetingId,
    initial,
    // From the first text on, notes written elsewhere reach the box (#8475).
    seeded ? notesRead.data?.mine.notes : undefined,
  );
  // The box starts empty while started minutes' notes are read, then takes
  // them once, before anything is typed. Either read carries the member's
  // own notes; a read that failed doesn't count. A save replaces the whole
  // text, so until one of them answers there is no box to type in: the card
  // says the notes didn't load (#8740).
  const notesKnown =
    notesRead.isSuccess || (role === "author" && draftRead.isSuccess);
  const notesFailed =
    !seeded &&
    !notesKnown &&
    notesRead.isError &&
    (role !== "author" || draftRead.isError);
  if (!seeded && givenId && notesKnown) {
    setSeeded(true);
    if (!autosave.unsaved) autosave.reset(initial);
  }
  const { start, isPending: starting } = useStartMinutes();
  const requestDraft = useRequestMeetingDraft();
  const addTaker = useAddMeetingNoteTaker();
  const names = useMemberDisplayNames();
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState<MinutesStartFailure | null>(null);
  const [addingTranscript, setAddingTranscript] = useState(false);
  const [startPromise, setStartPromise] = useState<Promise<
    string | null
  > | null>(null);
  // A start that failed isn't tried again on every keystroke: only a press
  // (Draft, Own notes only, Upload a transcript, Add a note-taker)
  // tries again.
  const [startFailed, setStartFailed] = useState(false);
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();

  /** `of` is the press it is for, which Try again repeats. */
  function ensureStarted(
    of: { of: "start" | "draft" } | { of: "note-taker"; userId: string } = {
      of: "start",
    },
  ): Promise<string | null> {
    if (meetingId) return Promise.resolve(meetingId);
    if (startPromise) return startPromise;
    setFailed(null);
    const run = start({
      kind: "event",
      event: { id: eventId, name: eventName },
    })
      .then(async (started) => {
        setStartedId(started.id);
        // What was typed before the minutes existed goes to them now.
        await autosave.flush(started.id);
        return started.id;
      })
      .catch((error: unknown) => {
        setStartPromise(null);
        setStartFailed(true);
        const already =
          error instanceof MinutesStartError && error.alreadyStarted;
        // Someone else started them: read the event's minutes again, as
        // `useStartMinutes` asks, so the slot moves on to whatever this
        // member may see of them.
        if (already) {
          void queryClient.invalidateQueries({
            queryKey: ["meetings", chapterId],
          });
        }
        setFailed({
          ...of,
          line: already
            ? MINUTES_NOT_YET_COPY.alreadyStarted
            : error instanceof MinutesStartError
              ? error.message
              : MINUTES_NOT_YET_COPY.startFailed,
          retry:
            !already &&
            canTryAgain(
              error instanceof MinutesStartError ? error.cause : error,
            ),
        });
        return null;
      });
    setStartPromise(run);
    return run;
  }

  const takers = notesRead.data?.takers ?? [];
  const viewerId = useViewerUserId();
  const others = takers
    .filter((taker) => taker.user_id !== viewerId)
    .map((taker) => names.nameFor(taker.user_id) ?? taker.display_name);
  const draftState = draftRead.data;
  const drafting = draftState?.status === "drafting" || requestDraft.isPending;
  const draftFailure =
    draftState?.status === "failed" && isMeetingDraftFailure(draftState.failure)
      ? (draftState.failure_message ??
        MEETING_DRAFT_FAILURE_COPY[draftState.failure])
      : null;

  // Offered on the terms Draft the minutes is (`canDraft`), once the box
  // holds the notes already saved.
  const canAddTranscript =
    role === "author" &&
    seeded &&
    draftState?.blocked !== "chapter_off" &&
    !drafting &&
    !addingTranscript;

  async function draftFrom(typed: string): Promise<void> {
    const text = typed.trim();
    if (!text && !recordingReady) {
      setProblem(MEETING_NOTES_COPY.empty);
      return;
    }
    if (text.length > MEETING_NOTES_MAX_LENGTH) {
      setProblem(
        MEETING_NOTES_COPY.tooLong(MEETING_NOTES_MAX_LENGTH, text.length),
      );
      return;
    }
    setProblem(null);
    setFailed(null);
    const id = await ensureStarted({ of: "draft" });
    if (!id) return;
    if (!(await autosave.flush(id))) return;
    const fresh = (await meetingRead.refetch()).data;
    if (!fresh) {
      setFailed({
        of: "draft",
        line: MEETING_NOTES_COPY.startFailed,
        retry: true,
      });
      return;
    }
    try {
      await requestDraft.mutateAsync({
        id,
        body: {
          expected_updated_at: fresh.updated_at,
          meeting_date: meetingLocalDay(eventStart),
        },
      });
    } catch (error) {
      setFailed({
        of: "draft",
        ...actionFailure(error, meetingDraftRefusal(error)),
      });
    }
  }

  async function addNoteTaker(userId: string): Promise<boolean> {
    setFailed(null);
    const id = await ensureStarted({ of: "note-taker", userId });
    if (!id) return false;
    try {
      await addTaker.mutateAsync({ id, userId });
      return true;
    } catch (error) {
      setFailed({
        of: "note-taker",
        userId,
        ...actionFailure(
          error,
          failureLine(error, MINUTES_NOT_YET_COPY.addNoteTakerFailed),
        ),
      });
      return false;
    }
  }

  return {
    notes: autosave.text,
    saveStatus: autosave.status,
    unsaved: autosave.unsaved,
    loadingNotes: !seeded && !notesFailed,
    notesError: notesFailed ? notesRead.error : null,
    retryNotes: () => {
      void notesRead.refetch();
      if (role === "author") void draftRead.refetch();
    },
    change: (text) => {
      autosave.change(text);
      if (!meetingId && !startFailed && text.trim()) void ensureStarted();
    },
    canDraft:
      role === "author" &&
      (autosave.text.trim().length > 0 || recordingReady) &&
      draftState?.blocked !== "chapter_off" &&
      !drafting,
    drafting,
    draft: () => draftFrom(autosave.text),
    canAddTranscript,
    transcriptUnmet: notesFailed
      ? MINUTES_NOT_YET_COPY.notesNotLoaded
      : draftState?.blocked === "chapter_off"
        ? MEETING_DRAFT_OFF_WORD
        : null,
    addingTranscript,
    addTranscript: async (transcript) => {
      // Built on the notes the box holds: before they are read it would
      // write the transcript over them.
      if (!canAddTranscript) return;
      const notes = notesWithTranscript(autosave.text, transcript);
      if (notes.length > MEETING_NOTES_MAX_LENGTH) {
        setProblem(
          MEETING_NOTES_COPY.tooLong(MEETING_NOTES_MAX_LENGTH, notes.length),
        );
        return;
      }
      setProblem(null);
      setAddingTranscript(true);
      try {
        autosave.change(notes);
        await draftFrom(notes);
      } finally {
        setAddingTranscript(false);
      }
    },
    byHand: async () => {
      const id = await ensureStarted();
      if (id) await autosave.flush(id);
      return id;
    },
    others,
    noteTakersLine:
      givenId && !notesRead.data
        ? null
        : MINUTES_NOT_YET_COPY.noteTakersLine(others),
    canAddNoteTaker: role === "author" && (notesRead.data?.can_add ?? !givenId),
    addNoteTaker,
    takerIds: takers.map((taker) => taker.user_id),
    meetingId,
    starting,
    problem: problem ?? draftFailure,
    failure: failed,
    retry: () => {
      if (failed?.of === "note-taker") void addNoteTaker(failed.userId);
      else if (failed?.of === "draft") void draftFrom(autosave.text);
      else void ensureStarted();
    },
    clearProblem: () => {
      setProblem(null);
      setFailed(null);
    },
  };
}
