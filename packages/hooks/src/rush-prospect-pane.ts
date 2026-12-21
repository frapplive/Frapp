import { useState } from "react";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_CONTACT_KIND_LABELS,
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_LOOKBACK_DAYS,
  isRushWorkOpen,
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
import {
  rushMovableStages,
  rushNotesMode,
  type RushPipelineAccess,
  type RushStageView,
} from "./rush-pipeline";
import type { RushProspectBid, RushProspectBidInput } from "./rush-bid-strip";
import { rushMoveTargets } from "./rush-move";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushFollowUpStrip,
  rushNextStage,
  rushProspectMeta,
  rushProspectOriginLine,
  rushProspectThread,
  type RushThreadDay,
  type RushThreadItem,
} from "./rush-prospect";
import type { RushProspectSideProps } from "./rush-prospect-side";
import { rushMemberOptions, type RushWriteFailed } from "./rush-work";
import { useCandidateForm } from "./use-interest-form";
import { useChapterRoster, useMemberDisplayNames } from "./use-members";
import {
  useAddRushNote,
  useClearRushFollowUp,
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

/** The thread column's props, on both apps. */
export type RushProspectThreadProps = {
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

/** What has happened's props, on both apps. */
export type RushThreadItemsProps = {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  viewerId: string | null;
  readNotes: boolean;
  writable: boolean;
};

/** One line of what has happened, on both apps. */
export type RushThreadLineProps = {
  item: RushThreadItem;
  candidate: RushPipelineCandidate;
  origin: string;
  viewerId: string | null;
  canWrite: boolean;
  canManage: boolean;
  writable: boolean;
  faces: RushProspectFaces;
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

/** Today on this device, YYYY-MM-DD. */
export function rushTodayKey(): string {
  return localIsoDate(new Date());
}

/** The viewer, the chapter's members (viewer first), and the viewer's name. */
export function useRushProspectViewer() {
  const viewerId = useViewerUserId();
  const roster = useChapterRoster();
  const members = rushMemberOptions(roster.data, viewerId);
  const viewerName =
    members.find((member) => member.user_id === viewerId)?.display_name ?? null;
  return { viewerId, members, viewerName };
}

/**
 * The header's moves: `main` is the next stage when it takes the main
 * button (the bid or Reopen takes it when it has one, and the next stage
 * then joins the other moves behind "..."), and `moves` are the stages
 * "..." offers. An open prospect reaches the closed stages through "..."'s
 * one Close prospect (`useProspectBid`), which asks which and why; a closed
 * one moves between them here.
 */
export function rushProspectMoves<S extends RushStageView>({
  candidate,
  stages,
  access,
  writable,
  bidHasAction,
}: {
  candidate: Pick<
    RushPipelineCandidate,
    "id" | "stage" | "closed_reason" | "bid_state" | "created_at"
  >;
  stages: readonly S[];
  access: Pick<RushPipelineAccess, "move">;
  writable: boolean;
  bidHasAction: boolean;
}): { main: S | null; moves: S[] } {
  const next = access.move ? rushNextStage(candidate, stages) : null;
  const main = next !== null && !bidHasAction ? next : null;
  const isClosed =
    stages.find((stage) => stage.key === candidate.stage)?.category ===
    "closed";
  const moves =
    access.move && writable
      ? rushMoveTargets(candidate, rushMovableStages(stages)).filter(
          (stage) =>
            (isClosed || stage.category !== "closed") &&
            !(main !== null && stage.key === main.key),
        )
      : [];
  return { main, moves };
}

/**
 * A prospect's page above its drawing, on both apps: who the viewer is, the
 * header's line (`meta`), the bid (each app's `useProspectBid`, passed in as
 * `useBid`, since it draws), the next stage when it takes the main button,
 * and "..." in its order: the bid's rows, the other moves (each with the
 * app's `moveIcon`), then a separator and Rescind, red and last. `sideProps`
 * and `threadProps` are what the details and the thread are drawn from.
 */
export function useRushProspectPage<Node, Entry, Icon>({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  today,
  hold,
  onMove,
  useBid,
  moveIcon,
}: Pick<
  RushProspectSideProps,
  "candidate" | "stages" | "tags" | "access" | "staleDays" | "today" | "onMove"
> & {
  /** Why a paid write is held, or `null` when writes are open. */
  hold: string | null;
  useBid: (input: RushProspectBidInput) => RushProspectBid<Node, Entry>;
  moveIcon: Icon;
}) {
  const writable = hold === null;
  const { viewerId, members, viewerName } = useRushProspectViewer();
  const bid = useBid({ candidate, stages, access, viewerId, hold, onMove });
  const { main: next, moves } = rushProspectMoves({
    candidate,
    stages,
    access,
    writable,
    bidHasAction: bid.action !== null,
  });
  const sideProps: RushProspectSideProps = {
    candidate,
    stages,
    tags,
    access,
    staleDays,
    today,
    viewerId,
    members,
    writable,
    onMove,
  };
  const threadProps: RushProspectThreadProps = {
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
    meta: rushProspectMeta(candidate, stages, today),
    bid,
    next,
    more: [
      ...bid.entries,
      ...moves.map((stage) => ({
        label: WORDS.moveTo(stage.label),
        track: "rush-prospect-pane: move to",
        icon: moveIcon,
        onSelect: () => onMove(candidate, [stage]),
      })),
      ...(bid.danger.length > 0 ? ["separator" as const, ...bid.danger] : []),
    ],
    sideProps,
    threadProps,
  };
}

/**
 * The thread column's gates and its follow-up strip. Every write keeps
 * today's gates: the role's key (`access`), and a paid write that is open
 * (`hold`). Under a hold the writes give way to that one line (`holdLine`).
 */
export function useRushProspectThread({
  candidate,
  access,
  today,
  viewerId,
  hold,
  failed,
}: Omit<RushProspectThreadProps, "stages" | "viewerName"> & {
  failed: RushWriteFailed;
}) {
  const writable = hold === null;
  const self = viewerId !== null && candidate.user_id === viewerId;
  const mode = rushNotesMode(access, candidate.user_id, viewerId);
  const canWork = access.add && !self;
  const canWrite = !!mode?.write;
  const clear = useClearRushFollowUp();
  return {
    writable,
    strip: rushFollowUpStrip(candidate, today),
    /** The strip's Done. */
    canClear: canWork && writable,
    clearing: clear.isPending,
    clearFollowUp: () =>
      clear.mutate(candidate.id, {
        onError: failed(WORDS.failed.clearFollowUp),
      }),
    readNotes: !!mode?.read,
    /** The role writes notes it can't read. */
    notesHidden: !!mode && !mode.read && mode.write,
    holdLine: !writable && (canWork || canWrite) ? hold : null,
    // Nothing is left to log once the work is over (R15Recruit: an accepted
    // prospect has "no Log a contact"; a closed one keeps only notes).
    logContact: writable && canWork && isRushWorkOpen(candidate),
    composer: writable && canWrite,
  };
}

/** The members' faces a thread's notes wear. */
export type RushProspectFaces = ReturnType<typeof useMemberDisplayNames>;

/** What has happened, merged by time and split by day (`rushProspectThread`). */
export function useRushProspectThreadItems({
  candidate,
  readNotes,
}: {
  candidate: RushPipelineCandidate;
  readNotes: boolean;
}):
  | { status: "error"; error: unknown; retry: () => void }
  | { status: "pending" }
  | {
      status: "ready";
      days: RushThreadDay[];
      origin: string;
      faces: RushProspectFaces;
    } {
  const contacts = useRushContacts(candidate.id);
  const notes = useRushNotes(candidate.id, { enabled: readNotes });
  // Shares its read with the side column's (the phone's details') sign-up form.
  const form = useCandidateForm(candidate.id, {
    enabled: candidate.origin === "pnm",
  });
  const faces = useMemberDisplayNames();

  if (contacts.isError || (readNotes && notes.isError)) {
    return {
      status: "error",
      error: contacts.isError ? contacts.error : notes.error,
      retry: () => {
        if (contacts.isError) void contacts.refetch();
        if (notes.isError) void notes.refetch();
      },
    };
  }
  if (contacts.isPending || (readNotes && notes.isPending)) {
    return { status: "pending" };
  }
  return {
    status: "ready",
    days: rushProspectThread({
      candidate,
      contacts: contacts.data,
      notes: readNotes ? (notes.data ?? []) : [],
      today: rushTodayKey(),
    }),
    origin: rushProspectOriginLine(candidate, form.data?.source_label ?? null),
    faces,
  };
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
    edited: note.updated_at !== note.created_at,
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
 * typed for this prospect (rulebook § 4); logging drops it.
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
