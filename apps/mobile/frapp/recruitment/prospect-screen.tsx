import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  formatTimeOfDay,
  formatWeekdayDay,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  rushRatingSummary,
  useCurrentChapter,
  useRushPipeline,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useRushEntry } from "@repo/hooks/rush-entry";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushContactThreadWords,
  type RushBidEvent,
  type RushThreadVote,
} from "@repo/hooks/rush-prospect";
import {
  rushTodayKey,
  useRushNoteComposer,
  useRushNoteLine,
  useRushProspectThread,
  useRushProspectThreadItems,
  useRushProspectPage,
  type RushNoteAction,
  type RushNoteLineProps,
  type RushProspectThreadProps,
  type RushThreadItemsProps,
  type RushThreadLineProps,
} from "@repo/hooks/rush-prospect-pane";
import type { RushProspectActionKind } from "@repo/hooks/rush-prospect-actions";
import { RUSH_NOTE_MAX } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { InviteSheet } from "../directory/invite-sheet";
import { color, opacity, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { TextArea } from "../ui/field";
import { Header } from "../ui/header";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { pressTag } from "../ui/press-name";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { BidVoteNamesSheet } from "./bid-vote-names-sheet";
import { ClosedStrip } from "./closed-strip";
import { DuplicateStrip } from "./duplicate";
import { failed, MARK_SAYS } from "./failed";
import { KIND_SYMBOLS, LogContact } from "./log-contact-sheet";
import { MoveQuestion, useRecruitmentMover } from "./move-sheet";
import { ProspectDetailsSheet } from "./prospect-details-sheet";
import { WarnStrip } from "./warn-strip";

/** A bid line's symbol: web's pane's icons in the phone's glyphs. */
const BID_SYMBOLS: Record<RushBidEvent, SymbolName> = {
  given: "recruitment",
  joined: "done",
  saidNo: "close",
  invited: "invite",
  voted: "thumbsUp",
  votedAgainst: "thumbsDown",
};

/** Each of the page's actions, in the "..." menu. */
const ACTION_SYMBOLS: Record<RushProspectActionKind, SymbolName> = {
  bidGiven: "recruitment",
  bidNotGiven: "undo",
  saidNo: "close",
  joined: "done",
  notJoined: "undo",
  invite: "invite",
  close: "done",
  reopen: "restart",
  move: "goTo",
};

/**
 * The phone's words the web pane has no need of: its side column is always
 * in view, where the phone opens it from a button.
 */
export const PROSPECT_PHONE_WORDS = {
  details: "Details",
} as const;

const NOTE_ACTION_SYMBOLS: Record<RushNoteAction["action"], SymbolName> = {
  edit: "edit",
  delete: "delete",
};

/**
 * One prospect on the phone (R14Prospect, #6457 step 3G8, #7501), web's
 * `apps/web/frapp/recruitment/prospect-pane.tsx` as a pushed screen at
 * `/prospect?prospect=<id>`. A prospect the pipeline in hand doesn't hold
 * is read again once before the screen says they're gone (#4084's rule,
 * `useGoneAfterRecheck`), as web's page does.
 *
 * The screen needs what web's page needs: the `rush` module on, and
 * `members:view` and `rush:view` (`useRushEntry`); without them it says why
 * in one line.
 */
export function ProspectScreen({ candidateId }: { candidateId: string }) {
  const entry = useRushEntry();
  const pipeline = useRushPipeline({ enabled: entry.show });
  const mover = useRecruitmentMover();
  const gone = useGoneAfterRecheck(candidateId, pipeline, (read, id) =>
    read.candidates.some((c) => c.id === id),
  );
  const data = pipeline.data;
  const candidate = data?.candidates.find((c) => c.id === candidateId) ?? null;

  if (!candidate || !data || !entry.show) {
    let body: ReactNode;
    if (!entry.settled) {
      body = <Loading />;
    } else if (!entry.show) {
      body = (
        <EmptyLine
          line={
            entry.access.view
              ? RUSH_BOARD_WORDS.off(entry.term)
              : RUSH_BOARD_WORDS.cantSee(entry.term)
          }
        />
      );
    } else if (!data) {
      body = pipeline.isError ? (
        <ErrorCard
          title={RUSH_BOARD_WORDS.cantLoad}
          error={pipeline.error}
          retrying={pipeline.isFetching}
          onRetry={() => void pipeline.refetch()}
        />
      ) : (
        <Loading />
      );
    } else {
      body = gone ? <EmptyLine line={RUSH_BOARD_WORDS.gone} /> : <Loading />;
    }
    return (
      <Screen header={<Header lead="back" thing={entry.term} />}>{body}</Screen>
    );
  }

  return (
    <>
      <ProspectBody
        key={candidate.id}
        candidate={candidate}
        stages={data.stages}
        tags={data.tags}
        access={entry.access}
        staleDays={data.stale_days}
        onMove={mover.request}
      />
      <MoveQuestion mover={mover} />
    </>
  );
}

function Loading() {
  return (
    <Skeleton label={RUSH_BOARD_WORDS.loading}>
      <SkeletonRow lead="person" />
      <SkeletonRow lead="none" size="compact" />
    </Skeleton>
  );
}

/**
 * The prospect: in the header their face, name and one line ("Engaged ·
 * Texted by Cole yesterday", "Bid given yesterday"), then the chapter's
 * rating for a role that sees results, Details, and one main button for
 * where they are: the next stage, Mark bid given, Mark joined, Invite to
 * Frapp or Reopen (`useRushProspectPage`). Everything else is behind the
 * header's "...". Under it, the strip that says someone else may be them,
 * with Compare (`duplicate.tsx`), the one that says they are closed, a due
 * follow-up's with Done, then what has happened by day with the newest at
 * the foot, then Log a contact and the note composer.
 *
 * Every write keeps today's gates: the role's key (`access`), and a paid
 * write that is open (`usePaidWriteHold`). Under a hold the main button greys
 * with the reason, and the rest of the writes give way to that one line.
 */
function ProspectBody({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  onMove,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  staleDays: number;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
}) {
  const hold = usePaidWriteHold();
  const chapterName = useCurrentChapter().data?.name ?? null;
  const [details, setDetails] = useState(false);
  const today = rushTodayKey();
  const rating = access.viewResults ? rushRatingSummary(candidate) : null;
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
    icons: ACTION_SYMBOLS,
  });
  const { name, main, invite } = page;

  return (
    <Screen
      fills
      header={
        <Header
          // Plain "Back": it opens from the list and from the chat card.
          lead="back"
          title={name}
          titleIcon={<Face size="medium" name={name} />}
          titleLine={page.meta}
          more={page.more}
        />
      }
    >
      <View style={styles.body}>
        <View style={styles.top}>
          {rating ? <Text style={styles.meta}>{rating}</Text> : null}
          <View style={styles.actions}>
            <Button
              variant="quiet"
              size="base"
              label={PROSPECT_PHONE_WORDS.details}
              onPress={() => setDetails(true)}
            />
            {main ? (
              <Button
                track={main.track}
                variant={main.quiet ? "quiet" : "main"}
                size="base"
                label={main.label}
                unmet={main.unmet}
                pending={main.pending}
                onPress={main.onSelect}
              />
            ) : null}
          </View>
        </View>
        <Thread {...page.threadProps} />
      </View>
      <ProspectDetailsSheet
        open={details}
        onClose={() => setDetails(false)}
        title={PROSPECT_PHONE_WORDS.details}
        {...page.sideProps}
      />
      {access.invite ? (
        <InviteSheet
          open={invite.open}
          onClose={invite.close}
          chapterName={chapterName}
          prospect={invite.prospect}
        />
      ) : null}
    </Screen>
  );
}

/** The thread: the strips, what has happened, Log a contact, the composer. */
function Thread({
  candidate,
  stages,
  access,
  today,
  viewerId,
  viewerName,
  hold,
}: RushProspectThreadProps) {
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
    <View style={styles.thread}>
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
          testID="follow-up-strip"
          symbol="problem"
          lead={strip.lead}
          note={strip.note}
          action={
            thread.canClear ? (
              <Button
                size="base"
                label={WORDS.done}
                pending={thread.clearing}
                onPress={thread.clearFollowUp}
              />
            ) : null
          }
        />
      ) : null}

      <View style={styles.items}>
        <ThreadItems
          candidate={candidate}
          access={access}
          viewerId={viewerId}
          readNotes={thread.readNotes}
          writable={thread.writable}
        />
      </View>

      {thread.notesHidden ? (
        <Text style={styles.meta}>{WORDS.notesHidden}</Text>
      ) : null}
      {thread.holdLine !== null ? (
        <Text style={styles.meta}>{thread.holdLine}</Text>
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
    </View>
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
    <View
      accessibilityLabel={WORDS.thread(candidate.display_name)}
      style={styles.days}
    >
      {days.map((day) => (
        <View key={day.day} style={styles.day}>
          <View style={styles.dayHead}>
            <View style={styles.rule} />
            <Text style={styles.dayWord} accessibilityRole="header">
              {formatWeekdayDay(parseBareDateLocalNoon(day.day))}
            </Text>
            <View style={styles.rule} />
          </View>
          {day.items.map((item) => (
            <ThreadLine
              key={item.id}
              item={item}
              candidate={candidate}
              origin={origin}
              viewerId={viewerId}
              canWrite={access.writeNotes}
              canManage={access.manage}
              writable={writable}
              faces={faces}
            />
          ))}
        </View>
      ))}
    </View>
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
        symbol={candidate.origin === "pnm" ? "checkIn" : "invite"}
        time={formatTimeOfDay(candidate.created_at)}
      >
        {origin}
      </EventLine>
    );
  }
  if (item.kind === "bid") {
    const time = formatTimeOfDay(new Date(item.at).toISOString());
    if (item.vote) {
      return (
        <VoteLine
          symbol={BID_SYMBOLS[item.event]}
          time={time}
          prospect={candidate.display_name}
          what={item.what}
          vote={item.vote}
        />
      );
    }
    return (
      <EventLine symbol={BID_SYMBOLS[item.event]} time={time}>
        {item.who ? (
          <>
            <Text style={styles.eventWho}>{item.who}</Text> {item.what}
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
      symbol={KIND_SYMBOLS[item.contact.kind]}
      time={item.timed ? formatTimeOfDay(item.contact.created_at) : null}
      detail={item.contact.note}
    >
      <Text style={styles.eventWho}>{words.who}</Text> {words.what}
    </EventLine>
  );
}

/**
 * How the chapter voted (#7674): the count for whoever may see it, with a
 * lock unless that is every member. Where the vote shows its names the line
 * has people at its end too, and opens who gave each answer.
 */
function VoteLine({
  symbol,
  time,
  prospect,
  what,
  vote,
}: {
  symbol: SymbolName;
  time: string;
  /** Whose vote it was, for the names' sheet. */
  prospect: string;
  what: string;
  vote: RushThreadVote;
}) {
  const [open, setOpen] = useState(false);
  const line = (
    <EventLine
      symbol={symbol}
      time={time}
      marks={[
        ...(vote.locked ? (["lock"] as const) : []),
        ...(vote.opensNames ? (["people"] as const) : []),
      ]}
    >
      {/* The dot stays with the words before it when the line wraps. */}
      {vote.count ? `${what}\u00a0· ${vote.count}` : what}
    </EventLine>
  );
  if (!vote.opensNames) return line;
  return (
    <>
      <Pressable
        {...pressTag("Prospect: who voted")}
        accessibilityRole="button"
        accessibilityHint={RUSH_BID_VOTE_WORDS.showWhoVoted}
        hitSlop={space[2]}
        onPress={() => setOpen(true)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        {line}
      </Pressable>
      <BidVoteNamesSheet
        of={open ? { nameId: vote.nameId, name: prospect } : null}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** A quiet line in the thread: its symbol, what happened, and when. */
function EventLine({
  symbol,
  time,
  detail,
  marks = [],
  children,
}: {
  symbol: SymbolName;
  time: string | null;
  detail?: string | null;
  /** Small symbols at its end, before the time (a vote's lock). */
  marks?: readonly SymbolName[];
  children: ReactNode;
}) {
  return (
    <View style={styles.event}>
      <Symbol name={symbol} size="small" tint={color.textMuted} />
      <View style={styles.words}>
        <Text style={styles.eventLine}>{children}</Text>
        {detail ? <Text style={styles.meta}>{detail}</Text> : null}
      </View>
      {marks.map((mark) => (
        <Symbol key={mark} name={mark} size="small" tint={color.textMuted} />
      ))}
      {time ? <Text style={styles.time}>{time}</Text> : null}
    </View>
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
  const { editing, setEditing, setDeleting, save } = line;
  const entries: MenuEntry[] = line.actions.map(({ action, ...entry }) => ({
    ...entry,
    icon: NOTE_ACTION_SYMBOLS[action],
  }));

  return (
    <View style={styles.note}>
      {face}
      <View style={styles.words}>
        <Text style={styles.meta}>
          <Text style={styles.author}>{note.author_name}</Text>
          {`  ${formatTimeOfDay(note.created_at)}`}
          {line.edited ? `  ${WORDS.edited}` : ""}
        </Text>
        {editing !== null ? (
          <View style={styles.editing}>
            <TextArea
              accessibilityLabel={WORDS.editNote}
              value={editing}
              autoFocus
              maxLength={RUSH_NOTE_MAX}
              onChangeText={setEditing}
            />
            <View style={styles.editActions}>
              <Button
                size="base"
                label={WORDS.cancel}
                onPress={() => setEditing(null)}
              />
              <Button
                size="base"
                variant="main"
                label={WORDS.save}
                pending={line.saving}
                unmet={line.unmet}
                onPress={save}
              />
            </View>
          </View>
        ) : (
          <Text style={styles.noteBody} selectable>
            {note.body}
          </Text>
        )}
      </View>
      {editing === null ? (
        <MoreMenu
          size="base"
          label={WORDS.noteMenu(note.author_name)}
          entries={entries}
        />
      ) : null}
      <Dialog
        open={line.deleting}
        onClose={() => setDeleting(false)}
        title={WORDS.deleteQuestion}
        line={WORDS.deleteLine(mine, note.author_name)}
        actions={
          <>
            <Button
              size="base"
              variant="quiet"
              label={WORDS.cancel}
              onPress={() => setDeleting(false)}
            />
            <Button
              size="base"
              variant="danger"
              label={WORDS.deleteNote}
              pending={line.removing}
              onPress={line.remove}
            />
          </>
        }
      />
    </View>
  );
}

/**
 * The note composer (`rush:notes`): a field and send. A half-written note
 * is kept per prospect, so opening another prospect and coming back finds
 * it.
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

  return (
    <View style={styles.composer}>
      <View style={styles.words}>
        <TextArea
          accessibilityLabel={WORDS.noteLabel(candidate.display_name)}
          placeholder={WORDS.notePlaceholder(candidate.display_name)}
          value={draft}
          maxLength={RUSH_NOTE_MAX}
          onChangeText={setDraft}
        />
      </View>
      <IconButton
        size="base"
        symbol="send"
        tone={body ? "on" : "plain"}
        label={WORDS.addNote}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, gap: space[5] },
  top: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  words: { flex: 1, minWidth: 0 },
  meta: { ...text("meta"), color: color.textMuted },
  // At the trailing edge, on the rating's line while the words fit.
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space[2],
    marginLeft: "auto",
  },
  thread: {
    flexGrow: 1,
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  // A short thread stands at the foot, over the composer, as web's does.
  items: { flexGrow: 1, justifyContent: "flex-end" },
  days: { gap: space[3] },
  day: { gap: space[2.5] },
  dayHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.line,
  },
  dayWord: { ...text("meta", "semibold"), color: color.textMuted },
  pressed: { opacity: opacity.pressed },
  event: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  eventLine: { ...text("label"), color: color.text },
  eventWho: { ...text("label", "semibold"), color: color.text },
  time: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  note: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
  author: { ...text("label", "semibold"), color: color.text },
  noteBody: { ...text("body"), color: color.text },
  editing: { gap: space[2], paddingTop: space[1] },
  editActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
});
