"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { HoldContent } from "../ui/content-ready";
import { SkeletonLine } from "../ui/states";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { memberLabel, useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import { useMeetingRecording } from "@repo/hooks/use-meetings";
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
  minutesEditorWebHref,
  MEETING_RECORDER_COPY,
  MEETING_RECORDING_FAILURE_COPY,
  notesSaveStatusLine,
} from "@repo/validation";
import { pushAddressHref } from "@/lib/address/address";
import { Button } from "../ui/button";
import { useFailureToast } from "../ui/failure-toast";
import { TextArea } from "../ui/field";
import { growField } from "../ui/grow-field";
import { LinkButton } from "../ui/section-header";
import { Picker, type PickerOption } from "../ui/picker";
import { S } from "../ui/symbol";
import { cn } from "../ui/cn";
import { FOCUS_CLASS, REACH_CLASS } from "../ui/focus";
import { errorToast, toast } from "../ui/toast";
import { useTranscriptPicker } from "./transcript-upload";

const COPY = MINUTES_NOT_YET_COPY;

/** The event the minutes are for. */
export type MinutesEvent = { id: string; name: string; start: string };

/** Opens minutes in the one-page editor (`/events?minutes=<id>`, 3B6). */
export function openMinutesEditor(meetingId: string): void {
  pushAddressHref(minutesEditorWebHref(meetingId));
}

/**
 * The minutes' slot on an event's page while there are no posted minutes
 * (cutover 3B5, #7281; R15Meetings, "A meeting with no minutes yet, for a
 * member" and "The same meeting, for whoever takes the minutes"; R7Phones
 * for the drafting steps). What it says, and for whom, is
 * `useMinutesNotYet`, which the phone's `minutes-not-yet.tsx` reads too:
 *
 * - a member who can't open them: Minutes · Not posted yet, and Ask for
 *   them, which reads Asked after a press;
 * - someone else is writing them: the row says who, and offers nothing;
 * - whoever takes the minutes: the start card (notes, Draft the minutes,
 *   Upload a meeting transcript, Own notes only, the note-takers);
 * - their own minutes being drafted: one status row; written but not posted:
 *   Minutes · Draft · Not posted yet, and Open.
 */
export function MinutesNotYet({
  event,
  startElsewhere = false,
}: {
  event: MinutesEvent;
  /**
   * The head's Start minutes starts them while the meeting is on (Paul,
   * 2026-12-15: one way to start, no empty box), so no start card then.
   */
  startElsewhere?: boolean;
}) {
  const state = useMinutesNotYet(event.id);
  // The card that started the minutes stays the same card while the page
  // catches up with them: re-keyed, or dropped for a loading pass, it would
  // lose the box's words and its focus.
  const [startedHere, setStartedHere] = useState<string | null>(null);
  // Minutes nobody has started are one quiet line until it is pressed
  // (Paul, 2026-12-16: "the minutes is also way too prominent").
  const [opened, setOpened] = useState(false);
  const shown: MinutesNotYetState =
    startedHere && (state.status === "loading" || state.status === "hidden")
      ? {
          status: "start",
          meetingId: startedHere,
          role: "author",
          authorName: null,
        }
      : state;
  if (
    startElsewhere &&
    !startedHere &&
    (shown.status === "start" || shown.status === "loading")
  ) {
    return null;
  }
  switch (shown.status) {
    case "hidden":
      return null;
    case "loading":
      // Their own draft is a row or a card, so its place is a row's height.
      if (shown.own) {
        return (
          <div
            role="status"
            aria-busy="true"
            aria-label={COPY.loading}
            className="fr:flex fr:min-h-row fr:items-center fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset"
          >
            <SkeletonLine width="short" />
            <HoldContent />
          </div>
        );
      }
      return (
        // As tall as the line most events get here (`TakeNotesLine`), so
        // nothing under it moves when it lands.
        <div
          role="status"
          aria-busy="true"
          aria-label={COPY.loading}
          className="fr:flex fr:h-lh fr:box-content fr:items-center fr:py-1 fr:text-label"
        >
          <SkeletonLine width="short" />
          {/* The event's page isn't all there yet (#7604). */}
          <HoldContent />
        </div>
      );
    case "ask":
      return <AskRow state={shown} />;
    case "others":
      return <MinutesRow line={shown.line} />;
    case "draft":
      return (
        <MinutesRow
          line={COPY.draftRow}
          trailing={
            <Button size="small" onClick={() => openMinutesEditor(shown.meetingId)}>
              {COPY.open}
            </Button>
          }
        />
      );
    case "drafting":
      return <DraftingCard />;
    case "start":
      if (
        shown.role === "author" &&
        shown.meetingId === null &&
        !startedHere &&
        !opened
      ) {
        return <TakeNotesLine onOpen={() => setOpened(true)} />;
      }
      return (
        <StartCard
          // Keyed by whose card it is, never by the minutes' id: the id
          // arrives with the first keystroke, and a new key would remount
          // the card mid-sentence. `useMinutesStartCard` takes the id as it
          // comes without seeding the box again.
          key={`${event.id}:${shown.role}`}
          event={event}
          meetingId={shown.meetingId}
          role={shown.role}
          authorName={shown.authorName}
          onStarted={(id) => setStartedHere(id)}
          focusOnOpen={opened}
        />
      );
  }
}

/**
 * Minutes nobody has started, for whoever may write them: one quiet line
 * under the event's when and where, with their kind of symbol, as Google
 * Calendar's event offers "Take meeting notes". A press opens the start card
 * in its place, its box ready to type in. Nothing starts until a word is
 * typed or a button pressed, as before.
 */
function TakeNotesLine({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fr:-mx-2 fr:flex fr:w-fit fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-2 fr:py-1 fr:font-sans fr:text-label fr:font-medium fr:text-text-muted fr:transition-colors fr:hover:bg-fill-hover fr:hover:text-text",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
    >
      <S.minutes aria-hidden="true" className="fr:size-icon fr:shrink-0" />
      {COPY.takeNotes}
    </button>
  );
}

/** Minutes, where they stand, and at most one action (R15Meetings). */
function MinutesRow({
  line,
  trailing,
}: {
  line: string;
  trailing?: ReactNode;
}) {
  return (
    <section
      aria-label={COPY.heading}
      className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2"
    >
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:truncate fr:text-body fr:font-semibold fr:text-text">
          {COPY.heading}
        </p>
        <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
          {line}
        </p>
      </div>
      {trailing}
    </section>
  );
}

function AskRow({ state }: { state: Extract<MinutesNotYetState, { status: "ask" }> }) {
  // Asked shows at once, while the ask is out and after it lands.
  const [askedHere, setAskedHere] = useState(false);
  const asked = state.requested || askedHere;
  return (
    <MinutesRow
      line={COPY.notPosted}
      trailing={
        asked ? (
          <Button size="small" disabled aria-label={COPY.askedLabel}>
            {COPY.asked}
          </Button>
        ) : (
          <Button
            size="small"
            pending={state.asking}
            onClick={async () => {
              setAskedHere(true);
              try {
                const sent = await state.ask();
                toast({
                  line: sent.pinged
                    ? MINUTES_REQUEST_COPY.sentBody
                    : MINUTES_REQUEST_COPY.heldBody,
                });
              } catch (error) {
                setAskedHere(false);
                errorToast({
                  line: failureLine(error, COPY.askFailed),
                  track: "minutes-not-yet: ask failed",
                });
              }
            }}
          >
            {COPY.ask}
          </Button>
        )
      }
    />
  );
}

/**
 * Drafting the minutes, as one row (#8045; the phone recorder's status
 * row): a symbol, "Drafting minutes", and that a notification comes when
 * they are ready (the server's "Minutes drafted" push). A draft that failed
 * returns to the start card, which says why and keeps the notes.
 */
function DraftingCard() {
  const words = MEETING_RECORDER_COPY.status;
  return (
    <section
      aria-label={COPY.heading}
      aria-live="polite"
      className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2"
    >
      <S.minutes aria-hidden="true" className="fr:size-icon fr:shrink-0 fr:text-text-muted" />
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {words.drafting}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{words.draftingNote}</p>
      </div>
    </section>
  );
}

const selectionOf = (field: HTMLTextAreaElement) =>
  [field.selectionStart, field.selectionEnd] as const;

/**
 * The start card (R15Meetings, "The same meeting, for whoever takes the
 * minutes"): the notes box, saved as typing rests; Draft the minutes, grey
 * until there are notes; Upload a meeting transcript, which goes under the
 * notes and drafts (#8045); Own notes only at the trailing edge; and who
 * else takes notes. A note-taker someone added sees
 * the box only, under whose minutes it feeds.
 */
function StartCard({
  event,
  meetingId,
  role,
  authorName,
  onStarted,
  focusOnOpen = false,
}: {
  event: MinutesEvent;
  meetingId: string | null;
  role: "author" | "note_taker";
  authorName: string | null;
  onStarted: (id: string) => void;
  /** Opened from Take meeting notes: the box takes the typing at once. */
  focusOnOpen?: boolean;
}) {
  const card = useMinutesStartCard({
    eventId: event.id,
    eventName: event.name,
    eventStart: event.start,
    meetingId,
    role,
  });
  useFailureToast(card.failure, {
    track: "minutes-not-yet: failed",
    retry: card.retry,
  });
  const author = role === "author";
  const transcript = useTranscriptPicker((text) => void card.addTranscript(text));
  // A recording the phone made for these minutes, while it is sent and
  // written out, or why it failed: the line Upload a recording drew before it
  // was removed (#8045 step 5).
  const recordingRead = useMeetingRecording(card.meetingId, { enabled: author });
  const recordingLine = recordingStatusLine(recordingRead.data ?? null);
  const box = useRef<HTMLTextAreaElement | null>(null);
  // Notes written elsewhere can arrive under the words being typed (#8475).
  // The browser puts the caret at the end of a value it is handed, so it goes
  // back to where the typing was.
  const caret = useRef<readonly [number, number]>([0, 0]);
  useLayoutEffect(() => {
    const field = box.current;
    growField(field);
    if (!field || field !== document.activeElement) return;
    const [from, to] = caret.current;
    if (field.selectionStart !== from || field.selectionEnd !== to) {
      field.setSelectionRange(from, to);
    }
  }, [card.notes]);

  // The card made the minutes: the slot keeps this card for them.
  const started = card.meetingId;
  useEffect(() => {
    if (started && !meetingId) onStarted(started);
  }, [started, meetingId, onStarted]);

  // Closing the tab with words still waiting to save asks first; leaving
  // inside the app sends them as the card goes (`useNotesAutosave`).
  const unsaved = card.unsaved;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const status = notesSaveStatusLine(card.saveStatus);
  return (
    <section
      aria-label={COPY.heading}
      className="fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-4"
    >
      <h2 className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
        {author || !authorName ? COPY.heading : COPY.takingNotesFor(authorName)}
      </h2>
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <TextArea
          ref={box}
          autoFocus={focusOnOpen}
          aria-label={COPY.notesLabel}
          placeholder={COPY.notesPlaceholder}
          value={card.notes}
          aria-busy={card.loadingNotes ? true : undefined}
          // Words typed before the saved notes arrive would be saved over them.
          disabled={card.loadingNotes}
          onSelect={(event) => {
            caret.current = selectionOf(event.currentTarget);
          }}
          onChange={(change) => {
            caret.current = selectionOf(change.target);
            card.clearProblem();
            card.change(change.target.value);
          }}
        />
        <p
          aria-live="polite"
          className="fr:m-0 fr:min-h-4 fr:text-meta fr:text-text-muted"
        >
          {status}
        </p>
      </div>
      {author ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          <Button
            size="small"
            variant="main"
            unmet={
              card.canDraft || card.drafting
                ? null
                : card.notes.trim()
                  ? MEETING_DRAFT_OFF_WORD
                  : MEETING_NOTES_COPY.emptyWord
            }
            pending={card.drafting}
            onClick={() => void card.draft()}
          >
            {COPY.draft}
          </Button>
          <Button
            size="small"
            // Held while the notes load or a draft runs; grey with Draft's
            // word when the chapter has drafting off.
            pending={card.addingTranscript || card.drafting || card.loadingNotes}
            unmet={
              card.canAddTranscript ||
              card.addingTranscript ||
              card.drafting ||
              card.loadingNotes
                ? null
                : MEETING_DRAFT_OFF_WORD
            }
            onClick={transcript.open}
          >
            {COPY.uploadTranscript}
          </Button>
          <LinkButton
            className="fr:ml-auto"
            disabled={card.starting}
            onClick={async () => {
              const id = await card.byHand();
              if (id) openMinutesEditor(id);
            }}
          >
            {COPY.byHand}
          </LinkButton>
        </div>
      ) : null}
      {card.problem ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {card.problem}
        </p>
      ) : null}
      {author ? <NoteTakers card={card} /> : null}
      {author && recordingLine ? (
        <p aria-live="polite" className="fr:m-0 fr:text-meta fr:text-text-muted">
          {recordingLine}
        </p>
      ) : null}
      {author ? transcript.input : null}
    </section>
  );
}

/** Where a server recording stands, in the phone recorder's status words. */
function recordingStatusLine(
  recording: { status: string; failure_message?: string | null } | null,
): string | null {
  const words = MEETING_RECORDER_COPY.status;
  switch (recording?.status) {
    case "uploading":
      return words.sending(null);
    case "transcribing":
      return `${words.drafting}. ${words.draftingNote}`;
    case "failed":
      return recording.failure_message ?? MEETING_RECORDING_FAILURE_COPY.failed;
    default:
      return null;
  }
}

/** Note-takers · Only you, and Add a note-taker for whoever may. */
function NoteTakers({ card }: { card: ReturnType<typeof useMinutesStartCard> }) {
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const taken = useMemo(() => new Set(card.takerIds), [card.takerIds]);
  const options = useMemo<PickerOption<string>[]>(
    () =>
      Object.keys(byId)
        .filter((userId) => userId !== viewerId && !taken.has(userId))
        .map((userId) => ({
          value: userId,
          label: memberLabel(byId[userId], userId),
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [byId, viewerId, taken],
  );
  return (
    <div className="fr:flex fr:min-h-control-small fr:items-center fr:gap-3 fr:border-t fr:border-line fr:pt-3 fr:text-label">
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-text-muted">
        {COPY.noteTakers}
        <span aria-hidden="true"> · </span>
        <span className="fr:text-text">{card.noteTakersLine}</span>
      </p>
      {card.canAddNoteTaker && options.length > 0 ? (
        <Picker
          size="chip"
          align="end"
          placeholder={COPY.addNoteTaker}
          value={null}
          options={options}
          onChange={(userId) => void card.addNoteTaker(userId)}
        />
      ) : null}
    </div>
  );
}
