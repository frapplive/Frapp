import { useCallback, useRef, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_CONTACT_KIND_LABELS,
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_LOOKBACK_DAYS,
  formatRushPastDay,
  isRushWorkOpen,
  showAllLabel,
  shiftRushDayKey,
} from "@repo/validation";
import {
  dropKeptDraft,
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
  writeKeptDraft,
} from "./kept-drafts";
import { rushTodayKey } from "./rush-dates";
import { useRushInvite } from "./rush-invite";
import { useRushMarks } from "./rush-marks";
import { rushNotesMode, type RushPipelineAccess } from "./rush-pipeline";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushProspectHead,
  rushProspectHistory,
  type RushHistoryItem,
} from "./rush-prospect";
import {
  rushProspectActions,
  rushProspectIsMember,
  type RushProspectAction,
  type RushProspectActionKind,
} from "./rush-prospect-actions";
import type { RushProspectSideProps } from "./rush-prospect-side";
import {
  rushMemberOptions,
  type RushWriteFailed,
  type RushWriteSays,
} from "./rush-work";
import { useCandidateForm } from "./use-interest-form";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import {
  useAddRushNote,
  useDeleteRushNote,
  useEditRushNote,
  useLogRushContact,
  useRushContacts,
  useRushNotes,
  type RushContactKind,
  type RushNote,
  type RushPipelineCandidate,
  type RushStage,
} from "./use-rush-pipeline";
import { useViewerUserId } from "./use-user";

/**
 * A prospect's page (R14Prospect, #6457 steps 3G3 to 3G8) without its
 * drawing: the reads, writes, drafts and rules web's prospect pane
 * (`apps/web/frapp/recruitment/prospect-pane.tsx`) and the phone's prospect
 * screen (`apps/mobile/frapp/recruitment/prospect-screen.tsx`,
 * `log-contact-sheet.tsx`) share, so both behave alike. Each app keeps only
 * its rendering, and passes in how it says a refused write (`failed`).
 */

/** What a page's writes work from, on both apps. */
export type RushProspectBodyProps = {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  access: RushPipelineAccess;
  /** YYYY-MM-DD on this device. */
  today: string;
  viewerId: string | null;
  viewerName: string | null;
  /** Why a paid write is held, or null when writes are open. */
  hold: string | null;
};

/** A note's props, on both apps (each adds the face it draws). */
export type RushNoteLineProps = {
  note: RushNote;
  candidateId: string;
  mine: boolean;
  /** `rush:notes`. */
  canWrite: boolean;
  canManage: boolean;
  writable: boolean;
};

/**
 * The viewer, the chapter's members (viewer first), the viewer's name, and
 * the roster those came from.
 */
function useRushProspectViewer() {
  const viewerId = useViewerUserId();
  const roster = useChapterRoster();
  const members = rushMemberOptions(roster.data, viewerId);
  const viewerName =
    members.find((member) => member.user_id === viewerId)?.display_name ?? null;
  return { viewerId, members, viewerName, roster: roster.data };
}

/** The header's main button, before an app draws it. */
type RushProspectMain<Icon> = {
  kind: RushProspectActionKind;
  label: string;
  track: string;
  icon: Icon;
  /**
   * A mark is on its way, so a double press doesn't also take the button
   * that follows it, or the invite is reading what to fill in.
   */
  pending: boolean;
  /** Why it is greyed (a paid write is held), or `null`. */
  unmet: string | null;
  onSelect: () => void;
};

/** How long after a press on the main button a second tap is the same one. */
const DOUBLE_TAP_MS = 600;

/**
 * Whether a press on the button now labelled `label` counts. The main button
 * turns into the next one the moment it is pressed, so the second tap of a
 * double tap would land on that: Mark bid given, then Mark joined.
 */
function useOncePerTap(): (label: string) => boolean {
  const last = useRef<{ label: string; at: number } | null>(null);
  return useCallback((label) => {
    const now = Date.now();
    const before = last.current;
    if (before && before.label !== label && now - before.at < DOUBLE_TAP_MS) {
      return false;
    }
    last.current = { label, at: now };
    return true;
  }, []);
}

/**
 * A prospect's page above its drawing, on both apps: who they are
 * (`rushProspectHead`), its main button and "..." rows
 * (`rushProspectActions`), each with the app's symbol for its kind, and the
 * invite the page opens (`useRushInvite`). `sideProps` and `bodyProps` are
 * what the details and the rest of the page are drawn from.
 */
export function useRushProspectPage<Icon>({
  candidate,
  stages,
  tags,
  access,
  today,
  hold,
  onMove,
  says,
  icons,
}: Pick<
  RushProspectSideProps,
  "candidate" | "stages" | "tags" | "access" | "onMove"
> & {
  /** `YYYY-MM-DD` on this device. */
  today: string;
  /** Why a paid write is held, or `null` when writes are open. */
  hold: string | null;
  /** How the app says a mark (`useRushMarks`). */
  says: RushWriteSays;
  icons: Record<RushProspectActionKind, Icon>;
}) {
  const writable = hold === null;
  const { viewerId, members, viewerName, roster } = useRushProspectViewer();
  const actions = rushProspectActions({
    candidate,
    stages,
    access,
    viewerId,
    isMember: rushProspectIsMember(candidate, roster),
    writable,
  });
  const marks = useRushMarks({ stages, access, says });
  const invite = useRushInvite(candidate, {
    offered: [actions.main, ...actions.more].some(
      (action) => action?.kind === "invite",
    ),
  });
  // Its read is shared with the details' sign-up form.
  const form = useCandidateForm(candidate.id);
  const once = useOncePerTap();
  const run = ({ kind, stages: into }: RushProspectAction<RushStage>) => {
    switch (kind) {
      case "invite":
        return invite.start();
      case "close":
      case "reopen":
      case "move":
        return onMove(candidate, into);
      default:
        return marks.mark(kind, candidate);
    }
  };
  const main: RushProspectMain<Icon> | null = actions.main && {
    kind: actions.main.kind,
    label: actions.main.label,
    track: actions.main.track,
    icon: icons[actions.main.kind],
    pending: marks.pending || invite.pending,
    unmet: hold,
    onSelect: () => {
      const action = actions.main;
      if (action && once(action.label)) run(action);
    },
  };
  const sideProps: RushProspectSideProps = {
    candidate,
    stages,
    tags,
    access,
    viewerId,
    members,
    writable,
    onMove,
  };
  const bodyProps: RushProspectBodyProps = {
    candidate,
    stages,
    access,
    today,
    viewerId,
    viewerName,
    hold,
  };
  return {
    name: candidate.display_name,
    head: rushProspectHead({
      candidate,
      stages,
      viewResults: access.viewResults,
      classYear: form.data?.class_year ?? null,
      viewerId,
      today,
    }),
    main,
    more: actions.more.map((action) => ({
      label: action.label,
      track: action.track,
      icon: icons[action.kind],
      onSelect: () => run(action),
    })),
    /** Drawn as the app's own invite, while `open`. */
    invite: {
      open: invite.open,
      close: invite.close,
      prospect: invite.prospect,
    },
    sideProps,
    bodyProps,
  };
}

/**
 * What a page may write. Every write keeps today's gates: the role's key
 * (`access`), and a paid write that is open (`hold`). Under a hold the writes
 * give way to that one line (`holdLine`).
 */
export function rushProspectGates({
  candidate,
  access,
  viewerId,
  hold,
}: Pick<RushProspectBodyProps, "candidate" | "access" | "viewerId" | "hold">) {
  const writable = hold === null;
  const self = viewerId !== null && candidate.user_id === viewerId;
  const mode = rushNotesMode(access, candidate.user_id, viewerId);
  const canWork = access.add && !self;
  const canWrite = !!mode?.write;
  // Nothing is left to do once they joined or were closed; notes stay.
  const work = writable && canWork && isRushWorkOpen(candidate);
  return {
    writable,
    readNotes: !!mode?.read,
    /** The role writes notes it can't read. */
    notesHidden: !!mode && !mode.read && mode.write,
    holdLine: !writable && (canWork || canWrite) ? hold : null,
    logContact: work,
    /** Set, change and clear their follow-up. */
    followUp: work,
    composer: writable && canWrite,
  };
}

/** The members' faces a page's notes wear. */
export type RushProspectFaces = ReturnType<typeof useMemberDisplayNames>;

/** One of a page's lists. A read that fails with one in hand keeps it. */
export type RushRecordRead<T> =
  | { status: "pending" }
  | { status: "error"; error: unknown; retry: () => void }
  | { status: "ready"; items: T[] };

function readOf<D, T>(
  query: UseQueryResult<D>,
  itemsOf: (data: D) => T[],
): RushRecordRead<T> {
  if (query.data !== undefined)
    return { status: "ready", items: itemsOf(query.data) };
  return query.isError
    ? {
        status: "error",
        error: query.error,
        retry: () => void query.refetch(),
      }
    : { status: "pending" };
}

/**
 * What members wrote about them, oldest first, so the newest is by the field
 * that writes the next, and `null` for a role that can't read it; and what has
 * happened, newest first. Neither waits for the other.
 */
export function useRushProspectRecord({
  candidate,
  readNotes,
  viewerId,
  today,
}: {
  candidate: RushPipelineCandidate;
  readNotes: boolean;
  viewerId: string | null;
  today: string;
}): {
  notes: RushRecordRead<RushNote> | null;
  history: RushRecordRead<RushHistoryItem>;
  faces: RushProspectFaces;
} {
  const contacts = useRushContacts(candidate.id);
  const notes = useRushNotes(candidate.id, { enabled: readNotes });
  const form = useCandidateForm(candidate.id);
  const faces = useMemberDisplayNames();

  return {
    notes: readNotes
      ? readOf(notes, (written) =>
          [...written].sort((a, b) => a.created_at.localeCompare(b.created_at)),
        )
      : null,
    history: readOf(contacts, (logged) =>
      rushProspectHistory({
        candidate,
        contacts: logged,
        sourceLabel: form.data?.source_label ?? null,
        viewerId,
        today,
      }),
    ),
    faces,
  };
}

/** How much of a long record shows until the rest is asked for. */
const RECORD_SHOWN = 5;

const heldBack = (count: number, shown: number) =>
  count > shown + 1 ? count - shown : 0;

/**
 * The newest of a list, and what shows all of it: `null` when it does, or when
 * it would only be hiding one. How many are held back is settled as it opens,
 * so one that arrives never takes away one on screen, with an edit in it.
 */
export function useRushNewest<T>(
  items: readonly T[],
  /** Which end of the list the newest is at. */
  newest: "first" | "last",
  {
    shown = RECORD_SHOWN,
    opened = "",
  }: {
    shown?: number;
    /** Another list opened in the same place is another string. */
    opened?: string;
  } = {},
): {
  items: readonly T[];
  showAll: { label: string; show: () => void } | null;
} {
  const opening = { opened, count: heldBack(items.length, shown) };
  const [kept, setKept] = useState(opening);
  const { count: held } = kept.opened === opened ? kept : opening;
  if (kept.opened !== opened) setKept(opening);
  if (held === 0 || held >= items.length) return { items, showAll: null };
  return {
    items: newest === "first" ? items.slice(0, -held) : items.slice(held),
    showAll: {
      label: showAllLabel(items.length),
      show: () => setKept({ opened, count: 0 }),
    },
  };
}

/** What a note says of its day: "Yesterday", "December 6, edited". */
export function rushNoteDay(
  note: Pick<RushNote, "created_at" | "updated_at">,
  today: string,
): string {
  const day = formatRushPastDay(localIsoDate(new Date(note.created_at)), today);
  return note.updated_at === note.created_at ? day : `${day}, edited`;
}

/** A note's "..." entries, without the icon each app draws. */
export type RushNoteAction = {
  action: "edit" | "delete";
  label: string;
  danger?: true;
  onSelect: () => void;
};

/**
 * A note's edit and delete. Its author edits it in place or deletes it
 * while their role writes notes (`rush:notes`), and `rush:manage` deletes
 * anyone's, as the API allows.
 */
export function useRushNoteLine({
  note,
  candidateId,
  mine,
  canWrite,
  canManage,
  writable,
  failed,
}: RushNoteLineProps & { failed: RushWriteFailed }) {
  const edit = useEditRushNote();
  const remove = useDeleteRushNote();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const save = () => {
    const body = editing?.trim();
    if (!body) return;
    if (body === note.body) {
      setEditing(null);
      return;
    }
    edit.mutate(
      { candidateId, noteId: note.id, body },
      {
        onSuccess: () => setEditing(null),
        onError: failed(WORDS.failed.edit),
      },
    );
  };

  const actions: RushNoteAction[] = writable
    ? [
        ...(mine && canWrite
          ? [
              {
                action: "edit" as const,
                label: WORDS.editNote,
                onSelect: () => setEditing(note.body),
              },
            ]
          : []),
        ...((mine && canWrite) || canManage
          ? [
              {
                action: "delete" as const,
                label: WORDS.deleteNote,
                danger: true as const,
                onSelect: () => setDeleting(true),
              },
            ]
          : []),
      ]
    : [];

  return {
    editing,
    setEditing,
    saving: edit.isPending,
    save,
    /** What the Save button waits on, or null when it can save. */
    unmet: editing?.trim() ? null : WORDS.writeFirst,
    deleting,
    setDeleting,
    removing: remove.isPending,
    remove: () =>
      remove.mutate(
        { candidateId, noteId: note.id },
        {
          onSuccess: () => setDeleting(false),
          onError: failed(WORDS.failed.delete),
        },
      ),
    actions,
  };
}

/**
 * Log a contact's one-press kinds (`rush:add`): that kind, today. The
 * prospect's last contact shows it at once (`useLogRushContact` patches the
 * pipeline's prospect); no toast says it worked, only a refusal does.
 */
export function useRushQuickContact({
  candidateId,
  viewerName,
  failed,
}: {
  candidateId: string;
  viewerName: string | null;
  failed: RushWriteFailed;
}): (kind: RushContactKind) => void {
  const log = useLogRushContact();
  return (kind) =>
    log.mutate(
      {
        candidateId,
        kind,
        contactedOn: rushTodayKey(),
        byName: viewerName ?? undefined,
      },
      { onError: failed(WORDS.failed.contact) },
    );
}

/** The longer way's draft: which kind, which day, and a note. */
export type RushContactDraft = {
  kind: RushContactKind;
  day: string;
  note: string;
};

/** The longer way's kinds, as a picker's options. */
export const RUSH_CONTACT_KIND_OPTIONS = RUSH_CONTACT_KINDS.map((kind) => ({
  value: kind,
  label: RUSH_CONTACT_KIND_LABELS[kind],
}));

const contactForm = (candidateId: string) => `rush-contact:${candidateId}`;
const noteForm = (candidateId: string) => `rush-note:${candidateId}`;

/**
 * A merge leaves one prospect of two: what was half-written about the gone
 * one goes to the one that remains, before their page opens and reads it. A
 * note goes after one already started there; a contact being logged there
 * stays as it is, since a form holds one.
 */
export function useCarryRushDrafts(): (
  goneId: string,
  remainingId: string,
) => void {
  const keys = useKeptDraftKeys();
  return (goneId, remainingId) => {
    const note = keys.draft(noteForm(goneId));
    const noteTo = keys.draft(noteForm(remainingId));
    const written = [readKeptDraft<string>(noteTo), readKeptDraft<string>(note)]
      .filter((text) => text?.trim())
      .join("\n\n");
    writeKeptDraft(noteTo, written || null);
    dropKeptDraft(note);

    const contact = keys.draft(contactForm(goneId));
    const contactTo = keys.draft(contactForm(remainingId));
    if (!hasKeptDraft(contactTo)) {
      writeKeptDraft(contactTo, readKeptDraft(contact));
    }
    dropKeptDraft(contact);
  };
}

/**
 * The longer way to log a contact: which kind, which day (today back to
 * 120 days, `earliest` to `today`), and a note. Closing it keeps what was
 * typed for this prospect; logging drops it.
 */
export function useRushContactDraft({
  candidate,
  viewerName,
  failed,
  onClose,
}: {
  candidate: Pick<RushPipelineCandidate, "id">;
  viewerName: string | null;
  failed: RushWriteFailed;
  onClose: () => void;
}) {
  const log = useLogRushContact();
  const keys = useKeptDraftKeys();
  const form = contactForm(candidate.id);
  const today = rushTodayKey();
  const [opening] = useState(() =>
    readKeptDraft<RushContactDraft>(keys.draft(form)),
  );
  const [draft, setDraft] = useState<RushContactDraft>(
    opening ?? { kind: "text", day: today, note: "" },
  );
  const kept = useKeptFormDraft(form, true, draft, {
    restoredAtMount: opening !== undefined,
  });

  const submit = () => {
    kept.hold();
    // `mutateAsync`'s promise, not `mutate`'s callbacks: the dialog or
    // sheet closes at once, and TanStack drops a call's callbacks once the
    // component that made it has gone, which would lose a refusal and the
    // held draft.
    log
      .mutateAsync({
        candidateId: candidate.id,
        kind: draft.kind,
        contactedOn: draft.day,
        note: draft.note,
        byName: viewerName ?? undefined,
      })
      .then(
        () => kept.drop(),
        (error: unknown) => {
          // Writes the draft back even after the dialog or sheet has gone.
          kept.release();
          failed(WORDS.failed.contact)(error);
        },
      );
    onClose();
  };

  return {
    today,
    earliest: shiftRushDayKey(today, -RUSH_CONTACT_LOOKBACK_DAYS),
    draft,
    setDraft,
    submit,
  };
}

/**
 * The note composer (`rush:notes`). A half-written note is kept per
 * prospect, so opening another prospect and coming back finds it.
 */
export function useRushNoteComposer({
  candidateId,
  draftable,
  failed,
}: {
  candidateId: string;
  draftable: boolean;
  failed: RushWriteFailed;
}) {
  const add = useAddRushNote();
  const keys = useKeptDraftKeys();
  const form = noteForm(candidateId);
  const [opening] = useState(() => readKeptDraft<string>(keys.draft(form)));
  const [draft, setDraft] = useState(opening ?? "");
  const kept = useKeptFormDraft(draftable ? form : null, true, draft, {
    restoredAtMount: opening !== undefined,
  });
  const body = draft.trim();

  const submit = () => {
    if (!body || add.isPending) return;
    kept.hold();
    // A promise rather than `mutate`'s callbacks, which TanStack drops if
    // the pane turns to another prospect or the screen has gone mid-save.
    add.mutateAsync({ candidateId, body }).then(
      () => {
        kept.drop();
        setDraft("");
        // The empty box it is left showing is not a draft.
        kept.rebase();
      },
      (error: unknown) => {
        kept.release();
        failed(WORDS.failed.note)(error);
      },
    );
  };

  return { draft, setDraft, body, submit };
}
