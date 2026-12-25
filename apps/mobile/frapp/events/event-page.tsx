import { type ReactNode, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useEventRecordingNow } from "@repo/hooks";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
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
  type EventPageFact,
} from "@repo/hooks/event-page";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import {
  MINUTES_BAR_WORDS,
  RECORDING_SCREEN_WORDS,
} from "@repo/hooks/meeting-capture";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import {
  MINUTES_DRAFT_COPY,
  eventTypeColorKeyOrNull,
  type MinutesPart,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  changeSuggestionPath,
  eventEditPath,
  minutesPartPath,
  minutesPath,
} from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { ActionBar } from "../ui/action-bar";
import { Button, IconButton } from "../ui/button";
import { EventDot } from "../ui/chip";
import { FactSymbol } from "../ui/fact-symbol";
import { RecordBars } from "../ui/record-bars";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { useOpenedAgain } from "../ui/opened-again";
import { Screen } from "../ui/screen";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { useMinutesFailureToast } from "../minutes/minutes-editor";
import { MinutesReadersChip } from "../minutes/minutes-readers";
import {
  EmptyLine,
  ErrorCard,
  SkeletonLine,
  SkeletonWords,
} from "../ui/states";
import { actionFailure, useFailureToast } from "../ui/failure-toast";
import { useEventAgendaHere } from "./event-agenda";
import { EventAttachments } from "./event-attachments";
import { AskExcuseSheet, EventExcuses, MyExcuse } from "./event-excuses";
import { EventMinutes } from "./event-minutes";
import { MinutesBars } from "./minutes-bars";
import { EventTabs } from "./event-tabs";
import { AttendanceMarking } from "./take-attendance";
import { EventPeople } from "./event-people";
import { useAskAboutRow } from "../ask/ask-from";
import { loneEntry, useEventMenu } from "./event-menu";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { useEventRecorder } from "./event-recorder";
import { useMinutesStart } from "./minutes-bar";
import { useStartNowButton } from "./start-now";
import type { SuggestionChange } from "./suggested-task-card";
import { handSuggestionChange } from "./suggestion-change";

type Ready = Extract<EventPageData, { status: "ready" }>;

/** What the recorder puts in the body (`event-recorder.tsx`). */
type RecorderParts = {
  notes: ReactNode | undefined;
  status: ReactNode | undefined;
  /**
   * Start minutes is how the minutes start here, or a recording is on its
   * way to them, so there is no start card: one opened now would be taken
   * away mid-sentence when the draft lands.
   */
  startsMinutes: boolean;
  /** A phone is recording the meeting now: the head says so to everyone. */
  recording: boolean;
  /** The start card's Record, unless another phone is recording it. */
  record: ((minutes: Promise<string | null>) => void) | undefined;
};

/**
 * An event's screen on the phone (cutover 3A6, #7005; R3Phones' first three
 * phones, R15Calendar's "Asking to be excused on the phone"), web's
 * `EventPage` (`apps/web/frapp/events/event-page.tsx`) with its words in its
 * order: the head, the live card while it is on, the excuses to decide or
 * the member's own, and the people. What it says, and for whom, is
 * `useEventPage` (`@repo/hooks/event-page`), which web reads too.
 *
 * Pushed at `/event?id=<id>` (`eventPath`). `askOnOpen` (a link's
 * `excuse=1`) opens Ask to be excused once, when it can be asked.
 *
 * Take attendance (3A7, #7006) is on the action bar while it is on and
 * someone invited has no mark yet, for whoever takes it: it opens People,
 * where they mark it in place (`take-attendance.tsx`; Paul, 2026-12-14).
 * Once everyone invited is marked it steps aside (#8045; Paul, 2026-12-15:
 * it stayed after 1 of 1), and People still marks. Once the meeting is over
 * there is no bar: people open it to read, and People still marks it
 * (#7976). While the meeting is on, a note-taker gets Start minutes
 * (`minutes-bar.tsx`, #7282) as the bar's white button, Take attendance
 * beside it, which asks Record, Own notes only or Upload a
 * transcript (#8045). Record makes the bar the
 * recorder until the recording stops (`event-recorder.tsx`,
 * `minutes/recorder-bar.tsx`, #8045); the header keeps the event's name.
 * While any phone records the meeting, the head says Recording beside who
 * is here, to everyone invited, and nobody else is offered Start minutes.
 * Posted minutes add their tabs under the head
 * (`event-minutes.tsx`, #7280), whose People tab then holds who came in
 * place of the screen's own People (3B3, #7286), then the agenda (`event-agenda.tsx`,
 * #7283), and "Edit minutes" to the ⋯ for whoever may edit them, as web's,
 * which opens the one-page editor (`minutesPath`, #7288). Minutes not posted
 * yet take the same slot (`minutes-not-yet.tsx`, #7281); notes typed in its
 * start card and not yet stored make the way back ask first. Edit, for
 * whoever may change the event, pushes its form (`eventEditPath`, 3A9,
 * #7008), greyed while the chapter's plan holds writes, as web's.
 *
 * The author's own draft is reviewed under the same tabs (3B7, #7289;
 * R7Phones 8): the head says Draft and when it last saved, the bar says
 * "Draft · Not posted yet" with Post minutes, which makes the named
 * action items tasks as it posts and lands on Tasks, and Edit minutes in
 * the ⋯ opens the one-page editor. A posted meeting's suggested-task card's
 * Change before creating opens the task form over this screen.
 *
 * Posted minutes add Send in chat to the ⋯ for anyone who reads them
 * (#7285, #8187), from the minutes' own rows (`minutes-menu.tsx`): the
 * conversation picked opens with the minutes waiting in its box as a card.
 * Nothing is sent until Send there.
 */
export function EventScreen({
  eventId,
  askOnOpen = false,
  openOnPeople = false,
}: {
  eventId: string;
  askOnOpen?: boolean;
  /** A link's `tab=people`: open on People, where attendance is marked. */
  openOnPeople?: boolean;
}) {
  const router = useRouter();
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
  const draft = minutes.status === "draft" ? minutes : null;
  const [tab, setTab] = useState<EventPageTab | null>(
    openOnPeople ? "people" : null,
  );
  // Take attendance: People, where it is marked, scrolled up to its tabs.
  const scrollRef = useRef<ScrollView | null>(null);
  const bodyY = useRef(0);
  const tabsY = useRef(0);
  const openTab = (next: EventPageTab) => {
    setTab(next);
    scrollRef.current?.scrollTo({
      y: Math.max(0, bodyY.current + tabsY.current - space[3]),
      animated: true,
    });
  };
  const openPeople = () => openTab("people");
  useOpenedAgain(() => {
    setTab(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  });
  useMinutesFailureToast(draft?.editor ?? null);
  const [asking, setAsking] = useState(false);
  const [notesUnsaved, setNotesUnsaved] = useState(false);
  const guard = useUnsavedGuard({ changed: notesUnsaved });
  const hold = usePaidWriteHold();
  const menu = useEventMenu({ onDeleted: () => router.back() });
  // The link's ask waits until the page knows whether one can be asked, then
  // opens once (state set while rendering, as React's "storing information
  // from previous renders" does, so it opens in the same paint).
  const [askWaiting, setAskWaiting] = useState(askOnOpen);
  const offer = page.status === "ready" && page.myExcuse.kind === "offer";
  const settled =
    page.status === "gone" ||
    page.status === "error" ||
    (page.status === "ready" && page.myExcuse.kind !== "none");
  if (askWaiting && settled) {
    setAskWaiting(false);
    if (offer) setAsking(true);
  }

  // The minutes' rows fold into the event's ⋯ (#7897), as web's: Send to a
  // channel on posted minutes, for anyone who reads them, then the minutes'
  // own (`minutesMenuKeys`: Edit details, Edit minutes, Copy minutes link,
  // Transcript), and Delete minutes last, after the event's Delete. A
  // draft's Edit minutes saves a change from its tabs first, so the editor
  // opens on it rather than on a version its own next save would be
  // refused against.
  const minutesMenu = useMinutesMenu({
    view: "event",
    saveType: draft?.editor.saveType,
    beforeDelete: draft?.editor.revert,
    onEdit: (meetingId) =>
      void (draft ? draft.editor.save() : Promise.resolve()).then(() =>
        router.push(minutesPath(meetingId)),
      ),
  });
  const minutesParts =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutesMenu.entriesFor(minutes.meeting, {
          posting: draft?.editor.posting,
        })
      : { rows: [], last: [] };
  const minutesMore: MenuEntry[] = minutesParts.rows;

  // Recording lives on the page (Paul, 2026-12-15): the recorder is its
  // bar, its notes the Notes tab (#8045).
  const shownTab = useRef<EventPageTab | null>(null);
  const recorder = useEventRecorder({
    eventId,
    eventName: page.status === "ready" ? page.event.name : "",
    draftId: draft ? draft.meeting.id : null,
    draftingShown: minutes.status !== "draft" && minutes.status !== "posted",
    notesShown: () => shownTab.current === "notes",
    onViewNotes: () => openTab("notes"),
  });
  // Whether a phone is recording it, read while it is on, by the rule web
  // reads it by. Not this phone, it is another one, even the same
  // officer's second phone: Record is not offered here then, and writing
  // by hand still is.
  const recordingNow = useEventRecordingNow(eventId, {
    enabled: page.status === "ready" && page.phase === "live",
  });
  const recordedElsewhere =
    recordingNow && !recorder.recording && !recorder.holding;
  const record = recordedElsewhere ? undefined : recorder.record;
  // While the meeting is on: Start minutes, which asks Record or Write by
  // hand (3B8, #7282).
  const minutesStart = useMinutesStart(page.status === "ready" ? page : null, {
    onRecord: record,
  });
  // While the meeting is on, once this reader's minutes are under way (this
  // meeting's recording on its way to them, or their own draft once it has
  // words) there is nothing left to start: the bar offers no Start minutes or
  // Minutes, only Take attendance while it is owed, and Edit minutes is in
  // the ⋯ (Paul, 2026-12-16, #7990: "get rid of the option to have anything
  // there in the bottom"). An empty draft of theirs keeps Minutes, the one
  // way back to it, and to Record after a start that didn't go ahead.
  const minutesUnderWay =
    page.status === "ready" &&
    page.phase === "live" &&
    (recorder.underWay || (!!minutesStart?.draftId && draft !== null));

  // What the bar offers rests on who takes attendance, who is marked and
  // whose minutes these are: it comes once, whole, when all three are read.
  const barReading =
    page.status === "ready" &&
    page.phase === "live" &&
    (page.liveReading || !!minutesStart?.reading);

  // Before it starts, in the two hours ahead: Start now, for whoever may
  // edit it.
  const startNow = useStartNowButton(page.status === "ready" ? page : null);

  const attend =
    page.status === "ready" && page.attendanceAction
      ? {
          label: page.attendanceAction,
          past: page.phase === "past",
          summary: page.live
            ? { title: page.live.title, meta: page.live.detail || undefined }
            : page.cameLine
              ? { title: page.cameLine }
              : undefined,
        }
      : null;
  // Take attendance while it is on and someone invited has no mark yet
  // (#8045): on the bar, beside Start minutes or Post, or alone.
  const attendLabel =
    attend &&
    !attend.past &&
    !(page.status === "ready" && page.attendanceComplete)
      ? attend.label
      : null;

  // Ask with this event attached (#7997), before the deletes.
  const askRow = useAskAboutRow("event", eventId);

  // With the reader's draft open, the event's Edit is the ⋯'s first row, as
  // on web (#5564, #7897).
  const editEvent =
    page.status === "ready" && page.canEdit && !draft
      ? () => router.push(eventEditPath(eventId))
      : null;
  const more =
    page.status === "ready"
      ? menu.entriesFor(page.event, {
          withEdit: !!draft,
          extra: askRow ? [...minutesMore, askRow] : minutesMore,
          last: minutesParts.last,
        })
      : undefined;
  // A ⋯ of one row is that row's own icon button (#7897), as web's.
  const lone = loneEntry(more);

  return (
    <Screen
      refreshable
      scrollRef={scrollRef}
      bar={
        // The recorder holds the bar from the press on Record until the
        // recording stops (or its note box does, over the keyboard). While
        // the recording is saved and sent, and while the meeting is on and
        // its minutes are under way (`minutesUnderWay`), the bar is Take
        // attendance alone, if it is still owed (Post waits for the meeting
        // to end). Otherwise, while the meeting is on, Start minutes is the
        // white button (Minutes over the reader's own empty draft), with
        // Take attendance beside it until everyone invited is marked; while
        // another phone records the meeting it offers no Record. After it,
        // a draft's bar is
        // Post minutes alone. A meeting that is over has no bar at all:
        // people open it to read its minutes, so Edit attendance, rarely
        // needed by then, is a row in its ⋯ (Paul, 2026-12-14, #7976). In
        // the two hours before, whoever may edit it gets Start now.
        recorder.bar ??
        (barReading ? undefined : recorder.holding || minutesUnderWay ? (
          attendLabel ? (
            <ActionBar
              main={{
                label: attendLabel,
                track: "event-page: attend label",
                onPress: openPeople,
              }}
            />
          ) : undefined
        ) : minutesStart ? (
          <>
            <ActionBar
              summary={
                // Only who else is writing them: the officer's own Minutes
                // button already says they are (no narration, 2026-12-15).
                minutesStart.line && !minutesStart.draftId
                  ? { title: MINUTES_BAR_WORDS.title, meta: minutesStart.line }
                  : undefined
              }
              options={
                attendLabel ? (
                  <Button
                    track="event-page: attend label"
                    label={attendLabel}
                    onPress={openPeople}
                  />
                ) : undefined
              }
              main={{
                label: minutesStart.label,
                track: "event-page: minutes start label",
                symbol:
                  minutesStart.records && !minutesStart.draftId
                    ? "mic"
                    : undefined,
                pending: minutesStart.pending,
                onPress: minutesStart.onPress,
              }}
            />
            {minutesStart.menu}
          </>
        ) : startNow ? (
          <ActionBar main={startNow} />
        ) : (
          ((draft ? (
            <ActionBar
              summary={{ title: MINUTES_DRAFT_COPY.barTitle }}
              options={
                // Still on (Start minutes is not this reader's): Take
                // attendance has no other way in, so it stays beside Post.
                attendLabel ? (
                  <Button
                    track="event-page: attend label"
                    label={attendLabel}
                    onPress={openPeople}
                  />
                ) : undefined
              }
              main={{
                label: draft.editor.posting
                  ? MINUTES_DRAFT_COPY.posting
                  : MINUTES_DRAFT_COPY.post,
                pending: draft.editor.posting,
                onPress: () =>
                  void draft.editor
                    .post({ sendMessages: true })
                    .then((posted) => {
                      if (!posted) return;
                      toast({ line: MINUTES_DRAFT_COPY.postedToast });
                      setTab("tasks");
                    }),
              }}
            />
          ) : undefined) ??
          (attend && attendLabel ? (
            <ActionBar
              summary={attend.summary}
              main={{
                label: attendLabel,
                track: "event-page: attend label",
                onPress: openPeople,
              }}
            />
          ) : undefined))
        ))
      }
      header={
        <Header
          lead="back"
          backTo={EVENT_PAGE_WORDS.back}
          onLead={() => guard.attempt(() => router.back())}
          thing={page.status === "ready" ? page.event.name : undefined}
          action={
            editEvent || lone ? (
              <View style={styles.actions}>
                {lone ? (
                  <IconButton
                    track="event-page: lone label"
                    symbol={lone.icon}
                    label={lone.label}
                    onPress={lone.onSelect}
                  />
                ) : null}
                {editEvent ? (
                  <Button
                    label={EVENT_PAGE_WORDS.edit}
                    unmet={hold.hold}
                    onPress={editEvent}
                  />
                ) : null}
              </View>
            ) : undefined
          }
          more={lone ? undefined : more}
        />
      }
    >
      <View
        style={styles.body}
        onLayout={(event) => {
          bodyY.current = event.nativeEvent.layout.y;
        }}
      >
        <ReadOnlyRow />
        <EventScreenBody
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={() => setAsking(true)}
          onOpenPart={(part) => router.push(minutesPartPath(eventId, part))}
          onUnsavedNotes={setNotesUnsaved}
          tab={tab}
          onTab={setTab}
          onShownTab={(shown) => {
            shownTab.current = shown;
          }}
          recorder={{
            notes: recorder.notes,
            status: recorder.status,
            startsMinutes: !!minutesStart || recorder.coming,
            recording: recorder.recording || (recordingNow && !recorder.here),
            record,
          }}
          onTabsAt={(y) => {
            tabsY.current = y;
          }}
          onChangeSuggestion={(change) => {
            handSuggestionChange(change);
            router.push(changeSuggestionPath());
          }}
        />
      </View>
      {page.status === "ready" ? (
        <AskExcuseSheet
          eventId={eventId}
          subtitle={page.askSubtitle}
          editing={page.myExcuse.kind === "sent" ? page.myExcuse.reason : null}
          open={asking}
          onClose={() => setAsking(false)}
        />
      ) : null}
      {recorder.sheets}
      {menu.dialogs}
      {minutesMenu.dialogs}
      {guard.dialog}
    </Screen>
  );
}

function EventScreenBody({
  page,
  minutes,
  minutesPeople,
  onAsk,
  onOpenPart,
  onUnsavedNotes,
  tab,
  onTab,
  onShownTab,
  recorder,
  onTabsAt,
  onChangeSuggestion,
}: {
  page: EventPageData;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onOpenPart: (part: MinutesPart) => void;
  onUnsavedNotes: (unsaved: boolean) => void;
  tab: EventPageTab | null;
  onTab: (tab: EventPageTab) => void;
  /** Told which tab is on screen. */
  onShownTab: (tab: EventPageTab | null) => void;
  recorder: RecorderParts;
  /** Where the tabs sit in the body, for Take attendance to scroll to. */
  onTabsAt: (y: number) => void;
  onChangeSuggestion: (change: SuggestionChange) => void;
}) {
  switch (page.status) {
    // A recording this phone holds for the meeting is on the phone, so its
    // line and its ways on (Try again, Write it out, Delete) show whatever
    // the page's own read does: the recording's mark leads here, and hides
    // here (#8045).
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
          <EmptyLine line={EVENT_PAGE_WORDS.gone} />
        </>
      );
    case "error":
      return (
        <>
          {recorder.status}
          <View style={styles.inset}>
            <ErrorCard
              title={EVENT_PAGE_WORDS.cantLoad}
              error={page.error}
              retrying={page.retrying}
              onRetry={page.retry}
            />
          </View>
        </>
      );
    default:
      return (
        // Keyed by meeting, as web's: nothing half-typed carries over.
        <ReadyBody
          key={page.event.id}
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={onAsk}
          onOpenPart={onOpenPart}
          onUnsavedNotes={onUnsavedNotes}
          tab={tab}
          onTab={onTab}
          onShownTab={onShownTab}
          recorder={recorder}
          onTabsAt={onTabsAt}
          onChangeSuggestion={onChangeSuggestion}
        />
      );
  }
}

function ReadyBody({
  page,
  minutes,
  minutesPeople,
  onAsk,
  onOpenPart,
  onUnsavedNotes,
  tab,
  onTab,
  onShownTab,
  recorder,
  onTabsAt,
  onChangeSuggestion,
}: {
  page: Ready;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onOpenPart: (part: MinutesPart) => void;
  onUnsavedNotes: (unsaved: boolean) => void;
  tab: EventPageTab | null;
  onTab: (tab: EventPageTab) => void;
  /** Told which tab is on screen. */
  onShownTab: (tab: EventPageTab | null) => void;
  recorder: RecorderParts;
  /** Where the tabs sit in the body, for Take attendance to scroll to. */
  onTabsAt: (y: number) => void;
  onChangeSuggestion: (change: SuggestionChange) => void;
}) {
  const agenda = useEventAgendaHere(page);
  const minutesComing = useEventMinutesComing(
    page.event.id,
    page.phase,
    minutes,
  );
  return (
    <>
      <EventHead
        page={page}
        posted={minutes.status === "posted" ? minutes.postedLine : null}
        postedComing={minutesComing}
        readersMeeting={minutes.status === "posted" ? minutes.meeting : null}
        recording={recorder.recording}
      />
      {minutes.status === "draft" ? (
        <NotPostedFlag saved={minutes.savedLine} meeting={minutes.meeting} />
      ) : null}
      <EventAttachments page={page} agenda={agenda} />
      {minutesComing ? null : (
        <EventMinutes
          minutes={minutes}
          event={{
            id: page.event.id,
            name: page.event.name,
            start: page.event.start_time,
          }}
          onUnsavedNotes={onUnsavedNotes}
          onChangeSuggestion={onChangeSuggestion}
          onRecord={recorder.record}
          // A study session has no minutes to start (#8758).
          startElsewhere={recorder.startsMinutes || page.studySession}
        />
      )}
      {page.excuses && page.excuses.rows.length > 0 ? (
        <EventExcuses eventId={page.event.id} excuses={page.excuses} />
      ) : null}
      <MyExcuse eventId={page.event.id} mine={page.myExcuse} onAsk={onAsk} />
      {recorder.status}
      {/* Posted minutes, and the author's draft, hold who came in their
          People tab (3B3, 3B7); before that, and in a chapter that shows
          readers no attendance, People holds the event's own people. */}
      <View
        onLayout={(event) => onTabsAt(event.nativeEvent.layout.y)}
        style={styles.tabs}
      >
        {minutesComing ? (
          <MinutesBars />
        ) : (
          <EventTabs
            eventName={page.event.name}
            agenda={agenda}
            minutes={minutes}
            minutesPeople={minutesPeople}
            people={<EventPeople page={page} />}
            marking={
              page.attendanceAction ? (
                <AttendanceMarking eventId={page.event.id} />
              ) : undefined
            }
            recordingNotes={recorder.notes}
            tab={tab}
            onTab={onTab}
            onShown={onShownTab}
            onOpenPart={onOpenPart}
          />
        )}
      </View>
    </>
  );
}

/**
 * The type and Required, the name, when, and the quiet line (R3Phones), led
 * by who posted the minutes once they are (R7Phones 2), with the lock chip
 * naming who can read them (#7891). While it is on, "Now" leads the time and
 * who is here follows it; once it is over, how many came (Paul, 2026-12-14:
 * no Happening now card). While a phone records the meeting, a red dot and
 * Recording sit beside who is here, for everyone who can open it (#8045).
 */
function EventHead({
  page,
  posted,
  postedComing,
  readersMeeting,
  recording,
}: {
  page: Ready;
  posted: string | null;
  /** Who posted the minutes is on its way: its line is held. */
  postedComing: boolean;
  /** Posted minutes: whose readers to name. */
  readersMeeting: Pick<MeetingMinutes, "id"> | null;
  /** A phone is recording the meeting now. */
  recording: boolean;
}) {
  const dot = eventTypeColorKeyOrNull(page.type?.color ?? null);
  const where = page.event.location?.trim() || null;
  const meta = [posted, where].filter(Boolean).join(" · ");
  const live = page.phase === "live" ? page.live : null;
  // Your own hours after how many came, at a study session (#8758).
  const came =
    page.phase === "past"
      ? [page.cameLine, page.ownStudy].filter(Boolean).join(" · ") || null
      : null;
  const reading = page.liveReading || page.cameReading;
  return (
    <View style={[styles.inset, styles.head]}>
      {page.type || page.facts.length > 0 || readersMeeting ? (
        <View style={styles.typeLine}>
          {page.type ? (
            <View style={styles.type}>
              {dot ? <EventDot type={dot} /> : null}
              <Text style={styles.typeName}>{page.type.name}</Text>
            </View>
          ) : null}
          {page.facts.map((fact) => (
            <FactSymbol
              key={fact.kind}
              icon={FACT_SYMBOLS[fact.kind]}
              word={fact.word}
              label={fact.label}
            />
          ))}
          {readersMeeting ? (
            <MinutesReadersChip meeting={readersMeeting} />
          ) : null}
        </View>
      ) : null}
      <Text accessibilityRole="header" style={styles.name}>
        {page.event.name}
      </Text>
      {page.when ? (
        <Text style={styles.when}>
          {page.phase === "live" ? (
            <Text style={styles.now}>{`${EVENT_PAGE_WORDS.now} · `}</Text>
          ) : null}
          {page.when}
        </Text>
      ) : null}
      {live || reading || came || recording ? (
        <View style={styles.hereLine}>
          {live ? (
            <Text style={[styles.when, styles.shrink]}>
              {[live.title, live.detail].filter(Boolean).join(" · ")}
            </Text>
          ) : reading ? (
            // Who is here, or how many came, is on its way: its line is held.
            <View style={styles.hereReading}>
              <SkeletonLine width="medium" />
              <Text style={styles.when}> </Text>
            </View>
          ) : came ? (
            <Text style={[styles.when, styles.shrink]}>{came}</Text>
          ) : null}
          {recording ? (
            <View
              accessible
              accessibilityLabel={RECORDING_SCREEN_WORDS.recording}
              style={styles.recording}
            >
              <View style={styles.recordingDot} />
              <Text style={styles.recordingWord}>
                {RECORDING_SCREEN_WORDS.recording}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {postedComing ? (
        <View>
          <SkeletonWords size="meta" width="long" />
          <SkeletonWords size="meta" width="short" />
        </View>
      ) : meta ? (
        <Text style={styles.meta}>{meta}</Text>
      ) : null}
      {page.description ? (
        <Text style={styles.description}>{page.description}</Text>
      ) : null}
    </View>
  );
}

/** Each fact's symbol (#7897), web's `FACT_ICONS`. */
const FACT_SYMBOLS: Record<EventPageFact["kind"], SymbolName> = {
  required: "attendance",
  repeats: "restart",
  points: "points",
  tentative: "problem",
  calendarOnly: "calendar",
};

/**
 * The author's own draft, flagged in the warning colour until it posts
 * (Paul, 2026-12-14), with when it last saved and who will read it (#7891).
 * Post stays on the bar. Web's `NotPostedFlag`.
 */
function NotPostedFlag({
  saved,
  meeting,
}: {
  saved: string | null;
  meeting: Pick<MeetingMinutes, "id">;
}) {
  return (
    <View accessibilityLabel={EVENT_PAGE_WORDS.notPosted} style={styles.flag}>
      <Text style={styles.flagWord}>{EVENT_PAGE_WORDS.notPosted}</Text>
      <Text numberOfLines={1} style={[styles.meta, styles.grow]}>
        {saved ?? ""}
      </Text>
      <MinutesReadersChip meeting={meeting} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  tabs: { gap: space[5] },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  typeLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  type: { flexDirection: "row", alignItems: "center", gap: space[2] },
  typeName: { ...text("label"), color: color.textMuted },
  name: { ...text("display"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  description: { ...text("body"), color: color.text, marginTop: space[2] },
  now: { color: color.ok },
  hereLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[3],
  },
  hereReading: { width: "60%", flexDirection: "row", alignItems: "center" },
  shrink: { flexShrink: 1 },
  recording: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  recordingDot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.bad,
  },
  recordingWord: { ...text("body", "semibold"), color: color.bad },
  flag: {
    marginHorizontal: size.screenInset,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.warnEdge,
    backgroundColor: color.warnWash,
    paddingHorizontal: space[3],
    paddingVertical: space[2.5],
  },
  flagWord: { ...text("body", "semibold"), color: color.warn },
  grow: { flex: 1 },
});
