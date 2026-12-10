"use client";

import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUp,
  AtSign,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  CircleAlert,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  QrCode,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  formatTimeOfDay,
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  rushMemberOptions,
  rushMovableStages,
  rushMoveTargets,
  rushNotesMode,
  useAddRushNote,
  useChapterRoster,
  useClearRushFollowUp,
  useDeleteRushNote,
  useEditRushNote,
  useLogRushContact,
  useMemberDisplayNames,
  useRushContacts,
  useRushNotes,
  useViewerUserId,
  type RushContactKind,
  type RushNote,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import {
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "@repo/hooks/kept-drafts";
import { useCandidateForm } from "@repo/hooks/use-interest-form";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_PROSPECT_WORDS as WORDS,
  RUSH_QUICK_CONTACT_KINDS,
  rushContactThreadWords,
  rushFollowUpStrip,
  rushNextStage,
  rushProspectMeta,
  rushProspectOriginLine,
  rushProspectThread,
  type RushThreadItem,
} from "@repo/hooks/rush-prospect";
import { size } from "@repo/theme/tokens";
import {
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_KIND_LABELS,
  RUSH_CONTACT_KIND_PAST,
  RUSH_CONTACT_LOOKBACK_DAYS,
  RUSH_CONTACT_NOTE_MAX,
  RUSH_NOTE_MAX,
  shiftRushDayKey,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextArea } from "../ui/field";
import { useElementWidth } from "../ui/element-width";
import { growField } from "../ui/grow-field";
import { IconButton } from "../ui/icon-button";
import { Menu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { failed } from "./failed";
import { ProspectStrip, useProspectBid } from "./bid-strip";
import { ProspectSide } from "./prospect-side";

/** Below this the side column stacks under the thread: two columns no longer fit. */
const STACK_WIDTH = size.paneNarrow + size.sidePane;

const KIND_ICONS: Record<RushContactKind, ReactNode> = {
  text: <MessageSquare aria-hidden="true" />,
  call: <Phone aria-hidden="true" />,
  in_person: <Users aria-hidden="true" />,
  social_dm: <AtSign aria-hidden="true" />,
  email: <Mail aria-hidden="true" />,
  event: <CalendarClock aria-hidden="true" />,
};



/**
 * One prospect opened beside Recruitment's list (R14Prospect, #6457 steps
 * 3G3 to 3G5). The header names them, says their stage and last contact,
 * and carries one main button: the bid's (Confirm, Record an answer,
 * Extend again) or Reopen when they have one (`useProspectBid`), else the
 * next stage ("Move to Bid ready"). Every other move is behind "...", with
 * one Close prospect for the closed stages and Rescind red and last. Under
 * it, the thread: the bid's or closing's strip, a due follow-up's strip with
 * Done, then what has happened, oldest first by day (how they arrived, the
 * contacts members logged, the chapter's notes), then Log a contact and the
 * note composer. The side column holds the rows a recruiter works them by
 * (`ProspectSide`), and stacks under the thread when the pane is narrow.
 *
 * Every write keeps today's gates: the role's key (`access`), and a paid
 * write that is open (`usePaidWriteHold`). Under a hold the main move greys
 * with the reason, and the rest of the writes give way to that one line.
 */
export function ProspectPane({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  today,
  onMove,
  onClose,
  back,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  staleDays: number;
  /** YYYY-MM-DD on this device. */
  today: string;
  /** The page's move request (it owns the closed-reason dialog). */
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
  onClose: () => void;
  /** In a narrow window the pane takes the page and draws a back crumb instead of the big title. */
  back?: { to: string; onBack: () => void };
}): JSX.Element {
  const hold = usePaidWriteHold();
  const writable = hold.hold === null;
  const viewerId = useViewerUserId();
  const roster = useChapterRoster();
  const members = rushMemberOptions(roster.data, viewerId);
  const viewerName =
    members.find((member) => member.user_id === viewerId)?.display_name ??
    null;
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const stacked = width !== null && width < STACK_WIDTH;
  const name = candidate.display_name;
  const meta = rushProspectMeta(candidate, stages, today);

  const bid = useProspectBid({
    candidate,
    stages,
    access,
    viewerId,
    hold: hold.hold,
    onMove,
  });
  const next = access.move ? rushNextStage(candidate, stages) : null;
  // The bid or Reopen takes the main button when it has one; the next
  // stage then joins the other moves behind "...".
  const nextIsMain = next !== null && bid.action === null;
  // An open prospect reaches the closed stages through "...'s" one Close
  // prospect (`useProspectBid`), which asks which and why; a closed one
  // moves between them here.
  const isClosed =
    stages.find((stage) => stage.key === candidate.stage)?.category ===
    "closed";
  const moves: MenuEntry[] =
    access.move && writable
      ? rushMoveTargets(candidate, rushMovableStages(stages))
          .filter(
            (stage) =>
              (isClosed || stage.category !== "closed") &&
              !(nextIsMain && stage.key === next.key),
          )
          .map((stage) => ({
            label: WORDS.moveTo(stage.label),
            icon: <ArrowRight />,
            onSelect: () => onMove(candidate, [stage]),
          }))
      : [];
  const more: MenuEntry[] = [
    ...bid.entries,
    ...moves,
    ...(bid.danger.length > 0 ? ["separator" as const, ...bid.danger] : []),
  ];

  const side = (
    <ProspectSide
      candidate={candidate}
      stages={stages}
      tags={tags}
      access={access}
      staleDays={staleDays}
      today={today}
      viewerId={viewerId}
      members={members}
      writable={writable}
      onMove={onMove}
    />
  );

  return (
    <Pane width="fill" aria-label={name}>
      <PaneHeader
        title={name}
        meta={back ? undefined : meta}
        stacked
        lead={back ? undefined : <Face size="medium" name={name} />}
        back={back}
        action={
          bid.action ??
          (nextIsMain ? (
            <Button
              variant="main"
              unmet={hold.hold}
              onClick={() => onMove(candidate, [next])}
            >
              {WORDS.moveTo(next.label)}
            </Button>
          ) : undefined)
        }
        more={more.length > 0 ? more : undefined}
        onClose={onClose}
      />
      <div
        ref={ref}
        className={cn(
          "fr:flex fr:min-h-0 fr:flex-1",
          stacked ? "fr:flex-col fr:overflow-y-auto" : "fr:flex-row",
        )}
      >
        <Thread
          candidate={candidate}
          stages={stages}
          access={access}
          today={today}
          viewerId={viewerId}
          viewerName={viewerName}
          hold={hold.hold}
          stacked={stacked}
          heading={back ? { name, meta } : null}
        />
        <aside
          aria-label={WORDS.moreFor(name)}
          className={cn(
            "fr:shrink-0 fr:border-line fr:px-5 fr:pt-1 fr:pb-6",
            stacked
              ? "fr:border-t fr:px-pane-pad fr:pt-5"
              : "fr:w-side-pane fr:overflow-y-auto fr:border-l",
          )}
        >
          {side}
        </aside>
      </div>
      {bid.dialogs}
    </Pane>
  );
}

/** The thread column: the strip, what has happened, Log a contact, the composer. */
function Thread({
  candidate,
  stages,
  access,
  today,
  viewerId,
  viewerName,
  hold,
  stacked,
  heading,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  access: RushPipelineAccess;
  today: string;
  viewerId: string | null;
  viewerName: string | null;
  hold: string | null;
  stacked: boolean;
  heading: { name: string; meta: string } | null;
}) {
  const writable = hold === null;
  const self = viewerId !== null && candidate.user_id === viewerId;
  const mode = rushNotesMode(access, candidate.user_id, viewerId);
  const canWork = access.add && !self;
  const canWrite = !!mode?.write;
  const strip = rushFollowUpStrip(candidate, today);
  const clear = useClearRushFollowUp();

  return (
    <div
      className={cn(
        "fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-3 fr:px-pane-pad fr:pb-5",
        stacked ? null : "fr:min-h-0",
      )}
    >
      {heading ? (
        <div>
          <h2 className="fr:m-0 fr:text-title">{heading.name}</h2>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {heading.meta}
          </p>
        </div>
      ) : null}
      <ProspectStrip candidate={candidate} stages={stages} today={today} />
      {strip ? (
        <div className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-warn-edge fr:bg-warn-wash fr:px-control-inset fr:py-2.5">
          <CircleAlert
            aria-hidden="true"
            className="fr:size-icon fr:shrink-0 fr:text-warn"
          />
          <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
            <span className="fr:font-semibold">{strip.lead}</span>
            {strip.note ? ` · ${strip.note}` : null}
          </p>
          {canWork && writable ? (
            <Button
              size="small"
              pending={clear.isPending}
              onClick={() =>
                clear.mutate(candidate.id, {
                  onError: failed(WORDS.failed.clearFollowUp),
                })
              }
            >
              {WORDS.done}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn(
          "fr:flex fr:flex-col fr:justify-end",
          stacked ? null : "fr:min-h-0 fr:flex-1 fr:overflow-y-auto",
        )}
      >
        <ThreadItems
          candidate={candidate}
          access={access}
          viewerId={viewerId}
          readNotes={!!mode?.read}
          writable={writable}
        />
      </div>

      {mode && !mode.read && mode.write ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.notesHidden}
        </p>
      ) : null}
      {!writable && (canWork || canWrite) ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{hold}</p>
      ) : null}
      {writable && canWork ? (
        <LogContact candidate={candidate} viewerName={viewerName} />
      ) : null}
      {writable && canWrite ? (
        <NoteComposer
          key={candidate.id}
          candidate={candidate}
          draftable={access.writeNotes}
        />
      ) : null}
    </div>
  );
}

/** What has happened, merged by time and split by day (`rushProspectThread`). */
function ThreadItems({
  candidate,
  access,
  viewerId,
  readNotes,
  writable,
}: {
  candidate: RushPipelineCandidate;
  access: RushPipelineAccess;
  viewerId: string | null;
  readNotes: boolean;
  writable: boolean;
}) {
  const contacts = useRushContacts(candidate.id);
  const notes = useRushNotes(candidate.id, { enabled: readNotes });
  // Shares its read with the side column's sign-up form.
  const form = useCandidateForm(candidate.id, {
    enabled: candidate.origin === "pnm",
  });
  const faces = useMemberDisplayNames();

  if (contacts.isError || (readNotes && notes.isError)) {
    const error = contacts.isError ? contacts.error : notes.error;
    return (
      <ErrorCard
        title={WORDS.cantLoadThread}
        error={error}
        onRetry={() => {
          if (contacts.isError) void contacts.refetch();
          if (notes.isError) void notes.refetch();
        }}
      />
    );
  }
  if (contacts.isPending || (readNotes && notes.isPending)) {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  }

  const days = rushProspectThread({
    candidate,
    contacts: contacts.data,
    notes: readNotes ? (notes.data ?? []) : [],
  });
  const origin = rushProspectOriginLine(
    candidate,
    form.data?.source_label ?? null,
  );

  return (
    <ol
      aria-label={WORDS.thread(candidate.display_name)}
      className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0"
    >
      {days.map((day) => (
        <li key={day.day} className="fr:flex fr:flex-col fr:gap-2.5">
          <h3 className="fr:m-0 fr:flex fr:items-center fr:gap-3 fr:text-meta fr:font-semibold fr:text-text-muted">
            <span aria-hidden="true" className="fr:h-px fr:flex-1 fr:bg-line" />
            {formatWeekdayDay(parseBareDateLocalNoon(day.day))}
            <span aria-hidden="true" className="fr:h-px fr:flex-1 fr:bg-line" />
          </h3>
          <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0">
            {day.items.map((item) => (
              <li key={item.id}>
                <ThreadLine
                  item={item}
                  candidate={candidate}
                  origin={origin}
                  viewerId={viewerId}
                  canWrite={access.writeNotes}
                  canManage={access.manage}
                  writable={writable}
                  faces={faces}
                />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function ThreadLine({
  item,
  candidate,
  origin,
  viewerId,
  canWrite,
  canManage,
  writable,
  faces,
}: {
  item: RushThreadItem;
  candidate: RushPipelineCandidate;
  origin: string;
  viewerId: string | null;
  canWrite: boolean;
  canManage: boolean;
  writable: boolean;
  faces: ReturnType<typeof useMemberDisplayNames>;
}) {
  if (item.kind === "note") {
    return (
      <NoteLine
        note={item.note}
        candidateId={candidate.id}
        mine={viewerId !== null && item.note.author_id === viewerId}
        canWrite={canWrite}
        canManage={canManage}
        writable={writable}
        face={
          <Face
            size="medium"
            name={item.note.author_name}
            src={faces.avatarFor(item.note.author_id)}
            tint={faces.avatarTintFor(item.note.author_id)}
          />
        }
      />
    );
  }
  if (item.kind === "origin") {
    return (
      <EventLine
        icon={candidate.origin === "pnm" ? <QrCode /> : <UserPlus />}
        time={formatTimeOfDay(candidate.created_at)}
      >
        {origin}
      </EventLine>
    );
  }
  const words = rushContactThreadWords(item.contact, viewerId);
  return (
    <EventLine
      icon={KIND_ICONS[item.contact.kind]}
      time={item.timed ? formatTimeOfDay(item.contact.created_at) : null}
      detail={item.contact.note}
    >
      <span className="fr:font-semibold">{words.who}</span> {words.what}
    </EventLine>
  );
}

/** A quiet line in the thread: its symbol, what happened, and when. */
function EventLine({
  icon,
  time,
  detail,
  children,
}: {
  icon: ReactNode;
  time: string | null;
  detail?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="fr:flex fr:items-start fr:gap-2.5 fr:text-label fr:text-text-muted">
      <span className="fr:flex fr:h-5 fr:shrink-0 fr:items-center fr:[&>svg]:size-icon-small">
        {icon}
      </span>
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:text-text">{children}</p>
        {detail ? (
          <p className="fr:m-0 fr:whitespace-pre-wrap fr:break-words fr:text-meta">
            {detail}
          </p>
        ) : null}
      </div>
      {time ? (
        <span className="fr:shrink-0 fr:text-meta fr:tabular-nums">{time}</span>
      ) : null}
    </div>
  );
}

/**
 * A note: its author's face, name and time, then what they wrote. Its
 * author edits it in place or deletes it while their role writes notes
 * (`rush:notes`), and `rush:manage` deletes anyone's, as the API allows.
 */
function NoteLine({
  note,
  candidateId,
  mine,
  canWrite,
  canManage,
  writable,
  face,
}: {
  note: RushNote;
  candidateId: string;
  mine: boolean;
  /** `rush:notes`. */
  canWrite: boolean;
  canManage: boolean;
  writable: boolean;
  face: ReactNode;
}) {
  const edit = useEditRushNote();
  const remove = useDeleteRushNote();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const edited = note.updated_at !== note.created_at;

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

  const entries: MenuEntry[] = writable
    ? [
        ...(mine && canWrite
          ? [
              {
                label: WORDS.editNote,
                icon: <Pencil />,
                onSelect: () => setEditing(note.body),
              },
            ]
          : []),
        ...((mine && canWrite) || canManage
          ? [
              {
                label: WORDS.deleteNote,
                icon: <Trash2 />,
                danger: true,
                onSelect: () => setDeleting(true),
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="fr:group fr:flex fr:items-start fr:gap-3">
      {face}
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-2 fr:text-meta fr:text-text-muted">
          <span className="fr:text-label fr:font-semibold fr:text-text">
            {note.author_name}
          </span>
          <span className="fr:tabular-nums">
            {formatTimeOfDay(note.created_at)}
          </span>
          {edited ? <span>{WORDS.edited}</span> : null}
        </p>
        {editing !== null ? (
          <form
            className="fr:flex fr:flex-col fr:gap-2 fr:pt-1"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <TextArea
              aria-label={WORDS.editNote}
              value={editing}
              autoFocus
              maxLength={RUSH_NOTE_MAX}
              onChange={(event) => setEditing(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setEditing(null);
                }
              }}
            />
            <div className="fr:flex fr:justify-end fr:gap-2">
              <Button size="small" onClick={() => setEditing(null)}>
                {WORDS.cancel}
              </Button>
              <Button
                type="submit"
                size="small"
                variant="main"
                pending={edit.isPending}
                unmet={editing.trim() ? null : WORDS.writeFirst}
              >
                {WORDS.save}
              </Button>
            </div>
          </form>
        ) : (
          <p className="fr:m-0 fr:whitespace-pre-wrap fr:break-words fr:text-body fr:text-text">
            {note.body}
          </p>
        )}
      </div>
      {entries.length > 0 && editing === null ? (
        <MoreMenu
          size="small"
          label={WORDS.noteMenu(note.author_name)}
          entries={entries}
        />
      ) : null}
      <Dialog
        open={deleting}
        onOpenChange={setDeleting}
        title={WORDS.deleteQuestion}
        line={WORDS.deleteLine(mine, note.author_name)}
        actions={
          <>
            <Button size="small" onClick={() => setDeleting(false)}>
              {WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              pending={remove.isPending}
              onClick={() =>
                remove.mutate(
                  { candidateId, noteId: note.id },
                  {
                    onSuccess: () => setDeleting(false),
                    onError: failed(WORDS.failed.delete),
                  },
                )
              }
            >
              {WORDS.deleteNote}
            </Button>
          </>
        }
      />
    </div>
  );
}

/**
 * Log a contact (`rush:add`): Texted, Called and Met in person log that
 * kind today with one press, as HubSpot's Log call and Pipedrive's quick
 * activity do; More holds the other kinds, and another day or a note in a
 * short dialog. The prospect's last contact shows it at once
 * (`useLogRushContact` patches the pipeline's prospect), and the thread
 * once its contacts are read again as the log settles; no toast says it
 * worked, only a refusal does.
 */
function LogContact({
  candidate,
  viewerName,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
}) {
  const log = useLogRushContact();
  const [dialog, setDialog] = useState(false);
  const quick = (kind: RushContactKind) =>
    log.mutate(
      {
        candidateId: candidate.id,
        kind,
        contactedOn: todayKey(),
        byName: viewerName ?? undefined,
      },
      { onError: failed(WORDS.failed.contact) },
    );
  const more: MenuEntry[] = [
    ...RUSH_MORE_CONTACT_KINDS.map((kind) => ({
      label: RUSH_CONTACT_KIND_PAST[kind],
      icon: KIND_ICONS[kind],
      onSelect: () => quick(kind),
    })),
    "separator",
    {
      label: WORDS.anotherDay,
      icon: <CalendarPlus />,
      onSelect: () => setDialog(true),
    },
  ];
  return (
    <div
      role="group"
      aria-label={WORDS.logContact}
      className="fr:flex fr:flex-wrap fr:items-center fr:gap-2"
    >
      <span className="fr:text-meta fr:text-text-muted">
        {WORDS.logContact}
      </span>
      {RUSH_QUICK_CONTACT_KINDS.map((kind) => (
        <Chip key={kind} onPress={() => quick(kind)}>
          {RUSH_CONTACT_KIND_PAST[kind]}
        </Chip>
      ))}
      <Menu
        label={WORDS.moreKinds}
        align="start"
        entries={more}
        trigger={
          <Button size="small" aria-label={WORDS.moreKinds}>
            {WORDS.moreKinds}
            <ChevronDown aria-hidden="true" className="fr:size-icon-small" />
          </Button>
        }
      />
      {dialog ? (
        <LogContactDialog
          candidate={candidate}
          viewerName={viewerName}
          onClose={() => setDialog(false)}
        />
      ) : null}
    </div>
  );
}

function todayKey(): string {
  return localIsoDate(new Date());
}

type ContactDraft = { kind: RushContactKind; day: string; note: string };

/**
 * The longer way: which kind, which day (today back to 120 days), and a
 * note. Closing it keeps what was typed for this prospect (rulebook § 4);
 * logging drops it.
 */
function LogContactDialog({
  candidate,
  viewerName,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
  onClose: () => void;
}) {
  const log = useLogRushContact();
  const keys = useKeptDraftKeys();
  const form = `rush-contact:${candidate.id}`;
  const today = todayKey();
  const [opening] = useState(() =>
    readKeptDraft<ContactDraft>(keys.draft(form)),
  );
  const [draft, setDraft] = useState<ContactDraft>(
    opening ?? { kind: "text", day: today, note: "" },
  );
  const kept = useKeptFormDraft(form, true, draft, {
    restoredAtMount: opening !== undefined,
  });

  const submit = () => {
    kept.hold();
    // `mutateAsync`'s promise, not `mutate`'s callbacks: the dialog closes
    // at once, and TanStack drops a call's callbacks once the component
    // that made it has gone, which would lose a refusal and the held draft.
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
          // Writes the draft back even after the dialog has gone.
          kept.release();
          failed(WORDS.failed.contact)(error);
        },
      );
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={WORDS.logTitle(candidate.display_name)}
      actions={
        <>
          <Button size="small" onClick={onClose}>
            {WORDS.cancel}
          </Button>
          <Button size="small" variant="main" onClick={submit}>
            {WORDS.logCommit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={WORDS.how}>
          <Picker
            value={draft.kind}
            options={RUSH_CONTACT_KINDS.map((kind) => ({
              value: kind,
              label: RUSH_CONTACT_KIND_LABELS[kind],
            }))}
            onChange={(kind) => setDraft({ ...draft, kind })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={draft.day}
            min={shiftRushDayKey(today, -RUSH_CONTACT_LOOKBACK_DAYS)}
            max={today}
            onChange={(day) => setDraft({ ...draft, day })}
          />
        </Field>
        <Field label={WORDS.note}>
          <TextArea
            value={draft.note}
            maxLength={RUSH_CONTACT_NOTE_MAX}
            onChange={(event) =>
              setDraft({ ...draft, note: event.target.value })
            }
          />
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * The note composer (`rush:notes`): a field that grows with its lines, and
 * send. Enter sends and Shift+Enter starts a line, as chat's composer does.
 * A half-written note is kept per prospect, so opening another prospect and
 * coming back finds it.
 */
function NoteComposer({
  candidate,
  draftable,
}: {
  candidate: RushPipelineCandidate;
  draftable: boolean;
}) {
  const add = useAddRushNote();
  const keys = useKeptDraftKeys();
  const form = `rush-note:${candidate.id}`;
  const [opening] = useState(() => readKeptDraft<string>(keys.draft(form)));
  const [draft, setDraft] = useState(opening ?? "");
  const kept = useKeptFormDraft(draftable ? form : null, true, draft, {
    restoredAtMount: opening !== undefined,
  });
  const field = useRef<HTMLTextAreaElement | null>(null);
  const body = draft.trim();

  useEffect(() => {
    growField(field.current);
  }, [draft]);

  const submit = () => {
    if (!body || add.isPending) return;
    kept.hold();
    // A promise rather than `mutate`'s callbacks, which TanStack drops if
    // the pane turns to another prospect (it is keyed by one) mid-save.
    add.mutateAsync({ candidateId: candidate.id, body }).then(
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

  return (
    <form
      className="fr:flex fr:items-end fr:gap-2 fr:rounded-control fr:border fr:border-field-edge fr:bg-fill-field fr:py-1.5 fr:pr-1.5 fr:pl-control-inset"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={field}
        rows={1}
        aria-label={WORDS.noteLabel(candidate.display_name)}
        placeholder={WORDS.notePlaceholder(candidate.display_name)}
        value={draft}
        maxLength={RUSH_NOTE_MAX}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submit();
          }
        }}
        className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:self-center fr:border-0 fr:bg-transparent fr:py-1 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:text-text-faint"
      />
      <IconButton
        type="submit"
        size="small"
        label={WORDS.addNote}
        aria-disabled={body ? undefined : true}
        className={cn(body ? null : "fr:text-text-off")}
      >
        <ArrowUp aria-hidden="true" />
      </IconButton>
    </form>
  );
}
