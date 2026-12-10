import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  formatTimeOfDay,
  formatWeekdayDay,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushRatingSummary,
  useRushMoveRequest,
  useRushPipeline,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useRushEntry } from "@repo/hooks/rush-entry";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushContactThreadWords,
  rushProspectMeta,
} from "@repo/hooks/rush-prospect";
import {
  rushProspectMoves,
  rushTodayKey,
  useRushNoteComposer,
  useRushNoteLine,
  useRushProspectThread,
  useRushProspectThreadItems,
  useRushProspectViewer,
  type RushNoteAction,
  type RushNoteLineProps,
  type RushProspectThreadProps,
  type RushThreadItemsProps,
  type RushThreadLineProps,
} from "@repo/hooks/rush-prospect-pane";
import { RUSH_NOTE_MAX } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { color, radius, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { TextArea } from "../ui/field";
import { Header } from "../ui/header";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";
import { ProspectStrip, useProspectBid } from "./bid-strip";
import { failed } from "./failed";
import { KIND_SYMBOLS, LogContact } from "./log-contact-sheet";
import { ClosedReasonSheet } from "./move-sheet";
import { ProspectDetailsSheet } from "./prospect-details-sheet";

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
 * `/x/prospect?prospect=<id>`. A prospect the pipeline in hand doesn't hold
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
  const mover = useRushMoveRequest<RushStage>({
    onError: (candidate, error) =>
      toast({
        line: toastLine(
          RUSH_MOVE_WORDS.failed(candidate.display_name),
          errorCopy(error),
        ),
      }),
  });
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
      <Screen
        header={<Header lead="back" backTo={entry.term} thing={entry.term} />}
      >
        {body}
      </Screen>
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
        term={entry.term}
        onMove={mover.request}
      />
      <ClosedReasonSheet
        // A new question opens on no answer.
        key={
          mover.asking
            ? `${mover.asking.candidate.id}:${mover.asking.stages[0]?.key}`
            : "none"
        }
        asking={mover.asking}
        onCancel={mover.cancel}
        onConfirm={mover.confirm}
      />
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
 * The prospect: their face, name, stage and last contact ("Engaged · Texted
 * by Cole yesterday"), the chapter's rating for a role that sees results,
 * and one main button, the bid's (Confirm, Record an answer, Extend again)
 * or Reopen when they have one (`useProspectBid`), else the next stage
 * ("Move to Bid ready"), with Details beside it. Every other move is behind
 * the header's "...", with one Close prospect for the closed stages and
 * Rescind red and last. Under it, the bid's or closing's strip, a due
 * follow-up's strip with Done, then what has happened by day with the
 * newest at the foot, then Log a contact and the note composer.
 *
 * Every write keeps today's gates: the role's key (`access`), and a paid
 * write that is open (`usePaidWriteHold`). Under a hold the main move greys
 * with the reason, and the rest of the writes give way to that one line.
 */
function ProspectBody({
  candidate,
  stages,
  tags,
  access,
  staleDays,
  term,
  onMove,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  access: RushPipelineAccess;
  staleDays: number;
  term: string;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
}) {
  const hold = usePaidWriteHold();
  const writable = hold.hold === null;
  const { viewerId, members, viewerName } = useRushProspectViewer();
  const [details, setDetails] = useState(false);
  const today = rushTodayKey();
  const name = candidate.display_name;
  const meta = rushProspectMeta(candidate, stages, today);
  const rating = access.viewResults ? rushRatingSummary(candidate) : null;

  const bid = useProspectBid({
    candidate,
    stages,
    access,
    viewerId,
    hold: hold.hold,
    onMove,
  });
  const { main: next, moves: targets } = rushProspectMoves({
    candidate,
    stages,
    access,
    writable,
    bidHasAction: bid.action !== null,
  });
  const moves: MenuEntry[] = targets.map((stage) => ({
    label: WORDS.moveTo(stage.label),
    icon: "forward" as const,
    onSelect: () => onMove(candidate, [stage]),
  }));
  const more: MenuEntry[] = [
    ...bid.entries,
    ...moves,
    ...(bid.danger.length > 0 ? ["separator" as const, ...bid.danger] : []),
  ];

  const main =
    bid.action ??
    (next ? (
      <Button
        variant="main"
        size="base"
        label={WORDS.moveTo(next.label)}
        unmet={hold.hold}
        onPress={() => onMove(candidate, [next])}
      />
    ) : null);

  return (
    <Screen
      header={<Header lead="back" backTo={term} thing={name} more={more} />}
    >
      <View style={styles.body}>
        <View style={styles.who}>
          <Face size="large" name={name} />
          <View style={styles.words}>
            <Text
              style={styles.name}
              numberOfLines={2}
              accessibilityRole="header"
            >
              {name}
            </Text>
            <Text style={styles.meta}>{meta}</Text>
            {rating ? <Text style={styles.meta}>{rating}</Text> : null}
          </View>
          <View style={styles.actions}>
            {main}
            <Button
              variant="quiet"
              size="base"
              label={PROSPECT_PHONE_WORDS.details}
              onPress={() => setDetails(true)}
            />
          </View>
        </View>
        <Thread
          candidate={candidate}
          stages={stages}
          access={access}
          today={today}
          viewerId={viewerId}
          viewerName={viewerName}
          hold={hold.hold}
        />
      </View>
      <ProspectDetailsSheet
        open={details}
        onClose={() => setDetails(false)}
        title={PROSPECT_PHONE_WORDS.details}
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
      {bid.dialogs}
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
      <ProspectStrip candidate={candidate} stages={stages} today={today} />
      {strip ? (
        <View style={styles.followUp} testID="follow-up-strip">
          <Symbol name="problem" tint={color.warn} />
          <Text style={styles.stripLine}>
            <Text style={styles.stripLead}>{strip.lead}</Text>
            {strip.note ? ` · ${strip.note}` : null}
          </Text>
          {thread.canClear ? (
            <Button
              size="base"
              label={WORDS.done}
              pending={thread.clearing}
              onPress={thread.clearFollowUp}
            />
          ) : null}
        </View>
      ) : null}

      <ThreadItems
        candidate={candidate}
        access={access}
        viewerId={viewerId}
        readNotes={thread.readNotes}
        writable={thread.writable}
      />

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

/** A quiet line in the thread: its symbol, what happened, and when. */
function EventLine({
  symbol,
  time,
  detail,
  children,
}: {
  symbol: SymbolName;
  time: string | null;
  detail?: string | null;
  children: ReactNode;
}) {
  return (
    <View style={styles.event}>
      <Symbol name={symbol} size="small" tint={color.textMuted} />
      <View style={styles.words}>
        <Text style={styles.eventLine}>{children}</Text>
        {detail ? <Text style={styles.meta}>{detail}</Text> : null}
      </View>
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
  body: { gap: space[5], paddingBottom: space[4] },
  who: { gap: space[3], paddingHorizontal: size.screenInset },
  words: { flex: 1, minWidth: 0 },
  name: { ...text("display", "light"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  thread: { gap: space[3], paddingHorizontal: size.screenInset },
  followUp: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.warnEdge,
    backgroundColor: color.warnWash,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  stripLine: { flex: 1, ...text("label"), color: color.text },
  stripLead: { ...text("label", "semibold"), color: color.text },
  days: { gap: space[3] },
  day: { gap: space[2.5] },
  dayHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.line,
  },
  dayWord: { ...text("meta", "semibold"), color: color.textMuted },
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
