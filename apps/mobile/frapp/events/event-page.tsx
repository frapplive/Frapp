import { type ReactNode, useEffect, useRef, useState } from "react";
import { type ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEventRecordingNow } from "@repo/hooks";
import {
  useEventMinutes,
  useEventMinutesComing,
  useMinutesPeople,
  type EventMinutes as EventMinutesData,
  type MinutesPeople,
} from "@repo/hooks/event-minutes";
import { countOpensPeople, eventOver } from "@repo/hooks/event-over";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage as EventPageData,
} from "@repo/hooks/event-page";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import { MINUTES_BAR_WORDS } from "@repo/hooks/meeting-capture";
import { minutesSaveLine } from "@repo/hooks/minutes-editor";
import { minutesPageRows } from "@repo/hooks/minutes-page";
import { useNow } from "@repo/hooks/use-now";
import { MINUTES_PAGE_EDITOR_COPY, type MinutesPart } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { useAskAboutRow } from "../ask/ask-from";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { MinutesBars } from "../minutes/minutes-bars";
import { useMinutesFailureToast } from "../minutes/minutes-editor";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesRead, MinutesRows } from "../minutes/minutes-read";
import { MinutesFoot, MinutesProperties } from "../minutes/minutes-readers";
import { MinutesWriting } from "../minutes/minutes-writing";
import {
  changeSuggestionPath,
  eventEditPath,
  minutesPartPath,
  minutesPath,
} from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { actionFailure, useFailureToast } from "@repo/ui/phone/failure-toast";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { useOpenedAgain } from "../ui/opened-again";
import { GroupNote } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { toast } from "@repo/ui/phone/toast";
import { useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import {
  BACK_LINE,
  TICKET_NAME_AWAY,
  useTopName,
} from "@repo/ui/phone/way-back";
import { useEventAgendaHere } from "./event-agenda";
import { EventAttachments } from "./event-attachments";
import { AskExcuseSheet, EventExcuses, MyExcuse } from "./event-excuses";
import { useEventMenu } from "./event-menu";
import { EventMinutes } from "./event-minutes";
import { EventPeople } from "./event-people";
import { useEventRecorder } from "./event-recorder";
import { EventTabs } from "./event-tabs";
import { useMinutesStart } from "./minutes-bar";
import { OpenedEvent } from "./opened-event";
import { useStartNowButton } from "./start-now";
import type { SuggestionChange } from "./suggested-task-card";
import { handSuggestionChange } from "./suggestion-change";
import { AttendanceMarking } from "./take-attendance";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";

type Ready = Extract<EventPageData, { status: "ready" }>;

/** Scrolls the page up to its sections, to just under Back's line. */
function useTabsScroll() {
  const { top } = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView | null>(null);
  const bodyY = useRef(0);
  const tabsY = useRef(0);
  return {
    scrollRef,
    onBodyAt: (y: number) => {
      bodyY.current = y;
    },
    onTabsAt: (y: number) => {
      tabsY.current = y;
    },
    toTabs: () =>
      scrollRef.current?.scrollTo({
        y: Math.max(
          0,
          bodyY.current + tabsY.current - top - BACK_LINE - space[3],
        ),
        animated: true,
      }),
  };
}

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
 * Take attendance (3A7, #7006) is in the bar while it is on and
 * someone invited has no mark yet, for whoever takes it: it opens People,
 * where they mark it in place (`take-attendance.tsx`; Paul, 2026-12-14).
 * Once everyone invited is marked it steps aside (#8045; Paul, 2026-12-15:
 * it stayed after 1 of 1), and People still marks. Once the meeting is over
 * the bar offers nothing to do: people open it to read, and People still
 * marks it (#7976). While the meeting is on, a note-taker gets Start minutes
 * (`minutes-bar.tsx`, #7282) as the bar's button, Take attendance
 * beside it, which asks Record, Own notes only or Upload a
 * transcript (#8045). Record makes the bar the
 * recorder until the recording stops (`event-recorder.tsx`,
 * `minutes/recorder-bar.tsx`, #8045); the header keeps the event's name.
 * While any phone records the meeting, the head says Recording beside who
 * is here, to everyone invited, and nobody else is offered Start minutes.
 * Once it is over it opens as its day's ticket (`opened-event.tsx`). Its
 * minutes read on the page itself (`minutes/minutes-read.tsx`), and Tasks,
 * the agenda and the rest each open off a row; the author's own draft is
 * written in the same place (`minutes/minutes-writing.tsx`), with Draft, when
 * it last saved and Post minutes in the bar. Posting makes its tasks and
 * stays here. Minutes not posted yet have their place above
 * (`minutes-not-yet.tsx`, #7281); notes typed in its start card and not yet
 * stored make the way back ask first. Edit, for whoever may change the event,
 * is the bar's button until the event is on and the ⋯'s first row from then;
 * it pushes the form (`eventEditPath`, #7008), greyed while the chapter's
 * plan holds writes, as web's. A posted meeting's suggested-task card's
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
  /** The page is its minutes', and the agenda and People open off its rows. */
  const minuted = draft !== null || minutes.status === "posted";
  const [tab, setTab] = useState<EventPageTab | null>(
    openOnPeople ? "people" : null,
  );
  const { scrollRef, onBodyAt, onTabsAt, toTabs } = useTabsScroll();
  const openPart = (part: MinutesPart) =>
    router.push(minutesPartPath(eventId, part));
  // Take attendance: People, where it is marked.
  const openPeople = () => {
    if (minuted) return openPart("people");
    setTab("people");
    toTabs();
  };
  // A link to People goes on to its page where there are minutes here
  // already, never for some that land under someone reading.
  const minutesRead =
    minutes.status === "none" ? !minutes.reading : minutes.status !== "loading";
  const peopleAsked = useRef(openOnPeople);
  useEffect(() => {
    if (!minutesRead || !peopleAsked.current) return;
    peopleAsked.current = false;
    if (minuted) router.push(minutesPartPath(eventId, "people"));
  }, [minutesRead, minuted, router, eventId]);
  useOpenedAgain(() => {
    setTab(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  });
  useMinutesFailureToast(draft?.editor ?? null);
  const [asking, setAsking] = useState(false);
  const [notesUnsaved, setNotesUnsaved] = useState(false);
  // A draft saves itself as it is typed, unless someone else's save refused
  // it: then leaving would lose what came after.
  const guard = useUnsavedGuard({
    changed: notesUnsaved || (!!draft?.editor.stale && draft.editor.dirty),
  });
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
  // own (`minutesMenuKeys`), and Delete minutes last, after the event's
  // Delete.
  const minutesMenu = useMinutesMenu({
    view: "event",
    saveType: draft?.editor.saveType,
    beforeDelete: draft?.editor.revert,
    onEdit: (meetingId) => router.push(minutesPath(meetingId)),
  });
  const minutesParts =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutesMenu.entriesFor(minutes.meeting, {
          posting: draft?.editor.posting,
        })
      : { rows: [], last: [] };
  const minutesMore: MenuEntry[] = minutesParts.rows;

  // Recording lives on the page (Paul, 2026-12-15): the recorder is its
  // bar, and its notes are a tab, or over its minutes (#8045).
  const shownTab = useRef<EventPageTab | null>(null);
  const recorder = useEventRecorder({
    eventId,
    eventName: page.status === "ready" ? page.event.name : "",
    draftId: draft ? draft.meeting.id : null,
    draftingShown: !minuted,
    live: page.status === "ready" && page.phase === "live",
    notesShown: () => minuted || shownTab.current === "notes",
    onViewNotes: () => {
      setTab("notes");
      toTabs();
    },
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
  // Nor while this phone only keeps a recording of it: that one goes first.
  const keepsOne = recorder.here && !recorder.holding;
  const record = recordedElsewhere || keepsOne ? undefined : recorder.record;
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
    (!!page.countComing || !!minutesStart?.reading);

  // Before it starts, in the two hours ahead: Start now, for whoever may
  // edit it.
  const startNow = useStartNowButton(page.status === "ready" ? page : null);

  const attend =
    page.status === "ready" && page.attendanceAction
      ? {
          label: page.attendanceAction,
          past: page.phase === "past",
          summary: page.count ? { title: page.count.words } : undefined,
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

  // Before an event, whoever may change it comes to do that, so Edit is the
  // bar's. Once it is on, or over and there to be read (Paul, 2026-12-14,
  // #7976), Edit is the ⋯'s first row.
  const editing =
    page.status === "ready" &&
    page.canEdit &&
    page.phase === "upcoming" &&
    !draft &&
    !startNow;
  const more =
    page.status === "ready"
      ? menu.entriesFor(page.event, {
          withEdit: page.canEdit && !editing,
          extra: askRow ? [...minutesMore, askRow] : minutesMore,
          last: minutesParts.last,
        })
      : [];
  const takeAttendance = attendLabel
    ? {
        label: attendLabel,
        symbol: "checkIn" as const,
        track: "event-page: attend label",
        onPress: openPeople,
      }
    : null;
  const beside = takeAttendance ? [takeAttendance] : [];
  const asks = ((): BarAsks => {
    // The recorder holds the bar from the press on Record until the
    // recording stops.
    if (recorder.bar) return recorder.bar;
    if (barReading) return {};
    // While the recording is saved and sent, and while the meeting is on and
    // its minutes are under way, only Take attendance, if it is still owed
    // (Post waits for the meeting to end).
    if (recorder.holding || minutesUnderWay) return { main: takeAttendance };
    // While the meeting is on: Start minutes (Minutes over the reader's own
    // empty draft), with Take attendance beside it until everyone invited is
    // marked.
    if (minutesStart)
      return {
        // Only who else is writing them: the officer's own Minutes button
        // already says they are (no narration, 2026-12-15).
        fact:
          minutesStart.line && !minutesStart.draftId
            ? { title: MINUTES_BAR_WORDS.title, meta: minutesStart.line }
            : null,
        options: beside,
        main: {
          label: minutesStart.label,
          track: "event-page: minutes start label",
          symbol:
            minutesStart.records && !minutesStart.draftId ? "mic" : "minutes",
          pending: minutesStart.pending,
          onPress: minutesStart.onPress,
        },
      };
    // In the two hours before, for whoever may edit it.
    if (startNow) return { main: { ...startNow, symbol: "start" } };
    if (draft)
      return {
        fact: {
          title: MINUTES_PAGE_EDITOR_COPY.draftShort,
          meta: minutesSaveLine(draft.editor) ?? undefined,
        },
        // Still on (Start minutes is not this reader's): Take attendance has
        // no other way in, so it stays beside Post.
        options: beside,
        main: {
          label: draft.editor.posting
            ? MINUTES_PAGE_EDITOR_COPY.posting
            : MINUTES_PAGE_EDITOR_COPY.post,
          pending: draft.editor.posting,
          onPress: () =>
            void draft.editor.post().then((posted) => {
              if (posted) toast({ line: MINUTES_PAGE_EDITOR_COPY.postedToast });
            }),
        },
      };
    if (takeAttendance) return { fact: attend?.summary, main: takeAttendance };
    if (editing)
      return {
        main: {
          label: EVENT_PAGE_WORDS.edit,
          symbol: "edit",
          unmet: hold.hold,
          onPress: () => router.push(eventEditPath(eventId)),
        },
      };
    return {};
  })();
  return (
    <Screen
      refreshable
      scrollRef={scrollRef}
      bar={{
        backTo: EVENT_PAGE_WORDS.back,
        guard: guard.attempt,
        ...asks,
      }}
    >
      <View
        style={styles.body}
        onLayout={(event) => {
          onBodyAt(event.nativeEvent.layout.y);
        }}
      >
        <ReadOnlyRow />
        <EventScreenBody
          page={page}
          more={more}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={() => setAsking(true)}
          onOpenPart={openPart}
          onUnsavedNotes={setNotesUnsaved}
          saveLine={
            draft && minutesUnderWay
              ? [
                  MINUTES_PAGE_EDITOR_COPY.draftShort,
                  minutesSaveLine(draft.editor),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : null
          }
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
          onTabsAt={onTabsAt}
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
      {minutesStart?.menu}
      {menu.dialogs}
      {minutesMenu.dialogs}
      {guard.dialog}
    </Screen>
  );
}

type BodyProps = {
  /** The event's ⋯, on its ticket. */
  more: readonly MenuEntry[];
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onOpenPart: (part: MinutesPart) => void;
  onUnsavedNotes: (unsaved: boolean) => void;
  /** A draft and when it last saved, where the bar doesn't say it. */
  saveLine: string | null;
  tab: EventPageTab | null;
  onTab: (tab: EventPageTab) => void;
  /** Told which tab is on screen. */
  onShownTab: (tab: EventPageTab | null) => void;
  recorder: RecorderParts;
  /** Where its tabs, or its minutes, sit in the body, to scroll to. */
  onTabsAt: (y: number) => void;
  onChangeSuggestion: (change: SuggestionChange) => void;
};

function EventScreenBody({
  page,
  ...rest
}: BodyProps & { page: EventPageData }) {
  switch (page.status) {
    // A recording this phone holds for the meeting is on the phone, so its
    // line and its ways on (Try again, Write it out, Delete) show whatever
    // the page's own read does: the recording's mark leads here, and hides
    // here (#8045).
    case "loading":
      return (
        <>
          {rest.recorder.status}
          <SkeletonRecord label={EVENT_PAGE_WORDS.loading} />
        </>
      );
    case "gone":
      return (
        <>
          {rest.recorder.status}
          <EmptyLine line={EVENT_PAGE_WORDS.gone} />
        </>
      );
    case "error":
      return (
        <>
          {rest.recorder.status}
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
        // Keyed by meeting, as web's: nothing half-typed carries over.
        <ReadyBody key={page.event.id} page={page} {...rest} />
      );
  }
}

function ReadyBody({
  page,
  more,
  minutes,
  minutesPeople,
  onAsk,
  onOpenPart,
  onUnsavedNotes,
  saveLine,
  tab,
  onTab,
  onShownTab,
  recorder,
  onTabsAt,
  onChangeSuggestion,
}: BodyProps & { page: Ready }) {
  useTopName(page.event.name, TICKET_NAME_AWAY);
  const agenda = useEventAgendaHere(page);
  const minutesComing = useEventMinutesComing(
    page.event.id,
    page.phase,
    minutes,
  );
  const over = eventOver(page, minutesPeople, new Date(useNow()));
  const minuted =
    minutes.status === "posted" || minutes.status === "draft" ? minutes : null;
  // How many came opens who did, where People is a page of its own.
  const countOpens = minuted !== null && countOpensPeople(over);
  const attachments = <EventAttachments page={page} agenda={agenda} />;
  return (
    <>
      <OpenedEvent
        page={page}
        over={over}
        more={more}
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
      {saveLine ? <GroupNote>{saveLine}</GroupNote> : null}
      {minuted ? null : attachments}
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
      <View
        onLayout={(event) => onTabsAt(event.nativeEvent.layout.y)}
        style={styles.tabs}
      >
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
            tab={tab}
            onTab={onTab}
            onShown={onShownTab}
          />
        )}
      </View>
      {minuted ? attachments : null}
      {minutes.status === "posted" ? (
        <MinutesFoot meeting={minutes.meeting} writtenBy={minutes.writtenBy} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  tabs: { gap: space[5] },
});
