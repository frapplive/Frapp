"use client";

import { HoldContent } from "../ui/content-ready";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { memberLabel, useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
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
  notesSaveStatusLine,
  type MinutesDraftStep,
} from "@repo/validation";
import { pushAddressHref } from "@/lib/address/address";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { TextArea } from "../ui/field";
import { growField } from "../ui/grow-field";
import { LinkButton } from "../ui/section-header";
import { Picker, type PickerOption } from "../ui/picker";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { useRecordingUpload } from "./recording-upload";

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
 *   Upload a recording, Write them by hand, the note-takers);
 * - their own minutes being drafted: the steps; written but not posted:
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
      return (
        <div
          aria-busy="true"
          aria-label={COPY.loading}
          className="fr:min-h-row fr:rounded-group fr:border fr:border-line fr:bg-raised"
        >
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
      return <DraftingCard startedLine={shown.startedLine} steps={shown.steps} />;
    case "start":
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
        />
      );
  }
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
              } catch {
                setAskedHere(false);
                toast({ line: COPY.askFailed });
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

/** Drafting the minutes: when it started, and the steps (R7Phones). */
function DraftingCard({
  startedLine,
  steps,
}: {
  startedLine: string | null;
  steps: readonly MinutesDraftStep[];
}) {
  return (
    <section
      aria-label={COPY.drafting}
      className="fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-4"
    >
      <div>
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {COPY.drafting}
        </p>
        {startedLine ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{startedLine}</p>
        ) : null}
      </div>
      <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
        {steps.map((step) => (
          <li
            key={step.label}
            aria-current={step.state === "now" ? "step" : undefined}
            className={cn(
              "fr:flex fr:items-center fr:gap-2.5 fr:text-label",
              step.state === "next" ? "fr:text-text-faint" : "fr:text-text",
            )}
          >
            <StepMark state={step.state} />
            <span>{step.label}</span>
            <span className="fr:sr-only">
              {step.state === "done"
                ? COPY.stepDone
                : step.state === "now"
                  ? COPY.stepNow
                  : COPY.stepNext}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Done is a tick in green; under way, a part-drawn ring; next, a dim ring. Nothing spins. */
function StepMark({ state }: { state: MinutesDraftStep["state"] }) {
  const Mark =
    state === "done" ? S.done : state === "now" ? S.thinking : S.unread;
  return (
    <Mark
      aria-hidden="true"
      className={cn(
        "fr:size-icon fr:shrink-0",
        state === "done"
          ? "fr:text-ok"
          : state === "next"
            ? "fr:text-text-faint"
            : "fr:text-text",
      )}
    />
  );
}

/**
 * The start card (R15Meetings, "The same meeting, for whoever takes the
 * minutes"): the notes box, saved as typing rests; Draft the minutes, grey
 * until there are notes; Upload a recording; Write them by hand at the
 * trailing edge; and who else takes notes. A note-taker someone added sees
 * the box only, under whose minutes it feeds.
 */
function StartCard({
  event,
  meetingId,
  role,
  authorName,
  onStarted,
}: {
  event: MinutesEvent;
  meetingId: string | null;
  role: "author" | "note_taker";
  authorName: string | null;
  onStarted: (id: string) => void;
}) {
  const card = useMinutesStartCard({
    eventId: event.id,
    eventName: event.name,
    eventStart: event.start,
    meetingId,
    role,
  });
  const author = role === "author";
  const recording = useRecordingUpload({
    meetingId: card.meetingId,
    start: card.byHand,
  });
  const box = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => growField(box.current), [card.notes]);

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
          aria-label={COPY.notesLabel}
          placeholder={COPY.notesPlaceholder}
          value={card.notes}
          aria-busy={card.loadingNotes ? true : undefined}
          onChange={(change) => {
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
          {recording.button}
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
      {author ? recording.line : null}
      {card.problem ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {card.problem}
        </p>
      ) : null}
      {author ? <NoteTakers card={card} /> : null}
      {recording.dialogs}
    </section>
  );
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
