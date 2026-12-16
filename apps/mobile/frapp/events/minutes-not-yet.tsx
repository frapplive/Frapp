import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChapterRoster,
  useMeetingRecorderAvailability,
  useViewerUserId,
} from "@repo/hooks";
import {
  useMinutesNotYet,
  useMinutesStartCard,
  type MinutesNotYet as MinutesNotYetState,
} from "@repo/hooks/minutes-not-yet";
import {
  MEETING_DRAFT_OFF_WORD,
  MEETING_NOTES_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_REQUEST_COPY,
  memberLabel,
  notesSaveStatusLine,
} from "@repo/validation";
import { minutesPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { TextArea } from "../ui/field";
import { PickerList, type PickerOption } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { Skeleton, SkeletonRow } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * A meeting with no posted minutes, on its event's screen (cutover 3B5,
 * #7281; R15Meetings "No minutes yet, on the phone", R7Phones 7). Web's
 * `MinutesNotYet` (`apps/web/frapp/events/minutes-not-yet.tsx`), in its
 * order and words. Which state shows, and for whom, is `useMinutesNotYet`
 * (`@repo/hooks/minutes-not-yet`), which web reads too.
 *
 * The phone's start card offers Record where web offers Upload a recording,
 * and only where a recording made now could be written out; otherwise
 * Write them by hand is the way.
 *
 * `onUnsavedNotes` tells the screen while notes typed in the start card wait
 * to be stored, so its way back can ask first.
 */
export function MinutesNotYet({
  eventId,
  eventName,
  eventStart,
  onUnsavedNotes,
  onRecord,
  startElsewhere = false,
}: {
  eventId: string;
  eventName: string;
  eventStart: string;
  onUnsavedNotes?: (unsaved: boolean) => void;
  /**
   * Record: the page records it in place (#8045), handed the minutes while
   * they start. Without it the card offers no Record.
   */
  onRecord?: (minutes: Promise<string | null>) => void;
  /**
   * The page starts the minutes from its bar while the meeting is on, or
   * is recording them: no start card beside it (Paul, 2026-12-15: one way
   * to start, no empty box).
   */
  startElsewhere?: boolean;
}) {
  const state = useMinutesNotYet(eventId);
  if (startElsewhere && (state.status === "start" || state.status === "loading")) {
    return null;
  }
  return (
    <MinutesNotYetSlot
      state={state}
      eventId={eventId}
      eventName={eventName}
      eventStart={eventStart}
      onUnsavedNotes={onUnsavedNotes}
      onRecord={onRecord}
    />
  );
}

function MinutesNotYetSlot({
  state,
  eventId,
  eventName,
  eventStart,
  onUnsavedNotes,
  onRecord,
}: {
  state: MinutesNotYetState;
  eventId: string;
  eventName: string;
  eventStart: string;
  onUnsavedNotes?: (unsaved: boolean) => void;
  onRecord?: (minutes: Promise<string | null>) => void;
}) {
  const router = useRouter();
  switch (state.status) {
    case "hidden":
      return null;
    case "loading":
      return (
        <Skeleton label={MINUTES_NOT_YET_COPY.loading}>
          <Group>
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      );
    case "others":
      return (
        <Group>
          <Row title={MINUTES_NOT_YET_COPY.heading} meta={state.line} />
        </Group>
      );
    case "ask":
      return <AskRow state={state} />;
    case "draft":
      return (
        <Group>
          <Row
            title={MINUTES_NOT_YET_COPY.heading}
            meta={MINUTES_NOT_YET_COPY.draftRow}
            onOpen={() => router.push(minutesPath(state.meetingId))}
            trailing={
              <Button
                size="base"
                label={MINUTES_NOT_YET_COPY.open}
                onPress={() => router.push(minutesPath(state.meetingId))}
              />
            }
          />
        </Group>
      );
    case "drafting":
      return <DraftingCard state={state} />;
    case "start":
      return (
        <StartCard
          // Keyed by whose card it is, never by the minutes' id: the id
          // arrives with the first keystroke, and a new key would remount
          // the card mid-sentence and drop the keyboard. `useMinutesStartCard`
          // takes the id as it comes without seeding the box again.
          key={`${eventId}:${state.role}`}
          eventId={eventId}
          eventName={eventName}
          eventStart={eventStart}
          meetingId={state.meetingId}
          role={state.role}
          authorName={state.authorName}
          onUnsavedNotes={onUnsavedNotes}
          onRecord={onRecord}
        />
      );
  }
}

/** Minutes · Not posted yet, and Ask for them, which reads Asked after. */
function AskRow({
  state,
}: {
  state: Extract<MinutesNotYetState, { status: "ask" }>;
}) {
  // Asked shows at once, before the read that says so comes back.
  const [asked, setAsked] = useState(false);
  const done = state.requested || asked;
  const ask = async () => {
    try {
      const sent = await state.ask();
      setAsked(true);
      toast({
        line: sent.pinged
          ? MINUTES_REQUEST_COPY.sentBody
          : MINUTES_REQUEST_COPY.heldBody,
      });
    } catch {
      toast({ line: MINUTES_NOT_YET_COPY.askFailed });
    }
  };
  return (
    <Group>
      <Row
        title={MINUTES_NOT_YET_COPY.heading}
        meta={MINUTES_NOT_YET_COPY.notPosted}
        trailing={
          done ? (
            <Button
              size="base"
              label={MINUTES_NOT_YET_COPY.asked}
              accessibilityLabel={MINUTES_NOT_YET_COPY.askedLabel}
              unmet={MINUTES_NOT_YET_COPY.askedWord}
              onPress={() => undefined}
            />
          ) : (
            <Button
              size="base"
              label={MINUTES_NOT_YET_COPY.ask}
              pending={state.asking}
              onPress={() => void ask()}
            />
          )
        }
      />
    </Group>
  );
}

const STEP_SYMBOL: Record<"done" | "now" | "next", SymbolName> = {
  done: "done",
  now: "waiting",
  next: "unread",
};

const STEP_WORD = {
  done: MINUTES_NOT_YET_COPY.stepDone,
  now: MINUTES_NOT_YET_COPY.stepNow,
  next: MINUTES_NOT_YET_COPY.stepNext,
} as const;

/** Drafting the minutes: when it started, and the steps (R7Phones 7). */
function DraftingCard({
  state,
}: {
  state: Extract<MinutesNotYetState, { status: "drafting" }>;
}) {
  return (
    <View style={styles.card}>
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          {MINUTES_NOT_YET_COPY.drafting}
        </Text>
        {state.startedLine ? (
          <Text style={styles.meta}>{state.startedLine}</Text>
        ) : null}
      </View>
      <View style={styles.steps}>
        {state.steps.map((step) => (
          <View
            key={step.label}
            accessible
            accessibilityLabel={`${step.label}, ${STEP_WORD[step.state]}`}
            style={styles.step}
          >
            <Symbol
              name={STEP_SYMBOL[step.state]}
              size="small"
              tint={step.state === "done" ? color.ok : color.textMuted}
            />
            <Text
              style={[
                styles.stepLabel,
                step.state === "next" && styles.stepNext,
              ]}
            >
              {step.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The start card (R15Meetings, "The same meeting, for whoever takes the
 * minutes"): the notes box, Draft the minutes (grey until there are notes),
 * Record, Write them by hand, and the note-takers. A note-taker someone
 * added gets the notes box only.
 */
function StartCard({
  eventId,
  eventName,
  eventStart,
  meetingId,
  role,
  authorName,
  onUnsavedNotes,
  onRecord,
}: {
  eventId: string;
  eventName: string;
  eventStart: string;
  meetingId: string | null;
  role: "author" | "note_taker";
  authorName: string | null;
  onUnsavedNotes?: (unsaved: boolean) => void;
  onRecord?: (minutes: Promise<string | null>) => void;
}) {
  const router = useRouter();
  const card = useMinutesStartCard({
    eventId,
    eventName,
    eventStart,
    meetingId,
    role,
  });
  const author = role === "author";
  const recorder = useMeetingRecorderAvailability({ enabled: author });
  const recordable =
    author &&
    !!recorder.data &&
    recorder.data.available &&
    recorder.data.blocked !== "chapter_off";
  const [picking, setPicking] = useState(false);

  const unsaved = card.unsaved;
  useEffect(() => {
    onUnsavedNotes?.(unsaved);
  }, [unsaved, onUnsavedNotes]);
  useEffect(() => () => onUnsavedNotes?.(false), [onUnsavedNotes]);

  const saveLine = notesSaveStatusLine(card.saveStatus);
  const draftUnmet =
    card.canDraft || card.drafting
      ? null
      : card.notes.trim()
        ? MEETING_DRAFT_OFF_WORD
        : MEETING_NOTES_COPY.emptyWord;

  const byHand = async () => {
    const id = await card.byHand();
    if (id) router.push(minutesPath(id));
  };
  // The page records it in place, its notice open from the press while
  // the minutes start, as the Minutes bar's Record does (#8045).
  const record = () => onRecord?.(card.byHand());

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>
        {author || !authorName
          ? MINUTES_NOT_YET_COPY.heading
          : MINUTES_NOT_YET_COPY.takingNotesFor(authorName)}
      </Text>
      <TextArea
        value={card.notes}
        onChangeText={(typed) => {
          card.clearProblem();
          card.change(typed);
        }}
        placeholder={MINUTES_NOT_YET_COPY.notesPlaceholder}
        accessibilityLabel={MINUTES_NOT_YET_COPY.notesLabel}
        disabled={card.loadingNotes}
      />
      {saveLine ? <Text style={styles.meta}>{saveLine}</Text> : null}
      {card.problem ? (
        <Text accessibilityRole="alert" style={styles.problem}>
          {card.problem}
        </Text>
      ) : null}
      {author ? (
        <View style={styles.actions}>
          <Button
            variant="main"
            size="base"
            label={MINUTES_NOT_YET_COPY.draft}
            unmet={draftUnmet}
            pending={card.drafting}
            onPress={() => void card.draft()}
          />
          {recordable && onRecord ? (
            <Button
              size="base"
              label={MINUTES_NOT_YET_COPY.record}
              pending={card.starting}
              onPress={record}
            />
          ) : null}
          <View style={styles.fill} />
          <LinkButton
            label={MINUTES_NOT_YET_COPY.byHand}
            disabled={card.starting}
            onPress={() => void byHand()}
          />
        </View>
      ) : null}
      {author ? (
        <View style={styles.takers}>
          <Text style={styles.meta} numberOfLines={1}>
            {`${MINUTES_NOT_YET_COPY.noteTakers} · ${card.noteTakersLine}`}
          </Text>
          {card.canAddNoteTaker ? (
            <LinkButton
              size="meta"
              label={MINUTES_NOT_YET_COPY.addNoteTaker}
              onPress={() => setPicking(true)}
            />
          ) : null}
        </View>
      ) : null}
      {author ? (
        <NoteTakerSheet
          open={picking}
          onClose={() => setPicking(false)}
          leaveOut={card.takerIds}
          onPick={async (userId) => {
            setPicking(false);
            await card.addNoteTaker(userId);
          }}
        />
      ) : null}
    </View>
  );
}

/** Add a note-taker: the chapter's members, but whoever already takes notes. */
function NoteTakerSheet({
  open,
  onClose,
  leaveOut,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  leaveOut: readonly string[];
  onPick: (userId: string) => void;
}) {
  const roster = useChapterRoster({ enabled: open });
  const viewerId = useViewerUserId();
  const options = useMemo<PickerOption<string>[]>(
    () =>
      (roster.data ?? [])
        .filter(
          (member) =>
            member.user_id !== viewerId && !leaveOut.includes(member.user_id),
        )
        .map((member) => ({
          value: member.user_id,
          label: memberLabel(member.display_name, member.user_id),
          detail: member.title ?? undefined,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [roster.data, viewerId, leaveOut],
  );
  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={onClose}
      title={MINUTES_NOT_YET_COPY.addNoteTaker}
      height="tall"
    >
      <PickerList<string> value={null} options={options} onPick={onPick} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[2.5],
  },
  heading: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  problem: { ...text("meta"), color: color.bad },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[2],
  },
  fill: { flex: 1 },
  takers: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    justifyContent: "space-between",
  },
  steps: { gap: space[1.5] },
  step: { flexDirection: "row", alignItems: "center", gap: space[2] },
  stepLabel: { ...text("label"), color: color.text },
  stepNext: { color: color.textMuted },
});
