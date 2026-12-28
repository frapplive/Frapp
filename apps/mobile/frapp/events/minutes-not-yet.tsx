import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChapterRoster,
  useMeetingRecorderAvailability,
  useViewerUserId,
} from "@repo/hooks";
import { couldWriteOut } from "@repo/hooks/recorder-row-view";
import {
  useMinutesNotYet,
  useMinutesStartCard,
  type MinutesNotYet as MinutesNotYetState,
} from "@repo/hooks/minutes-not-yet";
import type { WhoChoice } from "@repo/hooks/event-who-choices";
import {
  MEETING_DRAFT_OFF_WORD,
  MEETING_NOTES_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_REQUEST_COPY,
  memberLabel,
  notesSaveStatusLine,
} from "@repo/validation";
import { minutesPath } from "../shell/places";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { TextArea } from "@repo/ui/phone/field";
import { WhoFinder } from "../calendar/who-finder";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { EdgeTaken } from "@repo/ui/phone/edge";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { StatusRow } from "../minutes/recorder-parts";
import { pickTranscriptText } from "../minutes/pick-transcript";

/**
 * A meeting with no posted minutes, on its event's screen (cutover 3B5,
 * #7281; R15Meetings "No minutes yet, on the phone", R7Phones 7). Web's
 * `MinutesNotYet` (`apps/web/frapp/events/minutes-not-yet.tsx`), in its
 * order and words. Which state shows, and for whom, is `useMinutesNotYet`
 * (`@repo/hooks/minutes-not-yet`), which web reads too.
 *
 * The phone's start card offers Record where a recording made now could be
 * written out, which web can't yet (#8011); both offer Upload a
 * transcript and Own notes only (Paul, 2026-12-15, #8045).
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
  if (
    startElsewhere &&
    (state.status === "start" || state.status === "loading")
  ) {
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
                size="small"
                label={MINUTES_NOT_YET_COPY.open}
                onPress={() => router.push(minutesPath(state.meetingId))}
              />
            }
          />
        </Group>
      );
    case "drafting":
      return <DraftingCard />;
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
    } catch (error) {
      errorToast({
        line: failureLine(error, MINUTES_NOT_YET_COPY.askFailed),
        track: "minutes-not-yet: ask failed",
      });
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
              size="small"
              label={MINUTES_NOT_YET_COPY.asked}
              says={MINUTES_NOT_YET_COPY.askedLabel}
              unmet={MINUTES_NOT_YET_COPY.askedWord}
              onPress={() => undefined}
            />
          ) : (
            <Button
              size="small"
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

/**
 * Drafting the minutes, as one row (#8045): the recorder's status row, so a
 * draft from notes or a transcript reads like one from a recording. A draft
 * that failed returns to the start card, which says why and keeps the notes.
 */
function DraftingCard() {
  return (
    <View style={styles.card}>
      <StatusRow status={{ kind: "drafting" }} />
    </View>
  );
}

/**
 * The start card (R15Meetings, "The same meeting, for whoever takes the
 * minutes"): the notes box, Draft the minutes (grey until there are notes),
 * Record, Upload a transcript (it goes under the notes and drafts,
 * #8045), Own notes only, and the note-takers. A note-taker someone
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
  useFailureToast(card.failure, {
    track: "minutes-not-yet: failed",
    retry: card.retry,
  });
  const author = role === "author";
  const recorder = useMeetingRecorderAvailability({ enabled: author });
  // Offered at the AI limit too: this phone keeps what can't be written out.
  const recordable = author && couldWriteOut(recorder.data ?? null);
  // Where "Add note-taker" stood as it was pressed: the people open there.
  const addTaker = useRef<View>(null);
  const [picking, setPicking] = useState<Box | null>(null);
  const takers = useNoteTakerChoices(
    author && card.canAddNoteTaker,
    card.takerIds,
  );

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
  const uploadTranscript = async () => {
    const text = await pickTranscriptText();
    if (text) await card.addTranscript(text);
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>
        {author || !authorName
          ? MINUTES_NOT_YET_COPY.heading
          : MINUTES_NOT_YET_COPY.takingNotesFor(authorName)}
      </Text>
      {card.notesError ? (
        // The start card has its own inset.
        <EdgeTaken.Provider value>
          <ErrorCard
            title={MINUTES_NOT_YET_COPY.notesLoadFailed}
            error={card.notesError}
            onRetry={card.retryNotes}
          />
        </EdgeTaken.Provider>
      ) : (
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
      )}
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
            label={MINUTES_NOT_YET_COPY.draft}
            unmet={draftUnmet}
            pending={card.drafting}
            onPress={() => void card.draft()}
          />
          {recordable && onRecord ? (
            <Button
              label={MINUTES_NOT_YET_COPY.record}
              pending={card.starting}
              onPress={record}
            />
          ) : null}
          <Button
            label={MINUTES_NOT_YET_COPY.uploadTranscript}
            // Held while the notes load or a draft runs; grey with Draft's
            // word when the chapter has drafting off.
            pending={
              card.addingTranscript || card.drafting || card.loadingNotes
            }
            unmet={card.transcriptUnmet}
            onPress={() => void uploadTranscript()}
          />
          <View style={styles.fill} />
          <LinkButton
            label={MINUTES_NOT_YET_COPY.byHand}
            disabled={card.starting}
            onPress={() => void byHand()}
          />
        </View>
      ) : null}
      {author && card.noteTakersLine !== null ? (
        <View style={styles.takers}>
          <Text style={styles.meta} numberOfLines={1}>
            {`${MINUTES_NOT_YET_COPY.noteTakers} · ${card.noteTakersLine}`}
          </Text>
          {/* As web: offered while there is someone left to add. */}
          {card.canAddNoteTaker && !takers.none ? (
            <View ref={addTaker} collapsable={false}>
              <LinkButton
                size="meta"
                label={MINUTES_NOT_YET_COPY.addNoteTaker}
                onPress={() => openBeside(addTaker.current, setPicking)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {author ? (
        <NoteTakerFinder
          at={picking}
          onClose={() => setPicking(null)}
          choices={takers.choices}
          loading={takers.loading}
          onPick={async (userId) => {
            setPicking(null);
            await card.addNoteTaker(userId);
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Who can be added as a note-taker: the chapter's members, but you and
 * whoever already takes notes, by name from the roster, which carries no
 * contact details (#1000), as web's picker reads it.
 */
function useNoteTakerChoices(
  enabled: boolean,
  leaveOut: readonly string[],
): { choices: WhoChoice[]; loading: boolean; none: boolean } {
  const roster = useChapterRoster({ enabled });
  const viewerId = useViewerUserId();
  const choices = useMemo<WhoChoice[]>(
    () =>
      (roster.data ?? [])
        .filter(
          (member) =>
            member.user_id !== viewerId && !leaveOut.includes(member.user_id),
        )
        .map((member) => ({
          kind: "person" as const,
          id: member.user_id,
          name: memberLabel(member.display_name, member.user_id),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [roster.data, viewerId, leaveOut],
  );
  return {
    choices,
    loading: roster.isLoading,
    none: roster.isSuccess && choices.length === 0,
  };
}

/**
 * Add a note-taker, found right under the link as every people finder
 * opens under its row (Paul, 2026-12-14). A pick adds them and closes it.
 */
function NoteTakerFinder({
  at,
  onClose,
  choices,
  loading,
  onPick,
}: {
  at: Box | null;
  onClose: () => void;
  choices: readonly WhoChoice[];
  loading: boolean;
  onPick: (userId: string) => void;
}) {
  return (
    <Popover
      wide
      at={at}
      label={MINUTES_NOT_YET_COPY.addNoteTaker}
      onClose={onClose}
    >
      <WhoFinder
        label={MINUTES_NOT_YET_COPY.addNoteTaker}
        peopleOnly
        choices={choices}
        loading={loading}
        picked={() => false}
        onToggle={(choice, on) => {
          if (on) onPick(choice.id);
        }}
      />
    </Popover>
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
});
