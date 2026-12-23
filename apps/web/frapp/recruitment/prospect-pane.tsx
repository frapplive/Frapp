"use client";

import { useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import {
  formatTimeOfDay,
  formatWeekdayDay,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  useCurrentChapter,
  type RushContactKind,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_PROSPECT_WORDS as WORDS,
  RUSH_QUICK_CONTACT_KINDS,
  rushContactThreadWords,
  type RushBidEvent,
} from "@repo/hooks/rush-prospect";
import { rushClosedStrip } from "@repo/hooks/rush-close";
import type { RushProspectActionKind } from "@repo/hooks/rush-prospect-actions";
import {
  RUSH_CONTACT_KIND_OPTIONS,
  useRushContactDraft,
  useRushNoteComposer,
  useRushNoteLine,
  useRushProspectThread,
  useRushProspectThreadItems,
  useRushProspectPage,
  useRushQuickContact,
  type RushNoteAction,
  type RushNoteLineProps,
  type RushProspectThreadProps,
  type RushThreadItemsProps,
  type RushThreadLineProps,
} from "@repo/hooks/rush-prospect-pane";
import { size } from "@repo/theme/tokens";
import {
  RUSH_CONTACT_KIND_PAST,
  RUSH_CONTACT_NOTE_MAX,
  RUSH_NOTE_MAX,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { InviteDialog } from "../directory/invite-dialog";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field, TextArea } from "../ui/field";
import { useElementWidth } from "../ui/element-width";
import { FOCUS_CLASS } from "../ui/focus";
import { growField } from "../ui/grow-field";
import { IconButton } from "../ui/icon-button";
import { Menu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { pressAttributes } from "../ui/press-name";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { BidVoteNamesPopover } from "./bid-vote-names";
import { failed, MARK_SAYS } from "./failed";
import { DuplicateStrip } from "./duplicate";
import { ProspectSide } from "./prospect-side";
import { WarnStrip } from "./warn-strip";

/** Below this the side column stacks under the thread: two columns no longer fit. */
const STACK_WIDTH = size.paneNarrow + size.sidePane;

const KIND_ICONS: Record<RushContactKind, ReactNode> = {
  text: <S.thread aria-hidden="true" />,
  call: <S.phone aria-hidden="true" />,
  in_person: <S.people aria-hidden="true" />,
  social_dm: <S.mention aria-hidden="true" />,
  email: <S.email aria-hidden="true" />,
  event: <S.remindAt aria-hidden="true" />,
};

const BID_ICONS: Record<RushBidEvent, ReactNode> = {
  given: <S.recruitment aria-hidden="true" />,
  joined: <S.done aria-hidden="true" />,
  saidNo: <S.close aria-hidden="true" />,
  invited: <S.invite aria-hidden="true" />,
  voted: <S.thumbsUp aria-hidden="true" />,
  votedAgainst: <S.thumbsDown aria-hidden="true" />,
};

const ACTION_ICONS: Record<RushProspectActionKind, ReactNode> = {
  bidGiven: <S.recruitment aria-hidden="true" />,
  bidNotGiven: <S.undo aria-hidden="true" />,
  saidNo: <S.close aria-hidden="true" />,
  joined: <S.check aria-hidden="true" />,
  notJoined: <S.undo aria-hidden="true" />,
  invite: <S.invite aria-hidden="true" />,
  close: <S.done aria-hidden="true" />,
  reopen: <S.retry aria-hidden="true" />,
  move: <S.goTo aria-hidden="true" />,
};

/** The main actions that are a mark, not a move. */
const MARK_KINDS: ReadonlySet<RushProspectActionKind> = new Set([
  "bidGiven",
  "joined",
]);

const NOTE_ACTION_ICONS: Record<RushNoteAction["action"], ReactNode> = {
  edit: <S.edit />,
  delete: <S.delete />,
};

/**
 * One prospect opened beside Recruitment's list (R14Prospect, #6457 steps
 * 3G3 to 3G5). The header names them, says where they stand ("Bid given
 * yesterday", "Joined today", else their stage and last contact), and
 * carries one main button, the step to take next, with the rest behind
 * "..." (`rushProspectActions`). A mark is one press and asks nothing, since
 * its toast's Undo or another press takes it back (`useRushMarks`). Invite to Frapp opens the app's own invite
 * (`InviteDialog`). Under it, the thread: the strip that says someone else
 * may be them, with Compare (`duplicate.tsx`), the one a closed prospect
 * wears, a due follow-up's with Done, then what has happened, oldest first
 * by day (how they arrived, the bid's marks, the contacts members logged,
 * the chapter's notes), then Log a contact and the note composer. The side
 * column holds the rows a recruiter works them by (`ProspectSide`), and
 * stacks under the thread when the pane is narrow.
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
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const stacked = width !== null && width < STACK_WIDTH;
  const page = useRushProspectPage({
    candidate,
    stages,
    tags,
    access,
    staleDays,
    today,
    hold: hold.hold,
    onMove,
    says: MARK_SAYS,
    icons: ACTION_ICONS,
  });
  const { name, meta, main, invite } = page;
  const chapter = useCurrentChapter();

  return (
    <Pane width="fill" aria-label={name}>
      <PaneHeader
        title={name}
        meta={back ? undefined : meta}
        stacked
        lead={back ? undefined : <Face size="medium" name={name} />}
        back={back}
        action={
          main ? (
            <Button
              track={main.track}
              variant={main.quiet ? "quiet" : "main"}
              unmet={main.unmet}
              pending={main.pending}
              // Beside the board a tight header has room for a mark's words,
              // and a bare tick doesn't say what it marks. In a phone's window
              // it has none.
              glyph={!back && MARK_KINDS.has(main.kind) ? undefined : main.icon}
              onClick={main.onSelect}
            >
              {main.label}
            </Button>
          ) : undefined
        }
        more={page.more.length > 0 ? page.more : undefined}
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
          {...page.threadProps}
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
          <ProspectSide {...page.sideProps} />
        </aside>
      </div>
      {invite.open ? (
        <InviteDialog
          open
          onOpenChange={(open) => !open && invite.close()}
          chapterName={chapter.data?.name ?? null}
          prospect={invite.prospect}
        />
      ) : null}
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
}: RushProspectThreadProps & {
  stacked: boolean;
  heading: { name: string; meta: string } | null;
}) {
  const thread = useRushProspectThread({
    candidate,
    access,
    today,
    viewerId,
    hold,
    failed,
  });
  const { strip } = thread;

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
      <DuplicateStrip
        candidate={candidate}
        stages={stages}
        access={access}
        today={today}
        viewerId={viewerId}
        hold={hold}
      />
      <ClosedStrip candidate={candidate} stages={stages} />
      {strip ? (
        <WarnStrip
          symbol={<S.problem />}
          lead={strip.lead}
          note={strip.note}
          action={
            thread.canClear ? (
              <Button
                size="small"
                pending={thread.clearing}
                onClick={thread.clearFollowUp}
              >
                {WORDS.done}
              </Button>
            ) : null
          }
        />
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
          readNotes={thread.readNotes}
          writable={thread.writable}
        />
      </div>

      {thread.notesHidden ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.notesHidden}
        </p>
      ) : null}
      {thread.holdLine !== null ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {thread.holdLine}
        </p>
      ) : null}
      {thread.logContact ? (
        <LogContact candidate={candidate} viewerName={viewerName} />
      ) : null}
      {thread.composer ? (
        <NoteComposer
          key={candidate.id}
          candidate={candidate}
          draftable={access.writeNotes}
        />
      ) : null}
    </div>
  );
}

/** Why a closed prospect was closed, in one line with its symbol (R15Recruit). */
function ClosedStrip({
  candidate,
  stages,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
}) {
  const strip = rushClosedStrip(candidate, stages);
  if (!strip) return null;
  return (
    <div className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2.5">
      <StatusSymbol
        status={strip.status}
        word={strip.word}
        className="fr:shrink-0"
      />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:font-semibold fr:text-text">
        {strip.lead}
      </p>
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
}: RushThreadItemsProps) {
  const items = useRushProspectThreadItems({ candidate, readNotes });

  if (items.status === "error") {
    return (
      <ErrorCard
        title={WORDS.cantLoadThread}
        error={items.error}
        onRetry={items.retry}
      />
    );
  }
  if (items.status === "pending") {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  }
  const { days, origin, faces } = items;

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
}: RushThreadLineProps) {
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
        icon={candidate.origin === "pnm" ? <S.qrCode /> : <S.invite />}
        time={formatTimeOfDay(candidate.created_at)}
      >
        {origin}
      </EventLine>
    );
  }
  if (item.kind === "bid") {
    return (
      <EventLine
        icon={BID_ICONS[item.event]}
        time={formatTimeOfDay(new Date(item.at).toISOString())}
      >
        {item.vote ? (
          <VoteLine what={item.what} vote={item.vote} />
        ) : item.who ? (
          <>
            <span className="fr:font-semibold">{item.who}</span> {item.what}
          </>
        ) : (
          item.what
        )}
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

/**
 * What the chapter voted, with the count for whoever may read it, and a lock
 * unless that is every member. Where the names may be read too, the line ends
 * in people and opens them.
 */
function VoteLine({
  what,
  vote,
}: {
  what: ReactNode;
  vote: NonNullable<
    Extract<RushThreadLineProps["item"], { kind: "bid" }>["vote"]
  >;
}) {
  // Its parts hold together ("4\u00a0no"), so it breaks after a comma alone.
  // The last part keeps the pictures beside it: one by itself says nothing.
  const count = vote.count ?? "";
  const last = count.lastIndexOf(" ") + 1;
  const pictures = [
    vote.count && vote.locked ? S.lock : null,
    vote.opensNames ? S.people : null,
  ];
  const line = (
    <>
      {what}
      <span className="fr:text-text-muted">
        {count ? ` · ${count.slice(0, last)}` : null}
        <span className="fr:whitespace-nowrap">
          {count.slice(last)}
          {pictures.map((Picture, at) =>
            Picture ? (
              <Picture
                key={at}
                aria-hidden="true"
                className="fr:ml-1.5 fr:inline fr:size-icon-small fr:align-text-bottom"
              />
            ) : null,
          )}
        </span>
      </span>
    </>
  );
  if (!vote.opensNames) return line;
  return (
    <BidVoteNamesPopover
      nameId={vote.nameId}
      trigger={
        <button
          {...pressAttributes("Bid vote: who voted")}
          type="button"
          className={cn(
            "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:text-label fr:text-text fr:hover:underline",
            FOCUS_CLASS,
          )}
        >
          {line}
        </button>
      }
    />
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
}: RushNoteLineProps & { face: ReactNode }) {
  const line = useRushNoteLine({
    note,
    candidateId,
    mine,
    canWrite,
    canManage,
    writable,
    failed,
  });
  const { editing, setEditing, deleting, setDeleting, save } = line;
  const entries: MenuEntry[] = line.actions.map(({ action, ...entry }) => ({
    ...entry,
    icon: NOTE_ACTION_ICONS[action],
  }));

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
          {line.edited ? <span>{WORDS.edited}</span> : null}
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
                pending={line.saving}
                unmet={line.unmet}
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
              pending={line.removing}
              onClick={line.remove}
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
  const [dialog, setDialog] = useState(false);
  const quick = useRushQuickContact({
    candidateId: candidate.id,
    viewerName,
    failed,
  });
  const more: MenuEntry[] = [
    ...RUSH_MORE_CONTACT_KINDS.map((kind) => ({
      label: RUSH_CONTACT_KIND_PAST[kind],
      icon: KIND_ICONS[kind],
      onSelect: () => quick(kind),
    })),
    "separator",
    {
      label: WORDS.anotherDay,
      icon: <S.addToCalendar />,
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
            <S.expand aria-hidden="true" className="fr:size-icon-small" />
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

/**
 * The longer way: which kind, which day (today back to 120 days), and a
 * note. Closing it keeps what was typed for this prospect;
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
  const { today, earliest, draft, setDraft, submit } = useRushContactDraft({
    candidate,
    viewerName,
    failed,
    onClose,
  });

  return (
    <Dialog
      track="prospect-pane: log title"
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
            options={RUSH_CONTACT_KIND_OPTIONS}
            onChange={(kind) => setDraft({ ...draft, kind })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={draft.day}
            min={earliest}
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
  const { draft, setDraft, body, submit } = useRushNoteComposer({
    candidateId: candidate.id,
    draftable,
    failed,
  });
  const field = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    growField(field.current);
  }, [draft]);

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
        <S.arrowUp aria-hidden="true" />
      </IconButton>
    </form>
  );
}
