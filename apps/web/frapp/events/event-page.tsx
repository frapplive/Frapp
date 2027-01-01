"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  isMinutesOwnPart,
  useEventMinutes,
  useEventMinutesComing,
  useMinutesPeople,
  type EventMinutes as EventMinutesData,
  type MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage as EventPageData,
} from "@repo/hooks/event-page";
import { useEventHeadEdit } from "@repo/hooks/event-head-edit";
import { countOpensPeople, eventOver } from "@repo/hooks/event-over";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import { MINUTES_BAR_WORDS } from "@repo/hooks/meeting-capture";
import { useMinutesFailureToast } from "@repo/hooks/minutes-editor";
import { minutesPageRows } from "@repo/hooks/minutes-page";
import { useEventRecordingNow } from "@repo/hooks/use-meetings";
import { useNow } from "@repo/hooks/use-now";
import { size } from "@repo/theme/tokens";
import {
  WEB_ADDRESS_PARAMS,
  isMinutesPart,
  type MinutesPart,
} from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { useAskAboutRow } from "../ask/ask-from";
import { PANEL_MARK, usePanelBack } from "../calendar/calendar-panel";
import { useCalendarMoves } from "../calendar/calendar-moves";
import { SeriesQuestion } from "../calendar/series-question";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { actionFailure, useFailureToast } from "@repo/ui/web/failure-toast";
import type { MenuEntry } from "@repo/ui/web/menu";
import { PaneHeader } from "../ui/pane-header";
import { useElementWidth } from "../ui/element-width";
import { Pane, PaneBody, paneEdgeClass } from "../ui/pane";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useEventAgendaHere } from "./event-agenda";
import { EventAttachments } from "./event-attachments";
import { AskExcuseDialog, EventExcuses, MyExcuse } from "./event-excuses";
import { MinutesBars } from "../minutes/minutes-bars";
import { MinutesRead, MinutesRows } from "../minutes/minutes-read";
import { MinutesFoot, MinutesProperties } from "../minutes/minutes-readers";
import { MinutesWriting } from "../minutes/minutes-writing";
import { PostMinutes } from "../minutes/post-minutes";
import { useLeaveWarning, useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { EventMinutes } from "./event-minutes";
import { type EventRecorder, useEventRecorder } from "./event-recorder";
import { EVENT_TABS_ID, EventTabs } from "./event-tabs";
import { AttendanceMarking } from "./take-attendance";
import { useMinutesStartButton } from "./minutes-start";
import { StartNow } from "./start-now";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { EventPeople } from "./event-people";
import { eventFullPagePath, loneEntry, useEventMenu } from "./event-menu";
import { IconButton } from "@repo/ui/web/icon-button";
import type { EventHeadEditing } from "./event-head-edit";
import { OpenedEvent } from "./opened-event";
import {
  SuggestionFormPane,
  type SuggestionOpening,
} from "./suggested-task-card";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { useRouter } from "@repo/ui/web/page-move";

/** The one-shot mark a link uses to open Ask to be excused (`?excuse=1`). */
const EXCUSE_PARAM = WEB_ADDRESS_PARAMS.events.excuse;
/**
 * An older link's Take / Edit attendance (`?attend=1`, 3A7, #7006): it now
 * opens this page on People, where attendance is marked.
 */
const ATTEND_PARAM = WEB_ADDRESS_PARAMS.events.attend;
/** The tab an event with no minutes shows (`&tab=people`). */
const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;
/** A part of its minutes, on a page of its own (`&part=tasks`). */
const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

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
 * window, the recorder is in the top bar (`event-recorder.tsx`, #8011).
 *
 * Once it is over it opens as its day's ticket (`opened-event.tsx`). Its
 * minutes read on the page itself (`../minutes/minutes-read.tsx`), and
 * Tasks, the agenda and the rest each open off a row (`&part=`); the
 * author's own draft is written in the same place
 * (`../minutes/minutes-writing.tsx`), with Draft, when it last saved and Post
 * minutes in the header. Posting makes its tasks and stays here. Whoever may
 * edit posted ones has "Edit minutes" in the ⋯, which opens them on a page of
 * their own (`/events?minutes=<id>`, #7288). Edit opens the event's form
 * (`&edit=1`, 3A9, #7008). Every reader of posted minutes also gets Send in
 * chat in the ⋯ (#7285, #8187), from the minutes' own rows
 * (`minutes-menu.tsx`). A suggested task's Change before creating opens New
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
  // A draft saves itself as it is typed, unless someone else's save refused
  // it: then leaving would lose what came after.
  const draft = minutes.status === "draft" ? minutes : null;
  const guard = useUnsavedGuard({
    changed: !!draft?.editor.stale && draft.editor.dirty,
  });
  const leave = () => guard.attempt(panelBack.onBack);
  const openPart = (part: MinutesPart) =>
    guard.attempt(() => pushAddress({ [PART_PARAM]: part }));
  const menu = useEventMenu({ onDeleted: panelBack.onBack, full: !side });
  // The head's name, when, where and details change where they are read
  // (Paul, 2026-12-16); a series save that rebuilds this meeting leaves for
  // Calendar, as Edit's does.
  const mayEdit = page.status === "ready" && page.canEdit;
  const headEdit = useEventHeadEdit(eventId, {
    onLeave: panelBack.onBack,
    enabled: mayEdit,
  });
  const editsInPlace = mayEdit && !hold.hold && headEdit.ready;
  // While the chapter's paid writes are held, the head reads as a member's,
  // and the header's greyed Edit says why, as it did before the head was
  // changed in place.
  const heldEdit = mayEdit && hold.hold ? hold.hold : null;
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState<SuggestionOpening | null>(null);
  /** The page is its minutes', and the agenda and People open off its rows. */
  const minuted = draft !== null || minutes.status === "posted";
  const minutesMenu = useMinutesMenu({
    view: "event",
    saveType: draft?.editor.saveType,
    leave: guard.attempt,
    dropTyping: draft?.editor.revert,
  });
  useMinutesFailureToast(errorToast, draft?.editor ?? null);
  // A draft saves itself as typing rests; leaving the tab within that pause
  // asks first, as the editor does.
  useLeaveWarning(!!draft?.editor.dirty);

  // Recording lives on the page (Paul, 2026-12-15): the recorder is in its
  // top bar, and its notes are a tab, or over its minutes (#8011).
  const shownTab = useRef<EventPageTab | null>(null);
  const recorder = useEventRecorder({
    eventId,
    eventName: page.status === "ready" ? page.event.name : "",
    draftId: draft ? draft.meeting.id : null,
    draftingShown: !minuted,
    live: page.status === "ready" && page.phase === "live",
    notesShown: () => minuted || shownTab.current === "notes",
    onViewNotes: openNotes,
  });
  // Whether anyone is recording it, read while it is on, so everyone here
  // sees that it is (#8045). When it isn't this window, Record is not
  // offered here, and writing by hand still is.
  const live = page.status === "ready" && page.phase === "live";
  const recordingNow = useEventRecordingNow(eventId, { enabled: live });
  // Nor while this window only keeps a recording of it: that one goes first.
  const record =
    (recordingNow && !recorder.recording && !recorder.holding) ||
    (recorder.here && !recorder.holding)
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

  // Take attendance: People, where it is marked.
  const openPeople = () => (minuted ? openPart("people") : openTab("people"));

  // An older link's tab (`&tab=tasks`, or People from the lines above) goes
  // on to that part's page once there are minutes here. Minutes that land
  // later, under someone already reading, only take the tab off the address.
  const tab = params.get(TAB_PARAM);
  const minutesRead =
    minutes.status === "none" ? !minutes.reading : minutes.status !== "loading";
  const wasRead = useRef(false);
  // The agenda and People are the event's own; the rest, only what is there.
  const held =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.parts.map(({ part }) => part)
      : [];
  const tabPart =
    isMinutesPart(tab) && (!isMinutesOwnPart(tab) || held.includes(tab))
      ? tab
      : null;
  useEffect(() => {
    if (!minutesRead || wantsAttend) return;
    const led = !wasRead.current;
    wasRead.current = true;
    if (!minuted || tab === null) return;
    replaceAddress({
      [TAB_PARAM]: null,
      ...(led && tabPart ? { [PART_PARAM]: tabPart } : {}),
    });
  }, [minutesRead, wantsAttend, minuted, tab, tabPart]);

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
  // The minutes' rows fold into the event's ⋯ (#7897): the minutes' own
  // (`minutesMenuKeys`: Edit details, Edit minutes, Copy minutes link,
  // Send in chat on posted minutes, Transcript), and Delete minutes last,
  // after the event's Delete.
  const minutesMeeting =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null;
  const minutesParts = minutesMeeting
    ? minutesMenu.entriesFor(minutesMeeting, {
        posting: draft?.editor.posting,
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
      symbol={lone.icon}
      track="event-page: lone label"
      label={lone.label}
      disabled={lone.disabled}
      onClick={lone.onSelect}
    />
  ) : null;
  // Docked, the expand to the event's own page leads the header's buttons.
  const expand = docked ? (
    <IconButton
      symbol="expandPane"
      label={EVENT_PAGE_WORDS.fullPage}
      onClick={() => guard.attempt(() => go.open(eventFullPagePath(eventId)))}
    />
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
        back={docked ? undefined : { ...panelBack, onBack: leave }}
        action={
          page.status === "ready" && draft && !draftHeld ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {expand}
              {loneButton}
              <PostMinutes editor={draft.editor} />
            </div>
          ) : heldEdit && !recorder.capsule ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {expand}
              {loneButton}
              <Button label={EVENT_PAGE_WORDS.edit} unmet={heldEdit} />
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
              ? () => guard.attempt(() => router.push(CHAT_PATH))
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
          onOpenPart={openPart}
          onChangeSuggestion={setChanging}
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
      {guard.dialog}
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
  onOpenPart,
  onChangeSuggestion,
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
  onOpenPart: (part: MinutesPart) => void;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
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
          <SkeletonRecord label={EVENT_PAGE_WORDS.loading} />
        </>
      );
    case "gone":
      return (
        <>
          {recorder.status}
          <EmptyLine line={EVENT_PAGE_WORDS.gone} />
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
          onOpenPart={onOpenPart}
          onChangeSuggestion={onChangeSuggestion}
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
  onOpenPart,
  onChangeSuggestion,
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
  onOpenPart: (part: MinutesPart) => void;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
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
  const over = eventOver(page, minutesPeople, new Date(useNow()));
  const minuted =
    minutes.status === "posted" || minutes.status === "draft" ? minutes : null;
  // How many came opens who did, where People is a page of its own.
  const countOpens = minuted !== null && countOpensPeople(over);
  const attachments = <EventAttachments page={page} agenda={agenda} />;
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
      <OpenedEvent
        page={page}
        over={over}
        editing={editing}
        editingSoon={editingSoon}
        recording={recorder.recording}
        onPeople={countOpens ? () => onOpenPart("people") : undefined}
      >
        {minutes.status === "draft" ? (
          <MinutesProperties
            meeting={minutes.meeting}
            saveReaders={minutes.editor.saveReaders}
          />
        ) : null}
      </OpenedEvent>
      {comingMoves.length > 0 ? (
        <MovesHeld words={comingMoves} />
      ) : (live && attendAction) || starts || page.startNow ? (
        <div className={MOVES_CLASS}>
          {live && attendAction ? (
            <Button
              label={attendAction}
              track="event-page: action"
              variant="main"
              onClick={onAttend}
            />
          ) : null}
          {starts ? start.node : null}
          <StartNow page={page} />
        </div>
      ) : null}
      {minuted ? null : attachments}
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
      ) : minuted ? (
        <>
          {recorder.notes}
          {minuted.status === "draft" ? (
            <MinutesWriting editor={minuted.editor} />
          ) : (
            <MinutesRead minutes={minuted} />
          )}
          <MinutesRows
            rows={minutesPageRows(minuted.parts, {
              agenda: agenda.visible,
              people: !countOpens,
            })}
            onOpen={onOpenPart}
          />
          {attachments}
          {minuted.status === "posted" ? (
            <MinutesFoot
              meeting={minuted.meeting}
              writtenBy={minuted.writtenBy}
            />
          ) : null}
        </>
      ) : (
        <EventTabs
          eventName={page.event.name}
          agenda={agenda}
          people={
            page.attendanceAction ? (
              <AttendanceMarking eventId={page.event.id} />
            ) : (
              <EventPeople page={page} />
            )
          }
          recordingNotes={recorder.notes}
          onShown={recorder.onShownTab}
        />
      )}
    </>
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
