"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import { formatClockShort } from "@repo/formatting";
import {
  BLANK_MINUTES_ROW,
  MEETING_COPY,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  MINUTES_AUTOSAVE_MS,
  cleanMeetingContent,
  minutesEditDraftOf,
  sameMinutesDraft,
  type MeetingContent,
  type MinutesEditDraft,
} from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import {
  useKeptDraftKeys,
  useKeptFormDraft,
  writeKeptDraft,
} from "./kept-drafts";
import type { MinutesOpening } from "./resources-minutes";
import {
  actionFailure,
  useSaveFailure,
  type FailureToasts,
} from "./use-failure-line";
import { useViewerUserId } from "./use-user";
import {
  useLinkMeetingEvent,
  useMeeting,
  usePostMeeting,
  useUnlinkMeetingEvent,
  useUpdateMeeting,
  type LinkMeetingEventBody,
  type MeetingMinutes,
  type UpdateMeetingBody,
} from "./use-meetings";

/**
 * The one-page minutes editor's state (cutover 3B6, #7288; R15Meetings,
 * "Writing minutes by hand" and "Editing a posted set"), shared by web
 * (`apps/web/frapp/minutes/minutes-editor.tsx`) and the phone
 * (`apps/mobile/frapp/minutes/minutes-editor.tsx`) so the two save, post and
 * refuse a stale save the same way.
 *
 * - A draft saves itself once typing rests (`MINUTES_AUTOSAVE_MS`) and says
 *   when it last saved; Post saves first and a failure keeps every word.
 * - Posted minutes keep Cancel and Save: an edit there changes what members
 *   already read.
 * - Post asks for the tasks (`create_tasks`): each action item that names
 *   someone becomes a task as the minutes post (#6449, #7289).
 * - Every save names the version it was read from. A refusal
 *   (`meeting.stale`) keeps the typing on screen and sets `stale`, so the
 *   page says someone else saved and offers Load their version
 *   (`spec/behavior/meetings.md`). So do their words arriving under typing,
 *   before any save.
 * - Leaving loses nothing: words a draft's own save can't store (`unsent`) are
 *   kept as every form's are (`kept-drafts.ts`), and come back over the version
 *   they were typed on, so a save never goes over someone else's newer words.
 */

export type MinutesEditorFailure = ActionFailure & {
  kind: "save" | "post" | "load";
};

export interface MinutesEditor {
  meeting: MeetingMinutes;
  isDraft: boolean;
  draft: MinutesEditDraft;
  /** Typed and not yet stored. */
  dirty: boolean;
  /**
   * Typed, and only this device has it: a change to posted minutes, or a
   * draft someone else saved over. Leaving keeps it; Cancel and the X let it
   * go, so they ask first.
   */
  unsent: boolean;
  /** Posted minutes opened with words kept from before in them. `revert` lets them go. */
  restored: boolean;
  /** Someone else saved since this page read them. */
  stale: boolean;
  saving: boolean;
  posting: boolean;
  /** When the last save landed in this visit, for "Saved at 9:41 PM". */
  savedAt: Date | null;
  /** The last save, post or reload that failed, for the page to say so. */
  failure: MinutesEditorFailure | null;
  /** Change the words; a draft saves itself once typing rests. */
  edit: (patch: Partial<MeetingContent>) => void;
  /** Add a blank row to a list, at its foot. */
  addRow: (list: "decisions" | "action_items" | "tabled") => void;
  /** Store what is on screen; the stored minutes, or null when it didn't land. */
  save: () => Promise<MeetingMinutes | null>;
  /**
   * Save, then post. True once posted. The To tell items go out as messages
   * too (#7531): every page that posts shows them first.
   */
  post: () => Promise<boolean>;
  /** Let go of what is typed: the words as stored, and nothing kept. */
  revert: () => void;
  /** Read the stored version again and show it, dropping the typing. */
  loadTheirs: () => Promise<boolean>;
  /**
   * Store a new kind of meeting at once (Edit details, #7897), on the
   * version this page holds, keeping the words typed meanwhile. True once
   * it landed; a refusal as stale sets `stale`.
   */
  saveType: (next: {
    meeting_type: MinutesEditDraft["meeting_type"];
    other_label: string;
  }) => Promise<boolean>;
  clearFailure: () => void;
  /**
   * Store who a draft adds past its folder (`readers_added`, #7891) at once,
   * on the version this page holds, keeping the words typed meanwhile. True
   * once it landed; a refusal as stale sets `stale` and answers false. Any
   * other refusal is thrown for the Readers list to say, and leaves the
   * words' save state alone: the words weren't what failed. Posted minutes
   * change their Documents row instead (`useMinutesReadersPicker`).
   */
  saveReaders: (list: string[] | null) => Promise<boolean>;
  /**
   * Link these minutes to a meeting, and Undo it (#8302), keeping the words
   * typed meanwhile. The answer is the minutes as stored; a refusal is
   * thrown for `useLinkMinutes` to word.
   */
  linkEvent: (body: LinkMeetingEventBody) => Promise<MeetingMinutes>;
  unlinkEvent: () => Promise<MeetingMinutes>;
}

/**
 * Where the minutes' last save stands, the same words wherever a draft is
 * on screen (the minutes' own page, and the event's): "Saving…", "Not saved"
 * once a save failed or was beaten, "Saved at 9:41 PM", or nothing yet.
 */
export function minutesSaveLine(
  editor: Pick<MinutesEditor, "saving" | "stale" | "failure" | "savedAt">,
): string | null {
  if (editor.saving) return MINUTES_PAGE_EDITOR_COPY.saving;
  if (editor.stale || editor.failure?.kind === "save") {
    return MINUTES_PAGE_EDITOR_COPY.notSaved;
  }
  return editor.savedAt
    ? MINUTES_PAGE_EDITOR_COPY.savedAt(formatClockShort(editor.savedAt))
    : null;
}

export type MinutesEditorRead =
  | { status: "loading" }
  | { status: "gone" }
  /**
   * Minutes this member may read but not change (`can_edit` false), opened
   * by their address: the page says so rather than offering a form the
   * server would refuse (`meetings.md` § Permissions).
   */
  | {
      status: "readOnly";
      meeting: MeetingMinutes;
      /**
       * Where the viewer's own draft reads instead, while the chapter is chat
       * only (#8877): its event's page, or its own.
       */
      opens: MinutesOpening | null;
    }
  | { status: "error"; error: unknown; retrying: boolean; retry: () => void }
  | ({ status: "ready" } & MinutesEditor);

/**
 * The minutes without the Tabled rows their meeting's agenda keeps there
 * (`withAgendaTabled`): those change with the meeting, not by anyone's save.
 */
function ownWords(draft: MinutesEditDraft): MinutesEditDraft {
  return {
    ...draft,
    content: {
      ...draft.content,
      tabled: draft.content.tabled.filter((row) => !row.agenda_item_id),
    },
  };
}

/**
 * What was typed over `read`, put over `stored` in its place: the kind of
 * meeting and the Tabled rows its agenda keeps there are `stored`'s. `null`
 * when someone changed the words in between.
 */
function typedOver(
  typed: MinutesEditDraft,
  read: MinutesEditDraft,
  stored: MinutesEditDraft,
): MinutesEditDraft | null {
  const type = {
    meeting_type: stored.meeting_type,
    other_label: stored.other_label,
  };
  if (!sameMinutesDraft(ownWords({ ...read, ...type }), ownWords(stored))) {
    return null;
  }
  return {
    ...typed,
    ...type,
    content: {
      ...typed.content,
      tabled: [
        ...ownWords(typed).content.tabled,
        ...stored.content.tabled.filter((row) => row.agenda_item_id),
      ],
    },
  };
}

/** Words left unsent: what was typed, and the version it was typed over. */
type LeftWords = {
  draft: MinutesEditDraft;
  base: MinutesEditDraft;
  readAt: string;
};

/** The minutes by id, and the editor over them once they are read. */
export function useMinutesEditor(meetingId: string): MinutesEditorRead {
  const read = useMeeting(meetingId);
  const chatOnly = useChatOnly();
  const viewerId = useViewerUserId();
  const editable = read.data?.can_edit ? read.data : null;
  const editor = useMinutesEditorOver(editable, () => read.refetch());
  // Minutes deleted since they were read are still in hand. Typing that isn't
  // stored stays on screen.
  if (statusOf(read.error) === 404 && !editor?.dirty) return { status: "gone" };
  if (read.data && !read.data.can_edit) {
    const meeting = read.data;
    const ownDraft =
      chatOnly && meeting.status === "draft" && meeting.created_by === viewerId;
    return {
      status: "readOnly",
      meeting,
      opens: !ownDraft
        ? null
        : meeting.event_id
          ? { kind: "event", eventId: meeting.event_id, meetingId }
          : { kind: "meeting", meetingId },
    };
  }
  if (editor) return { status: "ready", ...editor };
  if (read.isError) {
    return {
      status: "error",
      error: read.error,
      retrying: read.isFetching,
      retry: () => void read.refetch(),
    };
  }
  return { status: "loading" };
}

/**
 * The editor over minutes already read. Exported for a page that has them
 * in hand; null until they are.
 */
export function useMinutesEditorOver(
  meeting: MeetingMinutes | null,
  reload: () => Promise<{ data?: MeetingMinutes | undefined }>,
): MinutesEditor | null {
  const update = useUpdateMeeting();
  const postMutation = usePostMeeting();
  const linkMutation = useLinkMeetingEvent();
  const unlinkMutation = useUnlinkMeetingEvent();
  const [base, setBase] = useState<MinutesEditDraft | null>(null);
  const [draft, setDraft] = useState<MinutesEditDraft | null>(null);
  // The version `base` was read from. Every save and post names it.
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [posting, setPosting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const { failure, here, clear, say } = useSaveFailure<MinutesEditorFailure>(
    "minutes-editor: not saved",
    meeting?.id,
  );

  const dirty = !!draft && !!base && !sameMinutesDraft(draft, base);
  const isDraft = meeting?.status === "draft";
  const unsent = dirty && (!isDraft || stale);
  const form = meeting ? `minutes:${meeting.id}` : null;
  const keptKey = useKeptDraftKeys().draft(form ?? "");
  const kept = useKeptFormDraft<LeftWords | null>(
    form,
    draft !== null,
    unsent && loadedAt ? { draft, base: base!, readAt: loadedAt } : null,
  );

  // The minutes are here: start from them, or from the words left in them.
  if (meeting && (!base || !draft || !loadedAt)) {
    const fresh = minutesEditDraftOf(meeting);
    const left = kept.take();
    const typed = left ? typedOver(left.draft, left.base, fresh) : fresh;
    if (left && !typed) {
      // Someone saved other words meanwhile: theirs stay as they are.
      setBase(left.base);
      setDraft(left.draft);
      setLoadedAt(left.readAt);
      setStale(Date.parse(meeting.updated_at) > Date.parse(left.readAt));
    } else {
      setBase(fresh);
      setDraft(typed);
      setLoadedAt(meeting.updated_at);
    }
  }

  // The latest of each, for saves that finish after more typing.
  const draftRef = useRef(draft);
  const baseRef = useRef(base);
  const loadedAtRef = useRef(loadedAt);
  useLayoutEffect(() => {
    draftRef.current = draft;
    baseRef.current = base;
    loadedAtRef.current = loadedAt;
  });
  // One save at a time, so two never race on one version.
  const inFlight = useRef<Promise<MeetingMinutes | null> | null>(null);
  const meetingRef = useRef(meeting);
  useLayoutEffect(() => {
    meetingRef.current = meeting;
  });

  /** Show `next` as stored. Render-safe: the refs follow in layout. */
  function show(next: MeetingMinutes) {
    const fresh = minutesEditDraftOf(next);
    setBase(fresh);
    setDraft(fresh);
    setLoadedAt(next.updated_at);
    setStale(false);
  }

  /** The same from a handler, which may save again before the next render. */
  function adopt(next: MeetingMinutes) {
    baseRef.current = minutesEditDraftOf(next);
    loadedAtRef.current = next.updated_at;
    show(next);
  }

  // A newer version arrived. With nothing typed, show it. Typing stays on
  // screen: over the same words it goes on from there, and over words someone
  // else changed it is stale, which is said now and not at the next save.
  if (
    meeting &&
    draft &&
    base &&
    loadedAt &&
    Date.parse(meeting.updated_at) > Date.parse(loadedAt) &&
    !posting &&
    !saving
  ) {
    if (!dirty) show(meeting);
    else if (!stale) {
      const fresh = minutesEditDraftOf(meeting);
      const typed = typedOver(draft, base, fresh);
      if (typed) {
        setBase(fresh);
        setDraft(typed);
        setLoadedAt(meeting.updated_at);
      } else setStale(true);
    }
  }

  /** A save someone else's beat is the page's to say, while it is here. */
  function refused(kind: MinutesEditorFailure["kind"], error: unknown) {
    const beaten = codeOf(error) === "meeting.stale";
    if (beaten && here.current) return setStale(true);
    say(
      {
        kind,
        ...(beaten
          ? { line: MINUTES_EDITOR_COPY.saveBeaten, retry: false }
          : actionFailure(error, failureLine(error, FAILURE_TITLES[kind]))),
      },
      kind === "save" ? () => void save() : undefined,
    );
  }

  /** Keeps what isn't stored for the next time the minutes open. */
  function keepWords() {
    const typed = draftRef.current;
    const stored = baseRef.current;
    if (!typed || !stored || sameMinutesDraft(typed, stored)) return;
    writeKeptDraft(keptKey, {
      draft: typed,
      base: stored,
      readAt: loadedAtRef.current!,
    } satisfies LeftWords);
  }

  async function save(): Promise<MeetingMinutes | null> {
    while (inFlight.current) await inFlight.current;
    const current = meetingRef.current;
    const sent = draftRef.current;
    const sentBase = baseRef.current;
    if (!current || !sent || !sentBase || !loadedAtRef.current) return null;
    if (sameMinutesDraft(sent, sentBase)) {
      return { ...current, updated_at: loadedAtRef.current };
    }
    const run = (async () => {
      setSaving(true);
      kept.hold();
      const otherLabel = sent.other_label.trim();
      try {
        const saved = await update.mutateAsync({
          id: current.id,
          body: {
            expected_updated_at: loadedAtRef.current!,
            meeting_type: sent.meeting_type,
            other_label:
              sent.meeting_type === "other" && otherLabel ? otherLabel : null,
            content: cleanMeetingContent(sent.content),
          },
        });
        const stored = minutesEditDraftOf(saved);
        baseRef.current = stored;
        loadedAtRef.current = saved.updated_at;
        kept.drop();
        if (!here.current && !sameMinutesDraft(draftRef.current!, sent)) {
          keepWords();
        }
        // The screen keeps what is typed, untrimmed and with rows still being
        // filled in; it counts as saved because it stores the same.
        setBase(stored);
        setLoadedAt(saved.updated_at);
        setSavedAt(new Date());
        clear();
        return saved;
      } catch (error) {
        kept.release();
        refused("save", error);
        return null;
      } finally {
        setSaving(false);
      }
    })();
    inFlight.current = run;
    try {
      return await run;
    } finally {
      if (inFlight.current === run) inFlight.current = null;
    }
  }

  // A draft saves itself once typing rests. A failed save waits for the
  // next keystroke rather than retrying on its own.
  const autosaves = isDraft && !posting && !stale && dirty && !failure;
  useEffect(() => {
    if (!autosaves) return;
    const timer = setTimeout(() => void save(), MINUTES_AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // `save` reads the latest draft through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosaves, draft]);

  // Leaving within the pause before an autosave sends what waits.
  const flushOnLeave = useRef(() => {});
  useEffect(() => {
    flushOnLeave.current = () => {
      if (
        meetingRef.current?.status === "draft" &&
        !stale &&
        draftRef.current &&
        baseRef.current &&
        !sameMinutesDraft(draftRef.current, baseRef.current)
      ) {
        void save().then((saved) => {
          // The page that would say so is gone, so the words wait for the next.
          if (!saved) keepWords();
        });
      }
    };
  });
  useEffect(() => () => flushOnLeave.current(), []);

  if (!meeting || !draft) return null;

  return {
    meeting,
    isDraft,
    draft,
    dirty,
    unsent,
    // A draft saves the words it came back with by itself.
    restored: kept.restored && !isDraft,
    stale,
    saving,
    posting,
    savedAt,
    failure,
    edit: (patch) => {
      // Typing again is the next try: a failed save or post stops autosave
      // only until the words change, so nothing typed after it is stranded.
      clear();
      setDraft((current) =>
        current
          ? { ...current, content: { ...current.content, ...patch } }
          : current,
      );
    },
    addRow: (list) =>
      setDraft((current) => {
        if (!current) return current;
        const content = current.content;
        const row =
          list === "decisions"
            ? {
                decisions: [...content.decisions, BLANK_MINUTES_ROW.decision()],
              }
            : list === "action_items"
              ? {
                  action_items: [
                    ...content.action_items,
                    BLANK_MINUTES_ROW.actionItem(),
                  ],
                }
              : { tabled: [...content.tabled, BLANK_MINUTES_ROW.tabled()] };
        return { ...current, content: { ...content, ...row } };
      }),
    save,
    post: async () => {
      setPosting(true);
      clear();
      try {
        const expected = dirtyNow()
          ? (await save())?.updated_at
          : loadedAtRef.current;
        if (!expected) return false;
        // Posting makes the named action items tasks (#6449; R7Draft: "Lines
        // with a name become tasks when it posts"), and sends the ones under
        // To tell first (#7531).
        const posted = await postMutation.mutateAsync({
          id: meeting.id,
          expectedUpdatedAt: expected,
          createTasks: true,
          sendMessages: true,
        });
        adopt(posted);
        return true;
      } catch (error) {
        refused("post", error);
        return false;
      } finally {
        setPosting(false);
      }
    },
    revert: () => {
      if (baseRef.current) {
        // Now, not at the next render: a page left at once sends nothing.
        draftRef.current = baseRef.current;
        setDraft(baseRef.current);
      }
      kept.discard();
      clear();
    },
    loadTheirs: async () => {
      try {
        const fresh = (await reload()).data;
        if (!fresh) throw new Error("not loaded");
        adopt(fresh);
        kept.discard();
        clear();
        return true;
      } catch (error) {
        refused("load", error);
        return false;
      }
    },
    clearFailure: clear,
    saveType: async (next) => {
      const otherLabel = next.other_label.trim();
      const typeOnly = {
        meeting_type: next.meeting_type,
        other_label: next.meeting_type === "other" ? next.other_label : "",
      };
      return saveAside(
        {
          meeting_type: next.meeting_type,
          other_label:
            next.meeting_type === "other" && otherLabel ? otherLabel : null,
        },
        () => {
          // Both refs at once: a save waiting on this one resumes before
          // React renders, and must read the new kind on both sides.
          if (baseRef.current) {
            baseRef.current = { ...baseRef.current, ...typeOnly };
          }
          if (draftRef.current) {
            draftRef.current = { ...draftRef.current, ...typeOnly };
          }
          setBase((stored) => (stored ? { ...stored, ...typeOnly } : stored));
          setDraft((typed) => (typed ? { ...typed, ...typeOnly } : typed));
        },
      );
    },
    saveReaders: (list) =>
      saveAside({ readers_added: list }, undefined, { throwFailure: true }),
    linkEvent: (body) =>
      relink(() => linkMutation.mutateAsync({ id: meeting.id, body })),
    unlinkEvent: () => relink(() => unlinkMutation.mutateAsync(meeting.id)),
  };

  /**
   * A change of the minutes' meeting. The server makes it on whatever is
   * stored, not on the version this page holds, so the answer is taken as
   * this page's version under typing only when its words are the ones this
   * page read: otherwise someone saved in between, and the next save is
   * refused as stale and says so.
   */
  async function relink(
    send: () => Promise<MeetingMinutes>,
  ): Promise<MeetingMinutes> {
    while (inFlight.current) await inFlight.current;
    const run = send();
    // Held as a save is: an autosave waits for it, whether it lands or not.
    const held = run.catch(() => null);
    inFlight.current = held;
    try {
      const saved = await run;
      const stored = minutesEditDraftOf(saved);
      const read = baseRef.current;
      const typed = draftRef.current;
      if (!dirtyNow()) {
        adopt(saved);
      } else if (read && typed && typedOver(typed, read, stored)) {
        baseRef.current = stored;
        loadedAtRef.current = saved.updated_at;
        draftRef.current = typedOver(typed, read, stored);
        setBase(stored);
        setDraft((now) => now && typedOver(now, read, stored));
        setLoadedAt(saved.updated_at);
      }
      return saved;
    } finally {
      if (inFlight.current === held) inFlight.current = null;
    }
  }

  /**
   * A save of something beside the words (the kind of meeting, the
   * readers), on the version this page holds. Held as a save is, so an
   * autosave that starts meanwhile waits for it and goes out on the version
   * it lands on; the typing on screen stays.
   */
  async function saveAside(
    body: Omit<UpdateMeetingBody, "expected_updated_at">,
    landed?: () => void,
    { throwFailure = false }: { throwFailure?: boolean } = {},
  ): Promise<boolean> {
    while (inFlight.current) await inFlight.current;
    const current = meetingRef.current;
    const expected = loadedAtRef.current;
    if (!current || !expected) return false;
    let thrown: { error: unknown } | null = null;
    const run = (async (): Promise<MeetingMinutes | null> => {
      try {
        const saved = await update.mutateAsync({
          id: current.id,
          body: { expected_updated_at: expected, ...body },
        });
        loadedAtRef.current = saved.updated_at;
        landed?.();
        setLoadedAt(saved.updated_at);
        return saved;
      } catch (error) {
        if (throwFailure && codeOf(error) !== "meeting.stale") {
          thrown = { error };
        } else refused("save", error);
        return null;
      }
    })();
    inFlight.current = run;
    try {
      const saved = await run;
      if (thrown) throw (thrown as { error: unknown }).error;
      return saved !== null;
    } finally {
      if (inFlight.current === run) inFlight.current = null;
    }
  }

  function dirtyNow(): boolean {
    return (
      !!draftRef.current &&
      !!baseRef.current &&
      !sameMinutesDraft(draftRef.current, baseRef.current)
    );
  }
}

const FAILURE_TITLES: Record<MinutesEditorFailure["kind"], string> = {
  save: MINUTES_EDITOR_COPY.saveFailedTitle,
  post: MEETING_COPY.postFailed,
  load: MINUTES_EDITOR_COPY.loadFailed,
};

/**
 * Each failure the editor reports, said once with its reason in the app's
 * toast: in the editor, and on an event's page that holds a draft (3B7). The
 * words stay on screen, and a failed save stays set, so the page reads Not
 * saved until the next keystroke.
 */
export function useMinutesFailureToast(
  errorToast: FailureToasts["errorToast"],
  editor: Pick<MinutesEditor, "failure" | "clearFailure"> | null,
) {
  const failure = editor?.failure ?? null;
  const latest = useRef({ errorToast, clearFailure: editor?.clearFailure });
  useLayoutEffect(() => {
    latest.current = { errorToast, clearFailure: editor?.clearFailure };
  });
  useEffect(() => {
    if (!failure) return;
    latest.current.errorToast({
      line: failure.line,
      track: "minutes-editor: toast line",
    });
    if (failure.kind !== "save") latest.current.clearFailure?.();
  }, [failure]);
}
