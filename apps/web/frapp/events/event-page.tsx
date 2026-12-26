"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { EventFormDraft } from "@repo/chat-core/event-form";
import {
  useEventMinutes,
  useEventMinutesComing,
  useMinutesPeople,
  type EventMinutes as EventMinutesData,
  type MinutesPeople,
  type MinutesTaskRow,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage as EventPageData,
} from "@repo/hooks/event-page";
import {
  EVENT_HEAD_EDIT_WORDS,
  useEventHeadEdit,
} from "@repo/hooks/event-head-edit";
import {
  MINUTES_BAR_WORDS,
  RECORDING_SCREEN_WORDS,
} from "@repo/hooks/meeting-capture";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import { useMinutesReadersView } from "@repo/hooks/minutes-readers";
import { useEventRecordingNow } from "@repo/hooks/use-meetings";
import { size } from "@repo/theme/tokens";
import { EventTicket } from "@repo/ui/web/event-ticket";
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  MINUTES_DRAFT_COPY,
  WEB_ADDRESS_PARAMS,
  minutesTabAddressValue,
} from "@repo/validation";
import { replaceAddress } from "@/lib/address/address";
import { useAskAboutRow } from "../ask/ask-from";
import { PANEL_MARK, usePanelBack } from "../calendar/calendar-panel";
import { useCalendarMoves } from "../calendar/calendar-moves";
import { SeriesQuestion } from "../calendar/series-question";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { actionFailure, useFailureToast } from "../ui/failure-toast";
import { InPlaceSoon, InPlaceText } from "../ui/in-place";
import type { MenuEntry } from "../ui/menu";
import { RecordBars } from "../ui/record-bars";
import { PaneHeader } from "../ui/pane-header";
import { useElementWidth } from "../ui/element-width";
import { Pane, PaneBody, paneEdgeClass } from "../ui/pane";
import { EmptyLine, ErrorCard } from "../ui/states";
import { useEventAgendaHere } from "./event-agenda";
import { EventAttachments } from "./event-attachments";
import { AskExcuseDialog, EventExcuses, MyExcuse } from "./event-excuses";
import {
  MinutesStaleBanner,
  useMinutesFailureToast,
} from "../minutes/minutes-editor";
import { ActionItemTaskPane } from "../tasks/task-form";
import { toast } from "../ui/toast";
import { useLeaveWarning } from "../ui/unsaved-guard";
import { EventMinutes } from "./event-minutes";
import { type EventRecorder, useEventRecorder } from "./event-recorder";
import { EVENT_TABS_ID, EventTabs } from "./event-tabs";
import { AttendanceMarking } from "./take-attendance";
import { MinutesBars } from "./minutes-bars";
import { openMinutesEditor } from "./minutes-not-yet";
import { useMinutesStartButton } from "./minutes-start";
import { StartNow } from "./start-now";
import { useMinutesMenu } from "../minutes/minutes-menu";
import {
  MinutesReadersChip,
  MinutesReadersOnTicket,
} from "../minutes/minutes-readers";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { scrollWithin } from "../ui/scroll-within";
import { S } from "../ui/symbol";
import { EventPeople } from "./event-people";
import { eventFullPagePath, loneEntry, useEventMenu } from "./event-menu";
import { IconButton } from "../ui/icon-button";
import { WhenInPlace, type EventHeadEditing } from "./event-head-edit";
import {
  SuggestionFormPane,
  type SuggestionOpening,
} from "./suggested-task-card";

/** The one-shot mark a link uses to open Ask to be excused (`?excuse=1`). */
const EXCUSE_PARAM = WEB_ADDRESS_PARAMS.events.excuse;
/**
 * An older link's Take / Edit attendance (`?attend=1`, 3A7, #7006): it now
 * opens this page on People, where attendance is marked.
 */
const ATTEND_PARAM = WEB_ADDRESS_PARAMS.events.attend;
/** The minutes' tab (`&tab=tasks`). */
const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;

type Ready = Extract<EventPageData, { status: "ready" }>;

/** One of the page's tabs, scrolled into view. */
function openTab(tab: EventPageTab) {
  replaceAddress({ [TAB_PARAM]: tab });
  requestAnimationFrame(() =>
    scrollWithin(document.getElementById(EVENT_TABS_ID), {
      block: "start",
      behavior: "smooth",
    }),
  );
}

/** Take attendance: People, where it is marked. */
const openPeople = () => openTab("people");
/** A note saved from another tab leads to the recording's notes. */
const openNotes = () => openTab("notes");

/**
 * An event's page in the new look (cutover 3A6, #7005; R3Event,
 * R3EventPast, R15Calendar's "Ask to be excused"), at `/events?event=<id>`
 * with the preview on. Everything about the event is here: its head, the
 * who is here while it is on, the excuses to decide or the member's own, and
 * its people. What it says, and for whom, is `useEventPage`
 * (`@repo/hooks/event-page`), which the phone's screen reads too.
 *
 * Take attendance (3A7, #7006) is the head's one white button while it is
 * on, for whoever takes it: it opens People, where they mark it in place
 * (`take-attendance.tsx`; Paul, 2026-12-14). Once the event is over the
 * page has no main button; People still marks it (#7976). Recorded in this
 * window, the recorder is in the top bar (`event-recorder.tsx`, #8011). Posted
 * minutes add their tabs under the head (`event-minutes.tsx`, #7280), whose
 * People tab then holds who came in place of the past card and the page's
 * own People (3B3, #7286), then the agenda
 * (`event-agenda.tsx`, #7283), and "Edit minutes" to the ⋯ for whoever may
 * edit them (R15: the event's Edit stays the event's), which opens the
 * one-page editor (`/events?minutes=<id>`, 3B6, #7288). Edit opens the
 * event's form (`&edit=1`, 3A9, #7008). Every reader of posted minutes
 * also gets Send in chat in the ⋯ (#7285, #8187), from the minutes' own
 * rows (`minutes-menu.tsx`).
 *
 * The reader's own draft (3B7, #7289; R7Draft) takes the header: Edit opens
 * the one-page editor and Post minutes is the one main button, posting with
 * the named action items made tasks and landing on Tasks; the event's own
 * Edit moves to the ⋯. A suggested task's Change before creating opens New
 * task's form on it in the page's place, and Back comes here again.
 */
export function EventPage({
  eventId,
  side = false,
  narrow = false,
}: {
  eventId: string;
  /**
   * Beside Calendar's list (#8138), as a task opens (#8003): the side pane,
   * with X and an expand to its own page; in a narrow window it takes the
   * list's place, with a back arrow to it. Without it, the event's own page
   * (`&full=1`).
   */
  side?: boolean;
  narrow?: boolean;
}) {
  const router = useRouter();
  const go = useCalendarMoves();
  const docked = side && !narrow;
  // Beside the list, leaving closes the panel over the list as it was; the
  // event's own page goes back to Calendar. Opened from another page, either
  // goes back there.
  const panelBack = usePanelBack(side ? undefined : PLACE_PATHS.calendar);
  const leave = panelBack.onBack;
  const params = useSearchParams();
  const page = useEventPage(eventId, { fromList: true });
  // Drawn from Calendar's row and its own read failed: the page stays, and
  // the toast says it isn't up to date.
  const unread = page.status === "ready" ? page.unread : null;
  useFailureToast(
    unread ? actionFailure(unread.error, EVENT_PAGE_WORDS.cantLoad) : null,
    { track: "event-page: read failed", retry: unread?.retry },
  );
  const minutes = useEventMinutes(eventId, { fromList: true });
  const minutesPeople = useMinutesPeople(
    page,
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null,
  );
  const hold = usePaidWriteHold();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const menu = useEventMenu({ onDeleted: leave, full: !side });
  // The head's name, when, where and details change where they are read
  // (Paul, 2026-12-16); a series save that rebuilds this meeting leaves for
  // Calendar, as Edit's does.
  const mayEdit = page.status === "ready" && page.canEdit;
  const headEdit = useEventHeadEdit(eventId, {
    onLeave: leave,
    enabled: mayEdit,
  });
  const editsInPlace = mayEdit && !hold.hold && headEdit.ready;
  // While the chapter's paid writes are held, the head reads as a member's,
  // and the header's greyed Edit says why, as it did before the head was
  // changed in place.
  const heldEdit = mayEdit && hold.hold ? hold.hold : null;
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState<SuggestionOpening | null>(null);
  // A Not tasks row's Make a task (#6062): New task's form on the item.
  const [making, setMaking] = useState<MinutesTaskRow | null>(null);
  const draft = minutes.status === "draft" ? minutes : null;
  const minutesMenu = useMinutesMenu({
    view: "event",
    saveType: draft?.editor.saveType,
    beforeDelete: draft?.editor.revert,
  });
  useMinutesFailureToast(draft?.editor.failure ?? null);
  // A draft saves itself as typing rests; leaving the tab within that pause
  // asks first, as the editor does.
  useLeaveWarning(!!draft?.editor.dirty);

  // Recording lives on the page (Paul, 2026-12-15): the recorder is in its
  // top bar, its notes are the Notes tab (#8011).
  const shownTab = useRef<EventPageTab | null>(null);
  const recorder = useEventRecorder({
    eventId,
    eventName: page.status === "ready" ? page.event.name : "",
    draftId: draft ? draft.meeting.id : null,
    draftingShown: minutes.status !== "draft" && minutes.status !== "posted",
    notesShown: () => shownTab.current === "notes",
    onViewNotes: openNotes,
  });
  // Whether anyone is recording it, read while it is on, so everyone here
  // sees that it is (#8045). When it isn't this window, Record is not
  // offered here, and writing by hand still is.
  const live = page.status === "ready" && page.phase === "live";
  const recordingNow = useEventRecordingNow(eventId, { enabled: live });
  const record =
    recordingNow && !recorder.recording && !recorder.holding
      ? undefined
      : recorder.record;
  // While it is on, Start minutes sits beside Take attendance and the start
  // card waits for the meeting to end (Paul, 2026-12-15: one way to start).
  const start = useMinutesStartButton(page.status === "ready" ? page : null, {
    onRecord: record,
  });
  // While it is on, once this reader's minutes are under way (this meeting's
  // recording on its way to them, or their own draft with words in it) there
  // is nothing left to start (Paul, 2026-12-16, #7990), as on the phone.
  const minutesUnderWay =
    live && (recorder.underWay || (!!start.draftId && !!draft));
  // The header's Edit and Post step aside for the recorder, and for a
  // recording on its way while the meeting is on, as the phone's bar does.
  // Once it is over a draft can always be opened and posted.
  const draftHeld = recorder.holding || (live && recorder.underWay);
  // The recorder's row under the top bar, where the bar has no room for it.
  const { ref: paneRef, width: paneWidth } =
    useElementWidth<HTMLElement>("border");
  const recorderRow =
    docked || (paneWidth !== null && paneWidth < size.paneNarrow);

  // `?excuse=1` (a notification's or a chat card's Can't make it) opens the
  // ask once it can be asked, then leaves the address.
  const wantsAsk = params.get(EXCUSE_PARAM) !== null;
  const offer = page.status === "ready" && page.myExcuse.kind === "offer";
  const settled =
    page.status === "gone" ||
    page.status === "error" ||
    (page.status === "ready" && page.myExcuse.kind !== "none");
  // Opened while rendering (the address is the input), so the dialog is up
  // in the same pass; the effect only takes the mark off the address.
  if (wantsAsk && offer && !asking) setAsking(true);
  useEffect(() => {
    if (wantsAsk && (offer || settled)) {
      replaceAddress({ [EXCUSE_PARAM]: null });
    }
  }, [wantsAsk, offer, settled]);

  // `?attend=1` (an older link, the minutes editor's Mark who was there)
  // lands on People, where attendance is marked now.
  const wantsAttend = params.get(ATTEND_PARAM) !== null;
  useEffect(() => {
    if (wantsAttend) {
      replaceAddress({ [ATTEND_PARAM]: null, [TAB_PARAM]: "people" });
    }
  }, [wantsAttend]);

  // Ask with this event attached (#8548), before the deletes.
  const askRow = useAskAboutRow("event", eventId);

  const title = page.status === "ready" ? page.event.name : calendar.title;
  if (changing) {
    return (
      <SuggestionFormPane
        opening={changing}
        back={{ to: title, onBack: () => setChanging(null) }}
        onClose={() => setChanging(null)}
      />
    );
  }
  if (making && minutes.status === "posted") {
    return (
      <ActionItemTaskPane
        meetingId={minutes.meeting.id}
        row={making}
        back={{ to: title, onBack: () => setMaking(null) }}
        onClose={() => setMaking(null)}
        onCreated={() => setMaking(null)}
      />
    );
  }
  // The minutes' rows fold into the event's ⋯ (#7897): the minutes' own
  // (`minutesMenuKeys`: Edit details, Edit minutes, Copy minutes link,
  // Send in chat on posted minutes, Transcript), and Delete minutes last,
  // after the event's Delete. A draft's Edit is the header's button.
  const minutesMeeting =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null;
  const minutesParts = minutesMeeting
    ? minutesMenu.entriesFor(minutesMeeting, {
        posting: draft?.editor.posting,
        without: draft && !draftHeld ? ["edit"] : [],
      })
    : { rows: [], last: [] };
  const minutesRows: MenuEntry[] = askRow
    ? [...minutesParts.rows, askRow]
    : minutesParts.rows;
  // The event's Edit, its whole form, is the ⋯'s first row: the name,
  // when, where and details change in place on the page itself (Paul,
  // 2026-12-16), so the rest is a rare action, never a loud button.
  const more =
    page.status === "ready"
      ? menu.entriesFor(page.event, {
          withEdit: true,
          extra: minutesRows,
          last: minutesParts.last,
        })
      : undefined;
  // A ⋯ of one row is that row's own icon button (#7897).
  const lone = loneEntry(more);
  const loneButton = lone ? (
    <IconButton
      track="event-page: lone label"
      label={lone.label}
      disabled={lone.disabled}
      onClick={lone.onSelect}
    >
      {lone.icon}
    </IconButton>
  ) : null;
  // Docked, the expand to the event's own page leads the header's buttons.
  const expand = docked ? (
    <IconButton
      label={EVENT_PAGE_WORDS.fullPage}
      onClick={() => go.open(eventFullPagePath(eventId))}
    >
      <S.expandPane />
    </IconButton>
  ) : null;
  const capsule = recorderRow ? null : recorder.capsule?.(false);
  return (
    <Pane
      ref={paneRef}
      width={docked ? "side" : "fill"}
      aria-label={
        side
          ? page.status === "ready"
            ? page.event.name
            : EVENT_PAGE_WORDS.title
          : undefined
      }
      {...(side ? { [PANEL_MARK]: "" } : {})}
    >
      <PaneHeader
        compact={docked}
        // Docked, the head under it says the name large (the side pane's
        // own way, as a task's); its X names it.
        titleHidden={docked}
        title={
          page.status === "ready"
            ? title
            : side
              ? EVENT_PAGE_WORDS.title
              : title
        }
        back={docked ? undefined : panelBack}
        action={
          page.status === "ready" && draft && !draftHeld ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {expand}
              {loneButton}
              <Button
                // A change from the tabs still waiting to save goes first, so
                // the editor opens on it.
                onClick={async () => {
                  await draft.editor.save();
                  openMinutesEditor(draft.meeting.id);
                }}
              >
                {MINUTES_DRAFT_COPY.edit}
              </Button>
              <Button
                variant="main"
                pending={draft.editor.posting}
                onClick={async () => {
                  if (!(await draft.editor.post({ sendMessages: true })))
                    return;
                  toast({ line: MINUTES_DRAFT_COPY.postedToast });
                  // Posted minutes open on Tasks, where the named items now
                  // stand as tasks.
                  replaceAddress({
                    [TAB_PARAM]: minutesTabAddressValue("tasks", draft.tabs),
                  });
                }}
              >
                {draft.editor.posting
                  ? MINUTES_DRAFT_COPY.posting
                  : MINUTES_DRAFT_COPY.post}
              </Button>
            </div>
          ) : heldEdit && !recorder.capsule ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {expand}
              {loneButton}
              <Button unmet={heldEdit}>{EVENT_PAGE_WORDS.edit}</Button>
            </div>
          ) : capsule || expand || loneButton ? (
            <>
              {capsule}
              {expand}
              {loneButton}
            </>
          ) : undefined
        }
        more={lone ? undefined : more}
        onClose={
          docked
            ? leave
            : !side && calendar.closes
              ? () => router.push(CHAT_PATH)
              : undefined
        }
      />
      {recorderRow && recorder.capsule ? (
        // The body's own scrollbar gutter, so the two line up at both edges.
        // The gutter clips, so the top keeps room for a focused button's ring.
        <div
          data-scroll-gutter
          className={cn(
            "fr:-mt-1 fr:shrink-0 fr:overflow-hidden fr:pt-1 fr:pb-3",
            paneEdgeClass(docked ? "side" : "fill"),
          )}
        >
          {recorder.capsule(true)}
        </div>
      ) : null}
      <PaneBody>
        {side ? null : <ReadOnlyRow />}
        <EventPageBody
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          editing={editsInPlace ? headEdit : null}
          editingSoon={mayEdit && !hold.hold && !headEdit.ready && !unread}
          onAsk={() => setAsking(true)}
          onAttend={openPeople}
          onChangeSuggestion={setChanging}
          onMakeTask={setMaking}
          recorder={{
            status: recorder.status,
            notes: recorder.notes,
            // Recorded here, the top bar says it, and when it ends.
            recording: recordingNow && !recorder.here,
            record,
            coming: recorder.coming,
            onShownTab: (tab) => {
              shownTab.current = tab;
            },
          }}
          start={{ ...start, offered: start.shown && !minutesUnderWay }}
        />
      </PaneBody>
      {recorder.dialogs}
      {menu.dialogs}
      {minutesMenu.dialogs}
      <SeriesQuestion
        open={headEdit.asking !== null}
        line={headEdit.asking?.line ?? ""}
        thisDay={headEdit.asking?.thisDay ?? ""}
        onCancel={headEdit.cancel}
        onPick={headEdit.answer}
      />
      {page.status === "ready" ? (
        <AskExcuseDialog
          eventId={eventId}
          subtitle={page.askSubtitle}
          editing={page.myExcuse.kind === "sent" ? page.myExcuse.reason : null}
          open={asking}
          onOpenChange={setAsking}
        />
      ) : null}
    </Pane>
  );
}

/** What the recorder puts in the body (`event-recorder.tsx`). */
type RecorderParts = Pick<
  EventRecorder,
  "status" | "notes" | "coming" | "record"
> & {
  /** Said at the head's right: someone is recording it, from anywhere. */
  recording: boolean;
  /** Told which tab is on screen. */
  onShownTab: (tab: EventPageTab) => void;
};

/** Start minutes (`minutes-start.tsx`), and whether there is any to start. */
type StartMinutes = ReturnType<typeof useMinutesStartButton> & {
  offered: boolean;
};

function EventPageBody({
  page,
  minutes,
  minutesPeople,
  editing,
  editingSoon,
  onAsk,
  onAttend,
  onChangeSuggestion,
  onMakeTask,
  recorder,
  start,
}: {
  page: EventPageData;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  /** Whoever may edit it changes the head in place; `null` for anyone else. */
  editing: EventHeadEditing | null;
  /** The head may be changed in place as soon as its reads land. */
  editingSoon: boolean;
  onAsk: () => void;
  onAttend: () => void;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  onMakeTask: (row: MinutesTaskRow) => void;
  recorder: RecorderParts;
  start: StartMinutes;
}) {
  switch (page.status) {
    // A recording this browser holds for the meeting is here, so its line and
    // its ways on (Try again, Delete) show whatever the page's own read does:
    // the sidebar's row leads here, and steps aside here.
    case "loading":
      return (
        <>
          {recorder.status}
          <RecordBars label={EVENT_PAGE_WORDS.loading} />
        </>
      );
    case "gone":
      return (
        <>
          {recorder.status}
          <EmptyLine>{EVENT_PAGE_WORDS.gone}</EmptyLine>
        </>
      );
    case "error":
      return (
        <>
          {recorder.status}
          <ErrorCard
            title={EVENT_PAGE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        </>
      );
    default:
      return (
        // Keyed by meeting: a half-typed agenda item, or a change still
        // waiting to save, must not carry over to another event.
        <ReadyBody
          key={page.event.id}
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          editing={editing}
          editingSoon={editingSoon}
          onAsk={onAsk}
          onAttend={onAttend}
          onChangeSuggestion={onChangeSuggestion}
          onMakeTask={onMakeTask}
          recorder={recorder}
          start={start}
        />
      );
  }
}

function ReadyBody({
  page,
  minutes,
  minutesPeople,
  editing,
  editingSoon,
  onAsk,
  onAttend,
  onChangeSuggestion,
  onMakeTask,
  recorder,
  start,
}: {
  page: Ready;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  editing: EventHeadEditing | null;
  /** The head may be changed in place as soon as its reads land. */
  editingSoon: boolean;
  onAsk: () => void;
  onAttend: () => void;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  onMakeTask: (row: MinutesTaskRow) => void;
  recorder: RecorderParts;
  start: StartMinutes;
}) {
  const agenda = useEventAgendaHere(page);
  const minutesComing = useEventMinutesComing(
    page.event.id,
    page.phase,
    minutes,
  );
  // Everyone invited has a mark: Take attendance steps aside, and People
  // still marks one that needs changing (Paul, 2026-12-15).
  const attendAction =
    page.phase === "live" && page.attendanceComplete
      ? null
      : page.attendanceAction;
  const starts = start.offered && !!start.node;
  const live = page.phase === "live";
  const comingMoves =
    live && (page.countComing || (start.offered && start.reading))
      ? [
          ...(start.offered ? [MINUTES_BAR_WORDS.start] : []),
          ...(page.canUpdateEvents || page.canTakeAttendance
            ? [EVENT_PAGE_WORDS.takeAttendance]
            : []),
        ]
      : [];
  return (
    <>
      <OpenedTicket
        page={page}
        editing={editing}
        editingSoon={editingSoon}
        recording={recorder.recording}
        posted={minutes.status === "posted" ? minutes : null}
        postedComing={minutesComing}
      />
      {comingMoves.length > 0 ? (
        <MovesHeld words={comingMoves} />
      ) : (live && attendAction) || starts || page.startNow ? (
        <div className={MOVES_CLASS}>
          {live && attendAction ? (
            <Button
              track="event-page: action"
              variant="main"
              onClick={onAttend}
            >
              {attendAction}
            </Button>
          ) : null}
          {starts ? start.node : null}
          <StartNow page={page} />
        </div>
      ) : null}
      {minutes.status === "draft" ? (
        <NotPostedFlag saved={minutes.savedLine} meeting={minutes.meeting} />
      ) : null}
      <EventAttachments page={page} agenda={agenda} />
      {minutes.status === "draft" ? (
        <MinutesStaleBanner editor={minutes.editor} />
      ) : null}
      {minutesComing ? null : (
        <EventMinutes
          // A study session keeps no minutes, so there is no card to start them.
          startElsewhere={start.shown || page.studySession}
          recordingComing={recorder.coming}
          onRecord={recorder.record}
          minutes={minutes}
          event={{
            id: page.event.id,
            name: page.event.name,
            start: page.event.start_time,
          }}
          onChangeSuggestion={onChangeSuggestion}
        />
      )}
      {page.excuses && page.excuses.rows.length > 0 ? (
        <EventExcuses eventId={page.event.id} excuses={page.excuses} />
      ) : null}
      <MyExcuse eventId={page.event.id} mine={page.myExcuse} onAsk={onAsk} />
      {recorder.status}
      {minutesComing ? (
        <MinutesBars />
      ) : (
        <EventTabs
          eventName={page.event.name}
          agenda={agenda}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onMakeTask={onMakeTask}
          people={<EventPeople page={page} />}
          recordingNotes={recorder.notes}
          onShown={recorder.onShownTab}
          marking={
            page.attendanceAction ? (
              <AttendanceMarking eventId={page.event.id} />
            ) : undefined
          }
        />
      )}
    </>
  );
}

/**
 * The event as its ticket, opened: its name on the end in its type's color,
 * when, where, who is here or how many came, what it is, what it is about,
 * and who posted its minutes with the pill naming who can read them (#7891).
 * The name is the header's `h1` too, read aloud there, so here it is drawn
 * only.
 *
 * For whoever may edit it, the name, when, where and details are changed
 * where they are read (Paul, 2026-12-16): each fills and shows the pencil
 * on hover, and a press makes it a field in place (`InPlaceText`) or, for
 * when, opens When's controls under it (`WhenInPlace`). The rest of the
 * page stays as it is while one saves.
 */
function OpenedTicket({
  page,
  editing,
  editingSoon,
  recording,
  posted,
  postedComing,
}: {
  page: Ready;
  editing: EventHeadEditing | null;
  editingSoon: boolean;
  /** Someone is recording it now: said to everyone. */
  recording: boolean;
  posted: Extract<EventMinutesData, { status: "posted" }> | null;
  /** Who posted the minutes is on its way: its place is held. */
  postedComing: boolean;
}) {
  useFailureToast(editing?.failure, { track: "event-page: edit failed" });
  const { event, ticket, when } = page;
  const readers = useMinutesReadersView(posted?.meeting.id);
  const where = event.location?.trim() ?? "";
  const inPlace = (
    field: "name" | "where" | "details",
    asked: Pick<
      ComponentProps<typeof InPlaceText>,
      "value" | "label" | "placeholder" | "maxLength" | "multiline"
    >,
    change: (typed: string) => Partial<EventFormDraft>,
  ) => {
    const on = field === "name" ? "end" : "ticket";
    if (editing) {
      const { problem } = editing;
      return function Changed(at: string) {
        return (
          <InPlaceText
            {...asked}
            at={at}
            on={on}
            problem={problem?.field === field ? problem.text : null}
            onOpen={editing.clearProblem}
            onCommit={(typed) =>
              editing.save(field, (draft) => ({ ...draft, ...change(typed) }))
            }
          />
        );
      };
    }
    if (editingSoon) {
      return function ChangedSoon(at: string) {
        return (
          <InPlaceSoon at={at} on={on}>
            {asked.value || asked.placeholder}
          </InPlaceSoon>
        );
      };
    }
    return null;
  };
  return (
    <EventTicket
      {...ticket}
      name={
        inPlace(
          "name",
          {
            value: event.name,
            label: EVENT_HEAD_EDIT_WORDS.editName,
            maxLength: EVENT_NAME_MAX_LENGTH,
          },
          (name) => ({ name }),
        ) ??
        ((atClass) => (
          <p aria-hidden="true" className={atClass}>
            {event.name}
          </p>
        ))
      }
      day={when?.day}
      time={when?.time}
      around={{
        when: (drawn) =>
          editing && when ? (
            <WhenInPlace
              editing={editing}
              whenText={[when.day, when.time].filter(Boolean).join(" · ")}
            >
              {drawn}
            </WhenInPlace>
          ) : editingSoon ? (
            <InPlaceSoon>{drawn}</InPlaceSoon>
          ) : (
            drawn
          ),
      }}
      place={
        inPlace(
          "where",
          {
            value: where,
            label: EVENT_HEAD_EDIT_WORDS.editWhere,
            placeholder: EVENT_HEAD_EDIT_WORDS.addWhere,
            maxLength: EVENT_LOCATION_MAX_LENGTH,
          },
          (location) => ({ location }),
        ) ?? where
      }
      count={page.countComing ?? page.count}
      mark={recording ? RECORDING_SCREEN_WORDS.recording : null}
      labels={page.labels}
      about={
        inPlace(
          "details",
          {
            value: event.description?.trim() ?? "",
            label: EVENT_HEAD_EDIT_WORDS.editDetails,
            placeholder: EVENT_HEAD_EDIT_WORDS.addDetails,
            maxLength: EVENT_DESCRIPTION_MAX_LENGTH,
            multiline: true,
          },
          (description) => ({ description }),
        ) ?? page.description
      }
      foot={postedComing ? "coming" : posted?.postedLine}
      readers={
        postedComing || readers === "coming" ? (
          "coming"
        ) : readers ? (
          <MinutesReadersOnTicket view={readers} />
        ) : null
      }
    />
  );
}

/** What there is to do while it is on, under its ticket. */
const MOVES_CLASS = "fr:flex fr:flex-wrap fr:items-center fr:gap-2";

/**
 * The buttons this viewer likely gets, while what they wait on is still being
 * read: their room is held, so what is under them doesn't move.
 */
function MovesHeld({ words }: { words: string[] }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={EVENT_PAGE_WORDS.loading}
      className={MOVES_CLASS}
    >
      {words.map((word) => (
        <span
          key={word}
          aria-hidden="true"
          className="fr:invisible fr:h-control fr:border fr:px-4 fr:text-label fr:font-bold fr:whitespace-nowrap"
        >
          {word}
        </span>
      ))}
    </div>
  );
}

/**
 * The author's own draft, flagged in the warning colour until it posts
 * (Paul, 2026-12-14: unposted minutes must be clearly flagged), with when it
 * last saved and who will read it once posted (#7891).
 */
function NotPostedFlag({
  saved,
  meeting,
}: {
  saved: string | null;
  meeting: Pick<MeetingMinutes, "id">;
}) {
  return (
    <section
      aria-label={EVENT_PAGE_WORDS.notPosted}
      className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3 fr:gap-y-1 fr:rounded-group fr:border fr:border-warn-edge fr:bg-warn-wash fr:px-control-inset fr:py-2.5"
    >
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-warn">
        {EVENT_PAGE_WORDS.notPosted}
      </p>
      {saved ? (
        <p className="fr:m-0 fr:flex-1 fr:text-label fr:text-text-muted">
          {saved}
        </p>
      ) : (
        <span className="fr:flex-1" />
      )}
      <MinutesReadersChip meeting={meeting} />
    </section>
  );
}
