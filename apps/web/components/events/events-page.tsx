"use client";

import { describeLoadFailure } from "@repo/hooks/error-copy";
import {
  Suspense,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import { OpenLinkedEvent } from "./open-linked-event";
import { CalendarSubscribeMenu } from "./calendar-subscribe-menu";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RolesGlyph } from "@/components/events/chapter-ops-glyphs";
import {
  useAutoAbsent,
  useCalendarBirthdays,
  useCalendarTasks,
  useChapterRoster,
  useEvents,
  useMyPermissions,
  useNow,
  useRequiredOfViewer,
} from "@repo/hooks";
import {
  ALL_CALENDAR_LAYERS,
  DEFAULT_HIDDEN_CALENDAR_KINDS,
  calendarTasksByDay,
  type CalendarItem,
  type CalendarKind,
} from "@repo/hooks/calendar-tasks";
import { addDays } from "@repo/hooks/calendar-time-grid";
import { consecutiveDays, startOfDay } from "@repo/hooks/calendar-time-grid";
import { calendarKindOf } from "@repo/hooks/calendar-tasks";
import { useEventHue } from "@repo/hooks/use-event-types";
import { memberLabel } from "@repo/hooks/display-names";
import {
  AGENDA_ROW_CLASS,
  AgendaBirthdayRow,
  AgendaMarkSlot,
  AgendaTaskRow,
} from "@/components/events/calendar-tasks";
import {
  KindKey,
  MiniMonth,
  WeekStrip,
} from "@/components/events/events-navigator";
import {
  calendarEventFacts,
  EventsTimeGrid,
} from "@/components/events/events-time-grid";
import { eventIdOf, eventKindStyle } from "@/components/events/event-kind";
// A subpath, like `error-copy`: pure functions a test's `@repo/hooks` mock
// must not swallow.
import {
  collapseSeries,
  eventSeriesKey,
  isSeriesEvent,
  seriesCadenceOf,
  seriesHeadOf,
  type EventListEntry,
} from "@repo/hooks/event-series";
import {
  attendanceFieldsOf,
  can,
  canAll,
  CHECK_IN_OPEN_LABEL,
  EVENT_CREATE_PERMISSIONS,
  EVENT_TENTATIVE_LABEL,
  eventIsDated,
  eventSetsRolesApart,
  eventTakesAttendance,
  eventTimingFieldsOf,
  eventsCount,
  SECTION_NAMES,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  useAddressParams,
  useDeadAddressParam,
} from "@/lib/address/use-address-params";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { Button } from "@/components/ui/button";
import { NewButton } from "@/components/ui/new-button";
import { useNewIntent } from "@/components/layout/new-intent";
import { Badge } from "@/components/ui/badge";
import { HeaderSearch } from "@/components/shared/header-search";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { type FilterRow } from "@repo/hooks/filter-rows";
import { ActiveFilterChips, FilterMenu } from "@/components/shared/filter-menu";
import { anyReadUncached } from "@/components/shared/async-states";
import { NestedError, NestedOffline } from "@/components/shared/nested-states";
import { InlineNote, InlineNoteAction } from "@/components/shared/inline-note";
import { Can } from "@/components/shared/can";
import { SectionLabel } from "@/components/shared/section-label";
import { PageActions } from "@/components/layout/page-actions";
import {
  SubscriptionNotice,
  useGatedDialog,
  useSubscriptionGate,
} from "@/components/shared/subscription-gate";
import {
  dashboardCheckboxHitAreaClassName,
  dashboardTableCheckboxClassName,
  denseListClassName,
} from "@/components/shared/table-controls";
import { useToast } from "@/lib/hooks/use-toast";
import { EventDetailSheet } from "@/components/events/event-detail-sheet";
import {
  SuggestedEvents,
  useRecordPlannedEvent,
  type EventPlan,
} from "@/components/ai/suggested-events";
import { EventEditorDialog } from "@/components/events/event-editor-dialog";
import { isoToLocalInput } from "@/components/events/local-input";
import {
  hasKeptDraft,
  readKeptPanel,
  useKeptDraftKeys,
  writeKeptPanel,
} from "@repo/hooks/kept-drafts";
import { pointsLabel } from "@/components/events/event-labels";
import { stateMicrocopy } from "@/lib/state-microcopy";
import { useNetwork } from "@/lib/providers/network-provider";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";
import {
  allDayCheckInWords,
  formatDayHeading,
  eventRunsIntoToday,
  formatContinuingRowTime,
  formatEventRowTime,
  formatRelativeDayTime,
  localIsoDate,
  parseBareDateLocalMidnight,
  parseInstant,
} from "@repo/formatting";
import {
  AGENDA_SPAN_DAYS,
  buildAgenda,
  datedEventDays,
  dateOfKey,
  kindsByDay,
  type AgendaDay,
  type AgendaRow,
} from "@/lib/events/agenda";
import { useIsNarrow } from "@/lib/use-is-narrow";
import {
  checkInClosesAt,
  checkInOpenNow,
} from "@/components/events/check-in-close";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import {
  calendarCreateStart,
  readHiddenKinds,
  writeHiddenKinds,
} from "@/lib/events/events-view";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { cn, getErrorMessage } from "@/lib/utils";
import { EventsPageSkeleton } from "@/components/events/events-skeleton";
import { useShellCached } from "@/lib/shell-cache/shell-cache-sync";

type EventRow = Record<string, unknown>;

/** One empty list, so the address opener sees no change while the kept list draws. */
const NO_EVENTS: readonly EventRow[] = [];
type Entry = EventListEntry<EventRow>;

type TimeFilter = "upcoming" | "past" | "all";
type AttendanceFilter = "all" | "mandatory" | "optional";
type CadenceFilter = "all" | "recurring" | "one-time";

const TIME_OPTIONS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
  { value: "all", label: "All" },
] as const satisfies readonly { value: TimeFilter; label: string }[];

const ATTENDANCE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "mandatory", label: "Required" },
  { value: "optional", label: "Optional" },
] as const satisfies readonly { value: AttendanceFilter; label: string }[];

const CADENCE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "recurring", label: "Repeating" },
  { value: "one-time", label: "One-time" },
] as const satisfies readonly { value: CadenceFilter; label: string }[];

/*
 * The agenda's section label follows the Time filter. The card title it
 * replaced read "Upcoming & Recent Events" whatever the filter said, so under
 * Past it named events the list was not showing.
 */
const TIME_FILTER_LABELS: Record<TimeFilter, string> = {
  upcoming: "Upcoming",
  past: "Past",
  all: "All events",
};

/**
 * When the event starts, for sorting and the time filter. An all-day or
 * time-TBD event starts at the viewer's own midnight of its first day
 * (#6098): its stored time is the saver's midnight, which can be another day
 * in another zone.
 */
function startMsOf(event: EventRow): number | null {
  if (eventIsDated(eventTimingFieldsOf(event))) {
    return typeof event.start_date === "string"
      ? (parseBareDateLocalMidnight(event.start_date)?.getTime() ?? null)
      : null;
  }
  return parseInstant(event.start_time)?.getTime() ?? null;
}

/**
 * At this pane width or wider the navigator is a small month beside the
 * agenda; narrower (beside chat, where the pane can be 375px) it is a week
 * strip over it. Measured on the page, not the viewport (#4022).
 */
const NAVIGATOR_BESIDE_AT = 720;

/** "Nothing today.", "Nothing on Monday.": a day the agenda shows empty. */
function nothingOn(heading: string): string {
  if (heading === "Today" || heading === "Tomorrow" || heading === "Yesterday")
    return `Nothing ${heading.toLowerCase()}.`;
  return `Nothing on ${heading}.`;
}

/** The editor a page was left with open (#4593). */
type KeptEditor = {
  mode: "create" | "edit";
  event: EventRow | null;
  plan: EventPlan | null;
  day: Date | null;
};

/** The editor's kept draft, by how it was opened. */
function editorDraftNameOf(editor: KeptEditor): string {
  if (editor.mode === "edit") {
    return `event-edit:${editor.event ? eventIdOf(editor.event) : ""}`;
  }
  if (editor.plan) return `event-create:plan:${editor.plan.suggestionId}`;
  if (editor.day) return `event-create:at:${editor.day.toISOString()}`;
  return "event-create";
}

export function EventsPage() {
  // The open event, its editor, the picked day and the hour grid are read
  // from the address, and `useSearchParams` needs a boundary of its own.
  return (
    <Suspense fallback={null}>
      <AddressedEventsPage />
    </Suspense>
  );
}

const E = WEB_ADDRESS_PARAMS.events;
const EVENTS_ADDRESS = [E.day, E.event, E.edit, E.hours] as const;

/** A `YYYY-MM-DD` from the address as a local day, or `null` for one that
 * isn't a real day. */
function dayFromParam(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = dateOfKey(value);
  // `dateOfKey` rolls an out-of-range part over: 2026-02-31 is not a day.
  return day && localIsoDate(day) === value ? day : null;
}

function AddressedEventsPage() {
  /*
    The address (#6043, spec § Addresses): `day=` is the picked day, replaced
    as days are picked so Back doesn't walk every one; `event=` is the open
    event and `edit=1` its editor, each pushed; `hours=` is the hour grid,
    pushed. Each close follows the address's rule. The state below follows
    the address: a write here moves both, and Back, Forward or a link moves
    the address first and the state after it.
  */
  const address = useAddressParams(EVENTS_ADDRESS);
  const dayParam = address.values[E.day];
  const eventParam = address.values[E.event];
  const editParam = address.values[E.edit] === "1";
  const hoursParam = address.values[E.hours];
  const { isOffline } = useNetwork();
  const { toast } = useToast();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const { userId } = useFrappUser();
  const [query, setQuery] = useState("");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("upcoming");
  const [attendanceFilter, setAttendanceFilter] =
    useState<AttendanceFilter>("all");
  const [recurrenceFilter, setRecurrenceFilter] =
    useState<CadenceFilter>("all");
  // Bulk actions live behind Select (#3822): the default list has no
  // checkboxes.
  const [selecting, setSelecting] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([]);
  const [detailSheetOpen, setDetailSheetOpen] = useState(false);
  // The chat card's Can't make it opens the sheet with the line open (#4660):
  // one ask for one event, counted so a repeat ask reaches a sheet already
  // showing it, and keyed so another occurrence never inherits it.
  const [excuseAsk, setExcuseAsk] = useState<{
    eventId: string;
    count: number;
  } | null>(null);
  // Set by the editor when a series save rebuilt the event it was opened on.
  const leftEditedEvent = useRef(false);
  // `POST /v1/events` and `PATCH /v1/events/:id` are paid-ops, so the editor's
  // entry points mirror the gate (#841). Routing the dialog through
  // `useGatedDialog` covers all three of them at once — the New event button,
  // a calendar day, and the detail sheet's Edit — and closes the dialog if the
  // subscription lapses while it is open.
  const eventWriteGate = useSubscriptionGate();
  const editorDialog = useGatedDialog(eventWriteGate);
  const [editorMode, setEditorMode] = useState<"create" | "edit">("create");
  // The suggestion a create was opened from, while its form is open.
  const [eventPlan, setEventPlan] = useState<EventPlan | null>(null);
  const recordPlannedEvent = useRecordPlannedEvent();
  const [activeEvent, setActiveEvent] = useState<EventRow | null>(null);
  // The series a list row stands for, by key; its upcoming meetings are
  // derived from the live events below, so a realtime change reaches the
  // open sheet. `null` for a one-time event.
  const [activeSeriesKey, setActiveSeriesKey] = useState<string | null>(null);
  // Set only by a calendar day or hour click, so the "New event" button
  // keeps opening a blank form. Holds the start, hour included.
  const [calendarCreateDay, setCalendarCreateDay] = useState<Date | null>(null);
  // The editor's kept draft (#4593): one per way in, so a calendar slot or a
  // suggestion opens on its own prefill rather than on what New event left.
  const keptKeys = useKeptDraftKeys();
  const editorDraftName = editorDraftNameOf({
    mode: editorMode,
    event: activeEvent,
    plan: eventPlan,
    day: calendarCreateDay,
  });

  // Which form the page had open, kept when the page is left with it open
  // (#4593). Read once when the page mounts: if that form still holds a
  // draft, the officer comes back to it, beside chat, as they left it.
  function keepEditorOpen(next: KeptEditor | null) {
    writeKeptPanel(keptKeys.panel("events"), next);
  }
  // The editor the page was left with, waiting until the page could open it
  // itself (below, once the events and permissions are in).
  const [leftEditor, setLeftEditor] = useState<KeptEditor | null>(() => {
    const left = readKeptPanel<KeptEditor>(keptKeys.panel("events"));
    return left && hasKeptDraft(keptKeys.draft(editorDraftNameOf(left)))
      ? left
      : null;
  });
  // The day the agenda starts on, `null` for today, so a page left open past
  // midnight moves with it. A day picked on the navigator that the agenda
  // isn't showing re-anchors it there (#5560).
  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  // The day last picked on the navigator: its ring.
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  // How many days the agenda reaches; "Show more" adds four weeks.
  const [spanDays, setSpanDays] = useState(AGENDA_SPAN_DAYS);
  // The month the navigator shows and the week strip's first day, `null`
  // for today's.
  const [navMonth, setNavMonth] = useState<Date | null>(null);
  const [stripStartKey, setStripStartKey] = useState<string | null>(null);
  // A day heading's Hours opens the hour grid on that day; `null` is the
  // agenda.
  const [hoursDay, setHoursDay] = useState<Date | null>(null);
  // A column heading's Open narrows the grid to that one day.
  const [hoursSingle, setHoursSingle] = useState(false);
  // The day heading to bring into view, counted so picking the same day
  // again scrolls again.
  const [scrollTarget, setScrollTarget] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const [layoutRef, narrowMeasured] =
    useIsNarrow<HTMLDivElement>(NAVIGATOR_BESIDE_AT);
  const narrow = narrowMeasured === true;
  const eventsQuery = useEvents();
  const autoAbsent = useAutoAbsent();
  // The bulk action posts auto-absent, which is `events:update` and paid-ops
  // on the server, as in the attendance panel. A role without it gets no
  // Select button at all, and a lapsed chapter's button explains itself.
  const { data: permissionsPayload } = useMyPermissions();
  const canMarkAttendance = can(
    "events:update",
    permissionsPayload?.permissions,
  );
  // `POST /v1/events` needs `events:create` and the controller's class-level
  // `members:view`. Without both a calendar day is just a date, not a button
  // that opens a form the server will refuse.
  const canCreateEvents = canAll(
    EVENT_CREATE_PERMISSIONS,
    permissionsPayload?.permissions,
  );
  const { confirm, confirmDialog } = useConfirmDialog();

  // Live updates: any admin creating or editing an event in another tab
  // pushes through immediately. Scoped to the active chapter so we never
  // invalidate another chapter's cache.
  useRealtimeTable({
    table: "events",
    scopeId: activeChapterId,
    invalidate: [["events", activeChapterId]],
    enabled: Boolean(activeChapterId),
  });

  // The list this browser last saw for this member and chapter, drawn while
  // the read is out (#5049). Only the list reads it: the address's event and
  // its `edit=1` / `excuse=1` (`OpenLinkedEvent`), the reopen and New intent
  // below all wait on the live answer, so nothing acts on a kept copy.
  const keptEvents = useShellCached<EventRow[]>("events");
  const fromKept = eventsQuery.isLoading && Array.isArray(keptEvents);
  const events = useMemo<EventRow[]>(
    () => eventsQuery.data ?? (fromKept ? (keptEvents ?? []) : []),
    [eventsQuery.data, fromKept, keptEvents],
  );

  // Reopen the editor the page was left with (#4593), once this viewer could
  // open it from the page: the create or edit permission and the
  // subscription gate, as its buttons have. An edit reopens on the event as
  // it is now, and not at all when the event has gone.
  useEffect(() => {
    if (!leftEditor) return;
    const permitted =
      leftEditor.mode === "edit" ? canMarkAttendance : canCreateEvents;
    if (!permitted || !eventWriteGate.allowed) return;
    let event: EventRow | null = null;
    if (leftEditor.mode === "edit") {
      if (!Array.isArray(eventsQuery.data)) return;
      const id = leftEditor.event ? eventIdOf(leftEditor.event) : "";
      event = events.find((row) => eventIdOf(row) === id) ?? null;
    }
    /* eslint-disable react-hooks/set-state-in-effect -- reopen, once, the form the page was left with */
    setLeftEditor(null);
    if (leftEditor.mode === "edit" && !event) {
      writeKeptPanel(keptKeys.panel("events"), null);
      return;
    }
    setEditorMode(leftEditor.mode);
    setActiveEvent(event);
    setActiveSeriesKey(event ? eventSeriesKey(event) : null);
    setCalendarCreateDay(leftEditor.day);
    setEventPlan(leftEditor.plan);
    /* eslint-enable react-hooks/set-state-in-effect */
    editorDialog.setOpen(true);
  }, [
    leftEditor,
    canMarkAttendance,
    canCreateEvents,
    eventWriteGate.allowed,
    eventsQuery.data,
    events,
    editorDialog,
    keptKeys,
  ]);

  const nowTick = useNow();

  // The open series' meetings that haven't started, soonest first, read from
  // the live list (every series row, whatever the filters), and its head,
  // which holds the rule and the monthly anchor.
  const activeSeries = useMemo(() => {
    if (!activeSeriesKey) return null;
    return events
      .filter((event) => {
        if (eventSeriesKey(event) !== activeSeriesKey) return false;
        const start = startMsOf(event);
        return start !== null && start >= nowTick;
      })
      .sort((a, b) => (startMsOf(a) ?? 0) - (startMsOf(b) ?? 0));
  }, [activeSeriesKey, events, nowTick]);
  const activeSeriesHead = activeSeriesKey
    ? seriesHeadOf(activeSeriesKey, events)
    : null;

  // Tasks and birthdays on the agenda (#4144, #4959): the viewer's own tasks
  // on their due day, the ones they assigned, and members' shared birthdays.
  const calendarTasks = useCalendarTasks();
  const rosterQuery = useChapterRoster();
  const todayStart = startOfDay(new Date(nowTick));
  const todayKey = localIsoDate(todayStart);
  const anchor = (anchorKey ? dateOfKey(anchorKey) : null) ?? todayStart;
  // A timed event that started before today and is still on is listed under
  // Today too, where its check-in is (#5879), while the agenda starts today.
  const carriesToToday = anchorKey === null || anchorKey === todayKey;
  const calendarBirthdays = useCalendarBirthdays(anchor);
  // The colour key's kinds switched off, remembered per user on this
  // browser (#5560); `null` until read or never set, which hides Tasks
  // (#5948, `DEFAULT_HIDDEN_CALENDAR_KINDS`).
  const [storedHidden, setStoredHidden] = useState<Set<CalendarKind> | null>(
    null,
  );
  const [hiddenReadFor, setHiddenReadFor] = useState<string | null>(null);
  if (userId && hiddenReadFor !== userId) {
    setHiddenReadFor(userId);
    setStoredHidden(readHiddenKinds(userId));
  }
  const hiddenKinds: ReadonlySet<CalendarKind> = useMemo(
    () => storedHidden ?? DEFAULT_HIDDEN_CALENDAR_KINDS,
    [storedHidden],
  );
  function toggleKind(kind: CalendarKind) {
    const next = new Set(hiddenKinds);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    setStoredHidden(next);
    writeHiddenKinds(userId, next);
  }
  const nameOf = useMemo(() => {
    const names = new Map(
      (rosterQuery.data ?? []).map((member) => [
        member.user_id,
        member.display_name,
      ]),
    );
    return (memberUserId: string) =>
      memberUserId === userId
        ? "you"
        : memberLabel(names.get(memberUserId), memberUserId);
  }, [rosterQuery.data, userId]);

  const requiredOf = useRequiredOfViewer();
  const eventHue = useEventHue();

  // Search text, attendance policy, cadence. Time (upcoming/past/all) is
  // not here: the navigator's dots and the hour grid show every day's
  // events, whatever the agenda's window.
  const matchesNonTimeFilters = useCallback(
    (event: EventRow) => {
      const queryLower = query.trim().toLowerCase();
      const name = String(event.name ?? "").toLowerCase();
      const location = String(event.location ?? "").toLowerCase();
      // A meeting of a series, head or generated. Only the head carries the
      // rule, so reading `recurrence_rule` alone filed every generated
      // occurrence as one-time.
      const isRecurring = isSeriesEvent(event);
      // Required of this viewer, as the row says (#4132).
      const isMandatory = requiredOf(attendanceFieldsOf(event));

      if (
        queryLower &&
        !name.includes(queryLower) &&
        !location.includes(queryLower)
      ) {
        return false;
      }
      if (attendanceFilter === "mandatory" && !isMandatory) {
        return false;
      }
      if (attendanceFilter === "optional" && isMandatory) {
        return false;
      }
      if (recurrenceFilter === "recurring" && !isRecurring) {
        return false;
      }
      if (recurrenceFilter === "one-time" && isRecurring) {
        return false;
      }
      return true;
    },
    [query, attendanceFilter, recurrenceFilter, requiredOf],
  );

  const calendarEvents = useMemo(
    () => events.filter(matchesNonTimeFilters),
    [events, matchesNonTimeFilters],
  );

  // Tasks and birthdays the search and filters leave: search matches their
  // titles, and the attendance and cadence filters, which only an event can
  // answer, leave none.
  const agendaItems = useMemo<CalendarItem[]>(() => {
    if (attendanceFilter !== "all" || recurrenceFilter !== "all") return [];
    const queryLower = query.trim().toLowerCase();
    const byDay = calendarTasksByDay(
      [...calendarTasks.items, ...calendarBirthdays],
      ALL_CALENDAR_LAYERS,
    );
    return [...byDay.values()]
      .flat()
      .filter(
        (item) => !queryLower || item.title.toLowerCase().includes(queryLower),
      );
  }, [
    calendarTasks.items,
    calendarBirthdays,
    query,
    attendanceFilter,
    recurrenceFilter,
  ]);

  // Upcoming lists from the agenda's first day on, Past back from now, All
  // everything. Soonest first, except Past, which reads back from the
  // latest. A start that can't be read sorts last.
  const anchorMs = anchor.getTime();
  // The day after the anchor, by the calendar: 24 hours lands on 11 PM or
  // 1 AM across a daylight-saving change.
  const dayAfterAnchorMs = addDays(anchor, 1).getTime();
  const filteredEvents = useMemo(() => {
    const now = nowTick;
    const inWindow = calendarEvents.filter((event) => {
      if (timeFilter === "all") return true;
      // A dated event by its days: Upcoming while its last day is at or
      // after the anchor's, so a recruitment week under way still lists.
      const days = datedEventDays(event);
      if (days) {
        if (timeFilter === "upcoming") {
          return days.at(-1)! >= localIsoDate(new Date(anchorMs));
        }
        // Past: begun by now, or by the picked day.
        return (
          days[0]! <=
          localIsoDate(new Date(Math.min(now, dayAfterAnchorMs - 1)))
        );
      }
      const start = startMsOf(event);
      // An event whose start cannot be read is shown under "upcoming" and
      // hidden under "past": it may still be ahead, and hiding it everywhere
      // would lose the row rather than mis-sort it.
      if (start === null) return timeFilter === "upcoming";
      if (timeFilter === "upcoming") {
        return (
          start >= anchorMs ||
          (carriesToToday && eventRunsIntoToday(event, new Date(now)))
        );
      }
      return start < Math.min(now, dayAfterAnchorMs);
    });
    const direction = timeFilter === "past" ? -1 : 1;
    return inWindow.sort((a, b) => {
      const aStart = startMsOf(a);
      const bStart = startMsOf(b);
      if (aStart === null) return bStart === null ? 0 : 1;
      if (bStart === null) return -1;
      return (aStart - bStart) * direction;
    });
  }, [
    calendarEvents,
    timeFilter,
    nowTick,
    anchorMs,
    dayAfterAnchorMs,
    carriesToToday,
  ]);

  // One row per repeating series, its next meeting (#3707); meetings that
  // already happened stay rows of their own.
  const agendaEntries = useMemo(
    () => collapseSeries(filteredEvents, nowTick),
    [filteredEvents, nowTick],
  );

  const agenda = useMemo(
    () =>
      buildAgenda({
        entries: agendaEntries,
        items: agendaItems,
        startOf: (event: EventRow) => event.start_time,
        daysOf: datedEventDays,
        keyOf: eventIdOf,
        carryToAnchor: carriesToToday
          ? (event: EventRow) => eventRunsIntoToday(event, new Date(nowTick))
          : undefined,
        anchor,
        direction: timeFilter === "past" ? -1 : 1,
        spanDays,
        // Today always heads Upcoming and All; under Past, a picked day does.
        forceAnchor: timeFilter !== "past" || anchorKey !== null,
        eventsBeforeAnchor: timeFilter === "all",
        overdueBefore: timeFilter === "upcoming" ? todayKey : undefined,
        hidden: hiddenKinds,
      }),
    // `anchor` is derived from `anchorKey` and today, both listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      agendaEntries,
      agendaItems,
      anchorKey,
      todayKey,
      nowTick,
      timeFilter,
      spanDays,
      hiddenKinds,
    ],
  );

  // The hour grid's tasks and birthdays by day, less what the key hides.
  const gridItemsByDay = useMemo(
    () =>
      calendarTasksByDay(
        agendaItems.filter((item) => !hiddenKinds.has(calendarKindOf(item))),
        ALL_CALENDAR_LAYERS,
      ),
    [agendaItems, hiddenKinds],
  );

  // The navigator's dots: every day's kinds, the same rows the agenda would
  // list there, less what the key switched off.
  const dotsByDay = useMemo(
    () =>
      kindsByDay(
        calendarEvents,
        (event: EventRow) => event.start_time,
        agendaItems,
        hiddenKinds,
        datedEventDays,
        {
          todayKey,
          carries: (event: EventRow) =>
            eventRunsIntoToday(event, new Date(nowTick)),
        },
      ),
    [calendarEvents, agendaItems, hiddenKinds, todayKey, nowTick],
  );

  /*
    The state follows the address when Back, Forward or a link moves it
    (the writes above move both, so these find nothing to do for them).
    Effects, as the editor left open above is: what they follow is outside
    React.
  */
  /* eslint-disable react-hooks/set-state-in-effect -- following the address */
  // The event closed by Back: the sheet goes with it.
  useEffect(() => {
    if (eventParam === null && detailSheetOpen) setDetailSheetOpen(false);
  }, [eventParam, detailSheetOpen]);
  /*
    The editor follows `edit=` only when the address moves it (Back closes
    it, Forward or a reload opens it again), never on a render where the two
    merely differ: the page's own close goes Back, which lands a moment
    later, and the form the page was left with (#4593) reopens without it.
  */
  const [editWanted, setEditWanted] = useState(editParam);
  const editSeen = useRef(editParam);
  useEffect(() => {
    if (editSeen.current === editParam) return;
    editSeen.current = editParam;
    setEditWanted(editParam);
    if (!editParam && editorDialog.open && editorMode === "edit") {
      editorDialog.setOpen(false);
      keepEditorOpen(null);
      if (eventParam !== null) setDetailSheetOpen(true);
    }
    // Only a move of the address acts here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam]);
  // Waits for its event, then opens once, for someone who may edit it; an
  // `edit=1` they may not use is taken out of the address.
  useEffect(() => {
    if (!editWanted || !activeEvent || eventIdOf(activeEvent) !== eventParam)
      return;
    setEditWanted(false);
    if (!canMarkAttendance || !eventWriteGate.allowed) {
      replaceAddress({ [E.edit]: null });
      return;
    }
    if (editorDialog.open) return;
    setDetailSheetOpen(false);
    setEditorMode("edit");
    keepEditorOpen({ mode: "edit", event: activeEvent, plan: null, day: null });
    editorDialog.setOpen(true);
    // `keepEditorOpen` and the dialog's setter are stable in what they do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editWanted, activeEvent, eventParam]);
  // The picked day, from a link, a reload or Back to another page's entry.
  useEffect(() => {
    if (dayParam === null) {
      if (pickedKey !== null && pickedKey !== todayKey) setPickedKey(null);
      return;
    }
    if (dayParam === pickedKey) return;
    const day = dayFromParam(dayParam);
    if (!day) return;
    setPickedKey(dayParam);
    // The month and week strip follow the day the address names.
    setNavMonth(day);
    setStripStartKey(dayParam);
    if (!hoursDay) showDayOnAgenda(day);
    // Follows the address only; the page's own picks move both.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayParam]);
  // The hour grid: opened by Forward or a link, closed by Back.
  useEffect(() => {
    if (hoursParam === null) {
      if (hoursDay) {
        // Back from the grid: the agenda comes back on its day, as its own
        // back arrow does.
        const day = hoursDay;
        setHoursDay(null);
        setHoursSingle(false);
        showDayOnAgenda(day);
      }
      return;
    }
    const day = dayFromParam(hoursParam);
    if (day && (!hoursDay || localIsoDate(hoursDay) !== hoursParam)) {
      setHoursDay(day);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoursParam]);
  /* eslint-enable react-hooks/set-state-in-effect */
  // An event the address names that this member can't see, or that is
  // gone: said in its place and taken out of the address.
  const deadEvent = useDeadAddressParam(
    E.event,
    eventParam,
    Array.isArray(eventsQuery.data) &&
      !eventsQuery.isFetching &&
      eventParam !== null &&
      !events.some((event) => eventIdOf(event) === eventParam),
  );

  // Brings a picked day's heading into view once it has rendered.
  useEffect(() => {
    if (!scrollTarget) return;
    const node = document.getElementById(`events-day-${scrollTarget.key}`);
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [scrollTarget]);

  /**
   * Shows `day` on the agenda: scrolls to its heading when the agenda lists
   * anything there, else starts the agenda on it, so its heading shows,
   * saying so when it's empty. Today always brings the agenda back to
   * today. The span Show more reached stays.
   */
  function showDayOnAgenda(day: Date) {
    const key = localIsoDate(day);
    if (key === todayKey) {
      if (anchorKey !== null) setAnchorKey(null);
    } else if (!agenda.dayKeys.has(key)) {
      setAnchorKey(key);
    }
    setScrollTarget((target) => ({ key, count: (target?.count ?? 0) + 1 }));
  }

  /** The navigator's Today: its month or week, and the agenda, back home. */
  function goToToday() {
    setNavMonth(null);
    setStripStartKey(null);
    setPickedKey(null);
    replaceAddress({ [E.day]: null });
    if (hoursDay) {
      setHoursDay(todayStart);
      replaceAddress({ [E.hours]: localIsoDate(todayStart) });
      return;
    }
    showDayOnAgenda(todayStart);
  }

  function pickDay(day: Date) {
    const key = localIsoDate(day);
    setPickedKey(key);
    // The day is replaced, not pushed: Back doesn't walk every day picked.
    replaceAddress({ [E.day]: key === todayKey ? null : key });
    // On the hour grid, a picked day moves the grid there.
    if (hoursDay) {
      setHoursDay(startOfDay(day));
      replaceAddress({ [E.hours]: key });
      return;
    }
    showDayOnAgenda(day);
  }

  function leaveHours() {
    const day = hoursDay;
    setHoursDay(null);
    setHoursSingle(false);
    closeAddress([E.hours]);
    if (day) showDayOnAgenda(day);
  }

  /** Opens the hour grid on `day`, a step Back returns from. */
  function openHours(day: Date, single: boolean) {
    setHoursDay(startOfDay(day));
    setHoursSingle(single);
    pushAddress({ [E.hours]: localIsoDate(day) });
  }

  const calendarCreateDefaults = useMemo(() => {
    if (!calendarCreateDay) return null;
    const start = new Date(calendarCreateDay);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    return {
      startAt: isoToLocalInput(start.toISOString()),
      endAt: isoToLocalInput(end.toISOString()),
    };
  }, [calendarCreateDay]);

  // What a select-all reaches: the event rows on screen.
  const visibleEventIds = agenda.blocks.flatMap((block) =>
    block.type === "day"
      ? block.day.rows.flatMap((row) =>
          row.kind === "events" ? [eventIdOf(row.entry.event)] : [],
        )
      : [],
  );
  // Only what is on screen counts: a row a filter, a search, the colour key
  // or the agenda's window hides keeps its tick for when it comes back, but
  // the count and the bulk action never reach it, so nothing is marked that
  // the officer can't see.
  const visibleIdSet = new Set(visibleEventIds);
  const selectedIdSet = new Set(selectedEventIds);
  const selectedVisibleIds = selectedEventIds.filter((eventId) =>
    visibleIdSet.has(eventId),
  );
  const allVisibleSelected =
    visibleEventIds.length > 0 &&
    visibleEventIds.every((eventId) => selectedIdSet.has(eventId));

  function toggleAllVisibleEvents(checked: boolean) {
    if (checked) {
      setSelectedEventIds((previous) => [
        ...new Set([...previous, ...visibleEventIds]),
      ]);
      return;
    }
    setSelectedEventIds((previous) =>
      previous.filter((eventId) => !visibleEventIds.includes(eventId)),
    );
  }

  function toggleEventSelection(eventId: string, checked: boolean) {
    if (checked) {
      setSelectedEventIds((previous) => [...new Set([...previous, eventId])]);
      return;
    }
    setSelectedEventIds((previous) =>
      previous.filter((candidate) => candidate !== eventId),
    );
  }

  function stopSelecting() {
    setSelecting(false);
    setSelectedEventIds([]);
  }

  // Keyed the way the selection is (`visibleEventIds`), so a selected id
  // always finds its row.
  const eventsById = useMemo(
    () =>
      new Map(
        events.map((event) => [String(event.id ?? event.name ?? ""), event]),
      ),
    [events],
  );

  // `POST /events/:id/attendance/auto-absent` is real, guarded, per-event
  // support for this action — it records ABSENT for whoever the event
  // required and never checked in or was otherwise marked. It refuses (400)
  // before an event's check-in grace period ends, so an event whose check-in
  // hasn't closed is failed here without being sent, and the rest go ahead.
  async function markSelectedAttendanceComplete() {
    const ids = [...selectedVisibleIds];
    if (ids.length === 0) return;
    const confirmed = await confirm({
      title: `Mark attendance complete for ${ids.length} event${ids.length > 1 ? "s" : ""}?`,
      description:
        "Members who didn't check in and weren't otherwise marked will be recorded absent. This cannot be undone.",
      confirmLabel: "Mark attendance complete",
    });
    if (!confirmed) return;

    // The API refuses (400) an event whose check-in hasn't closed, so it is
    // not sent: it fails here, by name, without the request (FRAPP-WEB-7,
    // #3905).
    const now = new Date();
    const notClosed = ids.flatMap((eventId) => {
      const event = eventsById.get(eventId);
      const closesAt = checkInClosesAt(event?.end_time, now.getTime());
      if (!closesAt) return [];
      // An all-day event closes around the saver's midnight: said by its
      // days where that is true for this officer, never "12:15 AM" (#6144).
      const allDay = event
        ? allDayCheckInWords(
            eventTimingFieldsOf(event),
            { opensAt: null, closesAt },
            now,
          )
        : null;
      return [
        {
          eventId,
          message: allDay?.openAllDay
            ? "Check-in hasn't closed yet; it stays open through the event's last day."
            : `Check-in hasn't closed yet; it closes ${formatRelativeDayTime(closesAt, now)}.`,
        },
      ];
    });
    const toSend = ids.filter(
      (eventId) => !notClosed.some((pending) => pending.eventId === eventId),
    );
    const results = await Promise.allSettled(
      toSend.map((eventId) => autoAbsent.mutateAsync(eventId)),
    );
    // `results` is positionally aligned with `toSend`, which is the only way
    // to name which event failed — `Promise.allSettled` itself carries no id.
    const failures = [
      ...notClosed,
      ...results.flatMap((result, index) =>
        result.status === "rejected"
          ? [
              {
                eventId: toSend[index]!,
                message: getErrorMessage(
                  result.reason,
                  "Try again in a moment.",
                ),
              },
            ]
          : [],
      ),
    ];
    const succeeded = ids.length - failures.length;

    if (failures.length === 0) {
      const totalMarked = results.reduce(
        (sum, result) =>
          sum +
          (result.status === "fulfilled" ? (result.value?.marked ?? 0) : 0),
        0,
      );
      toast({
        title: "Attendance finalized",
        description: `${succeeded} event${succeeded > 1 ? "s" : ""} processed, ${totalMarked} member${totalMarked === 1 ? "" : "s"} marked absent.`,
      });
      // Only the posted ticks clear: one a filter hid stays for when it
      // comes back.
      setSelectedEventIds((previous) =>
        previous.filter((eventId) => !ids.includes(eventId)),
      );
    } else {
      const eventName = (eventId: string) =>
        String(eventsById.get(eventId)?.name ?? eventId);
      const detail = failures
        .map(({ eventId, message }) => `${eventName(eventId)}: ${message}`)
        .join("; ");
      toast({
        title: "Some events couldn't be finalized",
        description: `${succeeded} succeeded, ${failures.length} failed. ${detail}`,
        variant: "destructive",
      });
    }
  }

  /*
   * The states are the nested family with `sole`, not the whole-screen ones:
   * those paint `--card`, which on a flush route redraws the card the route
   * deleted (`spec/ui/web-dashboard/README.md` § Page grammar).
   */
  // New's "New event" (`new-intent.ts`): the form this page's button opens,
  // once the page that holds it is drawn.
  useNewIntent(
    () => openCreate(null),
    canCreateEvents &&
      eventWriteGate.allowed &&
      !eventsQuery.isLoading &&
      !eventsQuery.isError,
  );

  if (isOffline && anyReadUncached(eventsQuery)) {
    return (
      <div className="space-y-4">
        <NestedOffline
          sole
          title={stateMicrocopy.events.offlineTitle}
          description={stateMicrocopy.events.offlineDescription}
          onRetry={() => {
            void eventsQuery.refetch();
          }}
        />
      </div>
    );
  }

  if (eventsQuery.isLoading && !fromKept) {
    return <EventsPageSkeleton />;
  }

  if (eventsQuery.isError) {
    return (
      <div className="space-y-4">
        <NestedError
          sole
          title={stateMicrocopy.events.errorTitle}
          description={describeLoadFailure(eventsQuery.error)}
          onRetry={() => void eventsQuery.refetch()}
        />
      </div>
    );
  }

  const eventWriteControls = eventWriteGate.controlProps();
  const searchText = query.trim();
  // The attendance and cadence filters narrow by kind. Time alone narrows by
  // when, and its miss gets its own line, since the default (Upcoming) hides
  // every past event without the officer having touched a filter.
  const narrowedByKind =
    attendanceFilter !== "all" || recurrenceFilter !== "all";
  const hasEvents = events.length > 0;
  const shownCount = visibleEventIds.length;
  const nowDate = new Date(nowTick);

  // The Filter menu's rows, also drawn as the chips of the filters that are
  // on. Upcoming is Time's resting value, so it counts as no filter.
  const eventFilters: FilterRow[] = [
    {
      key: "time",
      label: "Time",
      options: TIME_OPTIONS,
      value: timeFilter,
      anyValue: "upcoming",
      onChange: (value) => setTimeFilter(value as TimeFilter),
    },
    {
      key: "attendance",
      label: "Attendance",
      options: ATTENDANCE_OPTIONS,
      value: attendanceFilter,
      anyValue: "all",
      onChange: (value) => setAttendanceFilter(value as AttendanceFilter),
    },
    {
      key: "cadence",
      label: "Cadence",
      options: CADENCE_OPTIONS,
      value: recurrenceFilter,
      anyValue: "all",
      onChange: (value) => setRecurrenceFilter(value as CadenceFilter),
    },
  ];

  // The "No events match these filters" line's Clear filters: only the kind
  // filters it blames. Time stays, so an officer working in Past stays there.
  function clearKindFilters() {
    setAttendanceFilter("all");
    setRecurrenceFilter("all");
  }

  // An hour of the hour grid starts then.
  function openCreate(day: Date | null, startHour?: number) {
    const start = day ? calendarCreateStart(day, startHour) : null;
    setEditorMode("create");
    setActiveEvent(null);
    setActiveSeriesKey(null);
    setCalendarCreateDay(start);
    setEventPlan(null);
    keepEditorOpen({ mode: "create", event: null, plan: null, day: start });
    editorDialog.setOpen(true);
  }

  // "This time last year" (#3930): the same form, opened as a copy of last
  // year's event on the same weekday this year.
  function openPlan(plan: EventPlan) {
    setEditorMode("create");
    setActiveEvent(null);
    setActiveSeriesKey(null);
    setCalendarCreateDay(null);
    setEventPlan(plan);
    keepEditorOpen({ mode: "create", event: null, plan, day: null });
    editorDialog.setOpen(true);
  }

  // Any meeting of a series opens with its series, from an agenda row, a
  // past row or the hour grid: the sheet then has the head's rule (a
  // generated meeting carries none) and the series' upcoming meetings.
  function openDetails(
    event: EventRow,
    linked: { excuse: boolean; fromAddress?: boolean } = { excuse: false },
  ) {
    if (!linked.fromAddress) pushAddress({ [E.event]: eventIdOf(event) });
    setExcuseAsk((ask) =>
      linked.excuse
        ? { eventId: eventIdOf(event), count: (ask?.count ?? 0) + 1 }
        : null,
    );
    setActiveEvent(event);
    setActiveSeriesKey(eventSeriesKey(event));
    setDetailSheetOpen(true);
  }

  function renderEventRow(entry: Entry, continuing = false): ReactNode {
    const { event, series } = entry;
    const eventId = eventIdOf(event);
    const eventName = String(event.name ?? "Untitled event");
    const fields = attendanceFieldsOf(event);
    // Required of this viewer, by default or by a role of theirs, as the
    // phone says it (#4132, `spec/behavior/events.md`): the loudest row
    // (#5560). An event that sets roles apart also says so with a badge.
    const isRequired = requiredOf(fields);
    const isTargeted = eventSetsRolesApart(fields);
    // A series says how it repeats after its name, muted, as the phone's row
    // does ("Chapter · Every Sunday"). The day heading above says which day,
    // so the meta line starts at the time.
    const cadence = series ? seriesCadenceOf(events, event) : null;
    // Start to end, "7:00 – 9:00 PM", as the phone's row says it: a member
    // deciding whether to go wants to know when it lets out (2026-11-19).
    // An all-day or time-TBD event says so in place of a time, and a span
    // its days ("All day · December 1 – December 4"), never its midnights (#6098).
    const shape = eventTimingFieldsOf(event);
    const takesAttendance = eventTakesAttendance(shape);
    // Carried onto Today from the day it started (#5879): since when, and
    // until when.
    const time =
      (continuing ? formatContinuingRowTime(event, nowDate) : null) ??
      formatEventRowTime(event, nowDate);
    // Said on the row while it lasts, as the phone's row says it, so a member
    // walking in sees where to check in without opening the event. Never on
    // an event that takes no attendance.
    const checkInOpen =
      takesAttendance &&
      checkInOpenNow(
        event.start_time,
        event.end_time,
        event.check_in_opens_minutes,
        nowTick,
      );
    // One derived value: the row fill and the checkbox must never disagree
    // about whether the row is selected.
    const isSelected = selecting && selectedIdSet.has(eventId);
    const location =
      typeof event.location === "string" && event.location.trim()
        ? event.location.trim()
        : null;
    // An absent fact drops out of the line rather than reading "TBD" or "0".
    const meta = [
      time,
      location,
      takesAttendance ? pointsLabel(event.point_value) : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const hue = eventHue(
      typeof event.event_type_id === "string" ? event.event_type_id : null,
    );
    return (
      <li
        key={`event:${eventId}`}
        // The wash and a required event's edge span the whole row, its
        // selection slot inside the box.
        style={isSelected ? undefined : eventKindStyle(isRequired, hue)}
        className={cn(
          "flex items-center gap-1 rounded-md border border-transparent transition-[filter] hover:brightness-125",
          // Fill means state, never striping.
          isSelected && "bg-popover",
        )}
      >
        {/*
          The row is the control: it opens the event's details. Its accessible
          name is its own text, so it always says exactly what the row shows.
          Its colour is its event type's: a bar and wash in the type's hue,
          sky with no type (#5311). The navigator's dot and the colour key
          name the Events kind in sky; they don't repeat each type.
        */}
        <button
          type="button"
          data-kind="events"
          data-required={isRequired || undefined}
          onClick={() => openDetails(event)}
          className={cn(AGENDA_ROW_CLASS, "min-w-0 flex-1", FOCUS_RING_OFFSET)}
        >
          <AgendaMarkSlot>
            <span
              data-testid="agenda-mark"
              data-hue={hue}
              className="w-1 self-stretch rounded-full"
              style={{ backgroundColor: hue }}
            />
          </AgendaMarkSlot>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-sm font-semibold text-foreground">
                {eventName}
                {cadence ? (
                  <span className="font-normal text-muted-foreground">
                    {` · ${cadence}`}
                  </span>
                ) : null}
              </span>
              {isRequired ? (
                <span
                  className="shrink-0 text-caption font-semibold"
                  style={{ color: hue }}
                >
                  Required
                </span>
              ) : null}
              {shape.is_tentative ? (
                // A status beside the name, not an alarm (#6098).
                <Badge variant="outline" className="shrink-0">
                  {EVENT_TENTATIVE_LABEL}
                </Badge>
              ) : null}
            </span>
            {meta ? (
              <span className="truncate text-caption text-muted-foreground">
                {meta}
              </span>
            ) : null}
            {checkInOpen ? (
              <span className="text-caption font-semibold text-success">
                {CHECK_IN_OPEN_LABEL}
              </span>
            ) : null}
          </span>
          {isTargeted ? (
            <Badge variant="outline" className="shrink-0 gap-1">
              <RolesGlyph className="h-3.5 w-3.5" />
              By role
            </Badge>
          ) : null}
        </button>
        {selectionCell(
          selecting ? (
            <label className={dashboardCheckboxHitAreaClassName}>
              <input
                type="checkbox"
                aria-label={`Select ${eventName}`}
                className={dashboardTableCheckboxClassName}
                checked={isSelected}
                onChange={(change) =>
                  toggleEventSelection(eventId, change.target.checked)
                }
              />
            </label>
          ) : null,
        )}
      </li>
    );
  }

  /*
   * The selection column is reserved whenever this viewer can bulk-mark, in
   * or out of Select and on every kind of row, so entering the mode or
   * checking a row moves nothing (#3822).
   */
  function selectionCell(content: ReactNode): ReactNode {
    return canMarkAttendance ? (
      <span className="flex w-11 shrink-0 items-center justify-center">
        {content}
      </span>
    ) : null;
  }

  function renderAgendaRow(row: AgendaRow<EventRow>): ReactNode {
    if (row.kind === "events") {
      return renderEventRow(row.entry, row.continuing);
    }
    return (
      <li key={row.key} className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          {row.kind === "tasks" ? (
            <AgendaTaskRow item={row.task} nameOf={nameOf} />
          ) : (
            <AgendaBirthdayRow item={row.birthday} />
          )}
        </div>
        {selectionCell(null)}
      </li>
    );
  }

  function renderDay(day: AgendaDay<EventRow>): ReactNode {
    const heading = day.date
      ? (formatDayHeading(day.date, nowDate) ?? "Date not set")
      : "Date not set";
    const headingId = `events-day-${day.key}-label`;
    const dayDate = day.date;
    return (
      <div
        key={day.key}
        id={`events-day-${day.key}`}
        role="group"
        aria-labelledby={headingId}
        className="scroll-mt-4"
      >
        <div className="flex items-center gap-2 px-2 pb-1 pt-3">
          <h3
            id={headingId}
            className="min-w-0 flex-1 text-caption font-semibold text-foreground"
          >
            {heading}
          </h3>
          {dayDate ? (
            // Quiet: the hour grid is a way in, not a second view.
            <button
              type="button"
              aria-label={`Hours for ${heading}`}
              onClick={() => {
                setPickedKey(day.key);
                openHours(dayDate, false);
              }}
              className={cn(
                "flex min-h-7 items-center gap-0.5 rounded-md px-1.5 text-caption font-semibold text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground pointer-coarse:min-h-11",
                FOCUS_RING_OFFSET,
              )}
            >
              Hours
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        {day.rows.length === 0 ? (
          <p className="px-2 pb-1 text-caption text-muted-foreground">
            {nothingOn(heading)}
          </p>
        ) : (
          /*
            `role="list"` restored explicitly: `display:flex` on an `<li>`
            drops its list-item box, and WebKit then stops exposing the list.
          */
          <ul role="list" className={cn(denseListClassName, "space-y-1")}>
            {day.rows.map(renderAgendaRow)}
          </ul>
        )}
      </div>
    );
  }

  const navigatorMonth = navMonth ?? todayStart;
  // The navigator's Today shows only once something has moved off today.
  const showTodayButton =
    anchorKey !== null ||
    pickedKey !== null ||
    stripStartKey !== null ||
    (navMonth !== null &&
      (navMonth.getFullYear() !== todayStart.getFullYear() ||
        navMonth.getMonth() !== todayStart.getMonth()));
  const stripStart =
    (stripStartKey ? dateOfKey(stripStartKey) : null) ?? todayStart;
  const kindKey = (
    <KindKey
      hidden={hiddenKinds}
      counts={agenda.counts}
      onToggle={toggleKind}
      compact={narrow}
    />
  );

  return (
    // A container (#4022): beside chat (#3779) the page is narrow while the
    // window is wide, so its toolbar and rows break on the page's own width
    // (`@xl`, 576px), not the viewport's.
    <div className="@container space-y-4">
      {/*
        The toolbar recedes to the title row's trailing side (#5560): search,
        the one Filter button, Subscribe (#3322), and New event, the page's one
        primary action, outlined in the accent rather than filled, so the
        agenda is what the eye lands on. The route's title is in the top bar
        (`top-bar.tsx`). On a narrow pane (beside chat, the width that swaps
        the month for the week strip) search, Filter and Subscribe are glyphs,
        so the whole toolbar is one row; search opens into its field when
        pressed and closes again on Escape or blur while empty.
      */}
      <PageActions className={cn("gap-x-2 gap-y-2", narrow && "flex-nowrap")}>
        <HeaderSearch
          narrow={narrow}
          value={query}
          onChange={setQuery}
          placeholder="Search events"
          label="Search events by name or location"
          glyphLabel="Search events"
          className="flex-1 basis-full @xl:max-w-56 @xl:basis-auto"
        />
        <FilterMenu filters={eventFilters} thing="events" narrow={narrow} />
        <CalendarSubscribeMenu iconOnly={narrow} />
        <Can allOf={EVENT_CREATE_PERMISSIONS}>
          <NewButton
            thing="event"
            {...eventWriteControls}
            onClick={() => openCreate(null)}
          />
        </Can>
      </PageActions>
      <ActiveFilterChips filters={eventFilters} />

      {/*
        Under the row it explains. Search and the filters stay live: a lapsed
        chapter keeps full visibility of its own calendar.
      */}
      <SubscriptionNotice
        gate={eventWriteGate}
        feature="creating and editing events"
      />

      {/*
        What the chapter held around now last year and hasn't planned (#3930).
        The server lists these only to officers who can edit events (#4549);
        the section also needs Create events, since its answer is the event
        form. Nothing waiting draws nothing.
      */}
      {canCreateEvents ? (
        <SuggestedEvents
          headingId="events-last-year"
          onPlan={openPlan}
          disabled={eventWriteControls.disabled}
        />
      ) : null}

      {deadEvent !== null ? (
        // An event from the address that isn't here (§ Addresses).
        <p role="status" className="text-sm text-muted-foreground">
          That event isn&apos;t available. It may have been deleted, or you may
          not have access.
        </p>
      ) : null}

      <div
        ref={layoutRef}
        // Until the pane is measured it draws the wide layout, which wraps:
        // the agenda keeps at least 320px and drops under the navigator
        // rather than squeezing past a 375px pane (beside-chat floor).
        className={cn(
          "flex gap-6",
          narrow ? "flex-col gap-3" : "flex-wrap items-start",
        )}
      >
        {narrow ? (
          <div className="space-y-1">
            <WeekStrip
              start={stripStart}
              onToday={showTodayButton ? goToToday : undefined}
              onStartChange={(next) =>
                setStripStartKey(
                  localIsoDate(next) === todayKey ? null : localIsoDate(next),
                )
              }
              todayKey={todayKey}
              pickedKey={pickedKey}
              dots={dotsByDay}
              onPick={pickDay}
            />
            {kindKey}
          </div>
        ) : (
          // Beside the agenda, and stays in view while it scrolls.
          <aside
            aria-label="Navigator"
            className="sticky top-0 w-[260px] shrink-0 space-y-3"
          >
            <MiniMonth
              month={navigatorMonth}
              onToday={showTodayButton ? goToToday : undefined}
              onMonthChange={setNavMonth}
              todayKey={todayKey}
              pickedKey={pickedKey}
              dots={dotsByDay}
              onPick={pickDay}
            />
            {kindKey}
          </aside>
        )}

        <div className={cn("min-w-0 flex-1", !narrow && "basis-80")}>
          {hoursDay ? (
            /*
              The hour grid (#4818), reached from a day heading's Hours: that
              day and the two after it, or the day alone on a narrow pane.
              Back returns to the agenda on the same day.
            */
            <section aria-labelledby="events-hours-label" className="space-y-3">
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="toolbar"
                  className="gap-1 px-2"
                  onClick={leaveHours}
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  {SECTION_NAMES.calendar}
                </Button>
                <h2
                  id="events-hours-label"
                  className="min-w-0 flex-1 truncate text-sm font-semibold"
                >
                  {formatDayHeading(hoursDay, nowDate) ?? "Hours"}
                </h2>
              </div>
              <EventsTimeGrid
                days={consecutiveDays(hoursDay, narrow || hoursSingle ? 1 : 3)}
                events={hiddenKinds.has("events") ? [] : calendarEvents}
                tasksByDay={gridItemsByDay}
                nameOf={nameOf}
                factsOf={(event) =>
                  calendarEventFacts(event, requiredOf, eventHue)
                }
                onSelectEvent={(event) => openDetails(event)}
                // A column's heading opens that day alone, whose hours are
                // the keyboard's way to make an event at one.
                onOpenDay={(day) => {
                  setHoursDay(startOfDay(day));
                  setHoursSingle(true);
                  replaceAddress({ [E.hours]: localIsoDate(day) });
                }}
                onCreateAt={(day, hour) => openCreate(day, hour)}
                canCreate={canCreateEvents}
                createDisabled={Boolean(eventWriteControls.disabled)}
                createDescribedBy={eventWriteControls["aria-describedby"]}
                createTitle={eventWriteControls.title}
              />
            </section>
          ) : (
            /*
              One agenda (#5560): the days in order from the anchor, each
              day's events, tasks and birthdays together. A miss among the
              events says which kind of miss it is and offers the way back
              out (`writing.md` §7); the days under it still list the rest.
            */
            <section aria-labelledby="events-list-label">
              {/*
                The agenda's header. Select swaps its trailing controls in
                place, and the select-all sits in the rows' reserved selection
                column, so nothing above or beside the rows moves (#3822).
                Notify assignees and Archive selected were removed rather than
                wired (#336): events have no assignee concept and no archive
                state.
              */}
              <div className="flex min-h-control-list-row items-center gap-1 pointer-coarse:min-h-11">
                <div className="min-w-0 flex-1 px-2">
                  <SectionLabel
                    id="events-list-label"
                    count={
                      selecting
                        ? `${selectedVisibleIds.length} selected`
                        : eventsCount(shownCount)
                    }
                  >
                    {TIME_FILTER_LABELS[timeFilter]}
                  </SectionLabel>
                </div>
                {/*
                  Once in Select, its controls stay until Done, even when no
                  row is on screen (a search emptied the agenda), so the mode
                  always has a way out.
                */}
                {canMarkAttendance && (selecting || shownCount > 0) ? (
                  selecting ? (
                    <>
                      <Button
                        size="toolbar"
                        variant="secondary"
                        {...eventWriteGate.controlProps(
                          autoAbsent.isPending ||
                            selectedVisibleIds.length === 0,
                        )}
                        onClick={() => void markSelectedAttendanceComplete()}
                      >
                        Mark attendance complete
                      </Button>
                      <Button
                        size="toolbar"
                        variant="ghost"
                        onClick={stopSelecting}
                      >
                        Done
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="toolbar"
                      variant="ghost"
                      onClick={() => setSelecting(true)}
                    >
                      Select
                    </Button>
                  )
                ) : null}
                {canMarkAttendance && (selecting || shownCount > 0) ? (
                  <span className="flex w-11 shrink-0 items-center justify-center">
                    {selecting && shownCount > 0 ? (
                      <label className={dashboardCheckboxHitAreaClassName}>
                        <input
                          type="checkbox"
                          aria-label="Select all visible events"
                          className={dashboardTableCheckboxClassName}
                          checked={allVisibleSelected}
                          onChange={(change) =>
                            toggleAllVisibleEvents(change.target.checked)
                          }
                        />
                      </label>
                    ) : null}
                  </span>
                ) : null}
              </div>
              {filteredEvents.length === 0 ? (
                searchText ? (
                  <InlineNote className="px-2">
                    {stateMicrocopy.events.noSearchMatches}{" "}
                    <InlineNoteAction onClick={() => setQuery("")}>
                      Clear search
                    </InlineNoteAction>
                  </InlineNote>
                ) : hasEvents && narrowedByKind ? (
                  <InlineNote className="px-2">
                    {stateMicrocopy.events.noFilterMatches}{" "}
                    <InlineNoteAction onClick={clearKindFilters}>
                      Clear filters
                    </InlineNoteAction>
                  </InlineNote>
                ) : hasEvents ? (
                  <InlineNote className="px-2">
                    {timeFilter === "past"
                      ? stateMicrocopy.events.noPast
                      : stateMicrocopy.events.noUpcoming}{" "}
                    <InlineNoteAction onClick={() => setTimeFilter("all")}>
                      Show all events
                    </InlineNoteAction>
                  </InlineNote>
                ) : (
                  <InlineNote className="px-2">
                    {stateMicrocopy.events.empty}
                  </InlineNote>
                )
              ) : null}
              {agenda.blocks.map((block) =>
                block.type === "day" ? (
                  renderDay(block.day)
                ) : block.type === "overdue" ? (
                  <div
                    key="overdue"
                    id="events-day-overdue"
                    role="group"
                    aria-labelledby="events-day-overdue-label"
                  >
                    <h3
                      id="events-day-overdue-label"
                      className="px-2 pb-1 pt-3 text-caption font-semibold text-destructive-text"
                    >
                      Overdue
                    </h3>
                    <ul
                      role="list"
                      className={cn(denseListClassName, "space-y-1")}
                    >
                      {block.rows.map(renderAgendaRow)}
                    </ul>
                  </div>
                ) : (
                  <p
                    key="quiet-week"
                    className="px-2 pt-3 text-caption text-muted-foreground"
                  >
                    {stateMicrocopy.events.nothingThisWeek}
                  </p>
                ),
              )}
              {agenda.hasMore ? (
                <div className="px-2 pt-3">
                  <Button
                    size="toolbar"
                    variant="ghost"
                    onClick={() =>
                      setSpanDays((days) => days + AGENDA_SPAN_DAYS)
                    }
                  >
                    Show more
                  </Button>
                </div>
              ) : null}
            </section>
          )}
        </div>
      </div>

      {/* `/events?event=<id>` opens that event's sheet (`eventDeepLink`), from
          a link, Back, Forward or a reload. */}
      <Suspense fallback={null}>
        <OpenLinkedEvent
          events={fromKept ? NO_EVENTS : events}
          idOf={eventIdOf}
          onOpen={(event, linked) =>
            openDetails(event, { ...linked, fromAddress: true })
          }
        />
      </Suspense>

      <EventDetailSheet
        open={detailSheetOpen}
        onOpenChange={(open) => {
          setDetailSheetOpen(open);
          // Its back arrow and Escape close by the address's rule.
          if (!open) closeAddress([E.event, E.edit]);
        }}
        event={activeEvent}
        series={activeSeries}
        seriesRule={activeSeriesHead?.recurrence_rule}
        onSelectOccurrence={(occurrence) => {
          setExcuseAsk(null);
          setActiveEvent(occurrence);
          // Another meeting of the same series, in place.
          replaceAddress({ [E.event]: eventIdOf(occurrence) });
        }}
        usingPreviewData={false}
        excuseAsk={excuseAsk}
        onRequestEdit={(event) => {
          pushAddress({ [E.edit]: "1" });
          setActiveEvent(event);
          setDetailSheetOpen(false);
          setEditorMode("edit");
          keepEditorOpen({ mode: "edit", event, plan: null, day: null });
          editorDialog.setOpen(true);
        }}
        onEventDeleted={async () => {
          await eventsQuery.refetch();
        }}
        docked
      />

      <EventEditorDialog
        open={editorDialog.open}
        onOpenChange={(open) => {
          editorDialog.setOpen(open);
          // Closed from inside the page: coming back opens the page, not the
          // form. Its draft, if any, waits for the form to open again.
          if (!open) keepEditorOpen(null);
          // Edit opened from the event's own view, so leaving it (Back,
          // Cancel or Save) goes back there, as Google Calendar does.
          // Unless a series save rebuilt or moved it: its id may be gone,
          // and the list is where the change shows.
          if (
            !open &&
            editorMode === "edit" &&
            activeEvent &&
            !leftEditedEvent.current
          ) {
            setDetailSheetOpen(true);
          }
          // The editor's `edit=1` closes by the address's rule; a series
          // save that left the event closes the event's too.
          if (!open && editorMode === "edit") {
            closeAddress(
              leftEditedEvent.current ? [E.event, E.edit] : [E.edit],
            );
          }
          leftEditedEvent.current = false;
        }}
        onCloseAutoFocus={editorDialog.contentProps.onCloseAutoFocus}
        mode={editorMode}
        docked
        backLabel={editorMode === "edit" ? "Back to event" : "Back to events"}
        event={activeEvent}
        usingPreviewData={false}
        initialStartAt={eventPlan?.startAt ?? calendarCreateDefaults?.startAt}
        initialEndAt={eventPlan?.endAt ?? calendarCreateDefaults?.endAt}
        template={eventPlan?.template}
        initialDated={eventPlan?.dated}
        keptDraft={editorDraftName}
        onCreated={async (eventId) => {
          if (eventPlan) {
            await recordPlannedEvent(eventPlan.suggestionId, eventId);
          }
        }}
        onSaved={async () => {
          await eventsQuery.refetch();
        }}
        onLeftEvent={() => {
          leftEditedEvent.current = true;
        }}
      />
      {confirmDialog}
    </div>
  );
}
