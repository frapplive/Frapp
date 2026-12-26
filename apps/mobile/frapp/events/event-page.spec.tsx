import {
  handSuggestionEvent,
  handedActionItemTask,
  handedSuggestionChange,
  handedSuggestionEvent,
} from "./suggestion-change";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventMinutes, MinutesPeople } from "@repo/hooks/event-minutes";
import type { EventPage } from "@repo/hooks/event-page";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import type { MinutesReadersDto } from "@repo/hooks/minutes-readers";
import type { SuggestedTaskCard } from "@repo/hooks/suggested-task-card";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { color, space } from "@repo/theme/phone";
import type { BarAsks } from "../ui/bar-asks";
import { tellOpenedAgain } from "../ui/opened-again";
import { EventTabs } from "./event-tabs";

/**
 * An event's screen on the phone (#7005), web's `EventPage`
 * (`apps/web/frapp/events/event-page.tsx`). What the page says for whom is
 * `useEventPage`'s, specified where it lives; these pin what the screen
 * draws from it and the writes its buttons make, in web's words.
 */
const INSETS = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => INSETS,
}));

const state = vi.hoisted(() => ({
  agenda: { visible: false } as unknown,
  removeMinutes: vi.fn(),
  permissions: [] as string[],
  readOnly: null as { title: string; meta: string } | null,
  minutesBar: null as unknown,
  // The recorder is `event-recorder.spec.tsx`'s; here, what it hands over.
  recorder: {
    bar: undefined as BarAsks | undefined,
    holding: false,
    underWay: false,
    coming: false,
    here: false,
    recording: false,
    notes: undefined as ReactNode,
    status: undefined as ReactNode,
    sheets: null as ReactNode,
    record: vi.fn(),
  },
  /** What the recorder was handed (`notesShown`, `onViewNotes`). */
  recorderAsked: null as null | {
    notesShown: () => boolean;
    onViewNotes: () => void;
  },
  /** Who is recording which event now (`useLiveMeetingRecordings`). */
  liveRecordings: [] as { event_id: string; user_id: string }[],
  liveRecordingsRead: [] as boolean[],
  toast: vi.fn(),
  /** Upload a transcript from Start minutes (#8045 step 5). */
  meetingNotes: true,
  startMinutes: vi.fn(),
  sendTranscript: vi.fn(),
  picked: null as
    null | { ok: true; text: string } | { ok: false; problem: string },
  startNow: vi.fn(),
  ask: vi.fn(),
  page: { status: "loading" } as EventPage,
  minutes: { status: "none" } as EventMinutes,
  people: null as MinutesPeople | null,
  /** The slot for minutes not posted yet (`useMinutesNotYet`). */
  notYet: { status: "hidden" } as { status: "hidden" | "loading" },
  push: vi.fn(),
  send: vi.fn(),
  edit: vi.fn(),
  withdraw: vi.fn(),
  decide: vi.fn(),
  canAddEvents: false,
  hold: null as string | null,
  card: null as SuggestedTaskCard | null,
  /** Who can read the minutes (#7891), or null while it loads. */
  readers: null as MinutesReadersDto | "coming" | null,
  /** Which meetings the head's lock chip read the readers of. */
  readersFor: [] as (string | null)[],
  /** Send in chat's picker (#7285, #8187): the conversations it offers. */
  channels: [
    { id: "ch1", name: "general", type: "TEXT", can_post: true },
    { id: "ch2", name: "brothers", type: "TEXT", can_post: true },
  ] as Record<string, unknown>[],
  /** A Not tasks row's Assign and Make a task (#6062). */
  make: vi.fn(),
}));

// Attachments are `event-attachments.spec.tsx`'s.
vi.mock("./event-attachments", () => ({ EventAttachments: () => null }));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  // Send in chat's picker lists its conversations (#7285).
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
// The chapter's word for points (#7551): the task form reads it.
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
  pointWordsOf: () => ({ point: "point", points: "points" }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    // In front for as long as it is drawn.
    useFocusEffect: (effect: () => undefined | (() => void)) =>
      useEffect(effect, [effect]),
    useRouter: () => ({ back: vi.fn(), push: state.push }),
  };
});
// Marking is `take-attendance.spec.tsx`'s; here it only stands in People.
vi.mock("./take-attendance", async () => {
  const { Text } = await import("react-native");
  return { AttendanceMarking: () => <Text>Marking attendance</Text> };
});
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
// Who may add a Coming up date to the calendar (#7008).
vi.mock("@repo/hooks/coming-up-tracking", () => ({
  useComingUpTracking: () => ({ canCreateEvents: state.canAddEvents }),
}));
vi.mock("./event-recorder", () => ({
  useEventRecorder: (asked: NonNullable<typeof state.recorderAsked>) => {
    state.recorderAsked = asked;
    return state.recorder;
  },
}));
// Start minutes is `recording.spec.tsx`'s; here, whether it shows.
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useMinutesBar: () => state.minutesBar,
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMakeActionItemTask: () => ({ mutateAsync: state.make, isPending: false }),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  toast: state.toast,
  errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
}));
vi.mock("@repo/hooks/start-minutes", () => ({
  MinutesStartError: class extends Error {},
  useStartMinutes: () => ({ start: state.startMinutes, isPending: false }),
}));
// Upload a transcript (#8045): what it sends is the hook's own
// spec's; here, that the menu picks, starts the minutes and hands it on.
vi.mock("@repo/hooks/meeting-transcript", () => ({
  useSendMeetingTranscript: () => ({
    send: state.sendTranscript,
    pending: false,
  }),
}));
vi.mock("@/frapp/minutes/transcript-file", () => ({
  pickMeetingTranscript: async () => state.picked,
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ meetingNotes: state.meetingNotes, ready: true }),
}));
// The agenda is `event-agenda.spec.tsx`'s; these events draw none.
vi.mock("@repo/hooks/event-agenda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-agenda")>()),
  useEventAgenda: () => state.agenda,
}));
vi.mock("@/lib/ask", async () => ({
  ...(await vi.importActual<typeof import("@/lib/ask")>("@/lib/ask")),
  ask: (question: unknown) => state.ask(question),
}));
vi.mock("@repo/hooks/event-page", async () => {
  const actual = await vi.importActual<typeof import("@repo/hooks/event-page")>(
    "@repo/hooks/event-page",
  );
  return {
    ...actual,
    useEventPage: () => state.page,
    useStartNow: () => ({ start: state.startNow, pending: false }),
  };
});
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: () => state.minutes,
  useMinutesPeople: () => state.people,
}));
// Who can read the minutes (#7891): the shared view over what the server
// says, read alone (the head's lock chip reads no library).
vi.mock("@repo/hooks/minutes-readers", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-readers")>();
  return {
    ...real,
    useMinutesReadersView: (meetingId: string | null | undefined) => {
      state.readersFor.push(meetingId ?? null);
      if (!meetingId || !state.readers) return null;
      return state.readers === "coming"
        ? "coming"
        : real.minutesReadersView(state.readers);
    },
  };
});
// The suggested-task card's rules are `suggested-task-card.spec.ts`'s.
vi.mock("@repo/hooks/suggested-task-card", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/suggested-task-card")>()),
  useSuggestedTaskCard: () => state.card,
}));
// A draft's who finder lists these two.
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u2", display_name: "Tess Vaughn", role_ids: [] },
      { user_id: "u3", display_name: "Sam Whitlock", role_ids: [] },
    ],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/event-who-choices")>();
  return {
    ...real,
    useWhoChoices: () => ({
      ...real.whoChoicesFrom(
        [],
        [],
        [
          { user_id: "u2", display_name: "Tess Vaughn" },
          { user_id: "u3", display_name: "Sam Whitlock" },
        ],
        { people: true, roles: false, rolesLoaded: true, tiersLoaded: true },
      ),
      loading: false,
      failed: false,
    }),
  };
});
// A To tell row's words for a conversation read the chat (#7531).
vi.mock("@repo/hooks/minutes-tell", () => ({
  useMinutesTellLabel: (row: {
    to: { kind: string };
    toLabel: string | null;
  }) => (row.to.kind === "channel" ? "#general" : row.toLabel),
}));
// The slot for minutes not posted yet is `minutes-not-yet.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => state.notYet,
  useMinutesStartCard: () => null,
}));
// Send in chat's and To tell's picker read their list in the shared
// hook (`@repo/hooks/use-forward-destinations`, #7062), by its own paths.
vi.mock("@repo/hooks/use-chat", () => ({
  useChannels: () => ({
    data: state.channels,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: {},
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// The task form's From reads the who directory (#7897).
// Who may ask (#7997): off unless a test turns it on, so each ⋯ reads as
// it did for a member without Frapp Intelligence.
const askAccess = vi.hoisted(() => ({ current: "no" as "yes" | "no" }));
const startThread = vi.hoisted(() => vi.fn(() => "t-new"));
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () => askAccess.current,
}));
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [] }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const write = (fn: ReturnType<typeof vi.fn>) => ({
    mutate: fn,
    isPending: false,
  });
  return {
    ...names,
    useAskThreads: () => ({ startThread }),
    useReadOnlyNotice: () => state.readOnly,
    EVENT_PEOPLE_SHOWN: 8,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    // Report this on a suggestion is for a member who may use AI (#4315).
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useMemberDisplayNames: () => ({
      avatarTintFor: () => null,
      avatarFor: () => null,
      nameFor: (id: string) =>
        ({ u2: "Tess Vaughn", u3: "Sam Whitlock" })[id] ?? id,
      byId: {},
    }),
    useViewerUserId: () => "u1",
    useEventRecordingNow: (
      eventId: string,
      options?: { enabled?: boolean },
    ) => {
      state.liveRecordingsRead.push(options?.enabled ?? true);
      return (
        options?.enabled !== false &&
        state.liveRecordings.some((row) => row.event_id === eventId)
      );
    },
    useChannels: () => ({
      data: state.channels,
      isPending: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useSendEventExcuse: () => write(state.send),
    useEditEventExcuse: () => write(state.edit),
    useWithdrawEventExcuse: () => write(state.withdraw),
    useDecideEventExcuse: () => write(state.decide),
    useDeleteEvent: () => write(vi.fn()),
    useDeleteMeeting: () => write(state.removeMinutes),
  };
});

import { handedEventFormName } from "@repo/chat-core/event-form";
import { takeStagedCard } from "@repo/chat-core/staged-card";
import { EVENT_MENU_WORDS } from "@repo/hooks/event-menu";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { WHO_FINDER_WORDS } from "@repo/hooks/event-who-choices";
import {
  MINUTES_BAR_WORDS,
  RECORDING_SCREEN_WORDS,
} from "@repo/hooks/meeting-capture";
import { MINUTES_MENU_WORDS } from "@repo/hooks/minutes-menu";
import {
  AI_REPORT_COPY,
  AI_SUGGESTION_COPY,
  EMPTY_MEETING_CONTENT,
  MEETING_TRANSCRIPT_COPY,
  COMPOSER_CARD_WORDS,
  MINUTES_DRAFT_COPY,
  MINUTES_NOT_YET_COPY,
  MINUTES_PAGE_COPY,
  SIMILAR_TASK_COPY,
  SUGGESTION_KIND_COPY,
  minutesDraftTasksOf,
  type MeetingActionItem,
} from "@repo/validation";
import { ASK_COPY as ASK_ROW_COPY } from "@repo/validation";
import { askThreadPath } from "@/frapp/shell/places";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { EventScreen } from "@/frapp/events/event-page";
import { HeaderMenu } from "@/frapp/ui/header-menu";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { BACK_LINE } from "@/frapp/ui/way-back";
import { drawnText, screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { viewWord } from "@/test/view-word";

type Ready = Extract<EventPage, { status: "ready" }>;

const EVENT = {
  id: "e1",
  name: "Chapter",
  location: "Third Floor Lounge",
} as Ready["event"];

function ready(overrides: Partial<Ready>): Ready {
  return {
    status: "ready",
    answered: true,
    unread: null,
    event: EVENT,
    phase: "upcoming",
    ticket: { color: "plain", picture: "gavel" },
    required: true,
    when: { day: "Sunday, December 6", time: "6:48 – 7:48 PM" },
    labels: [
      { word: "Chapter meeting", ink: "plain" },
      { word: "Required", ink: "bad" },
      { word: "10 points", ink: "plain" },
    ],
    description: null,
    attachments: [],
    askSubtitle: "Chapter · Sunday, December 6 · 6:48 PM",
    canEdit: false,
    canUpdateEvents: false,
    canTakeAttendance: false,
    attendanceAction: null,
    attendanceComplete: false,
    studySession: false,
    startNow: null,
    count: null,
    countComing: null,
    excuses: null,
    myExcuse: { kind: "none" },
    people: { kind: "invitees", rows: [], count: "0 people" },
    peopleFailed: null,
    ...overrides,
  };
}

type Posted = Extract<EventMinutes, { status: "posted" }>;

/** Posted minutes as `useEventMinutes` answers them. Made-up words only. */
function posted(overrides: Partial<Posted>): Posted {
  const answer = postedAnswer(overrides);
  // The minutes' ⋯ reads the meeting's own `can_edit`, as the API sends it.
  return {
    ...answer,
    meeting: { ...answer.meeting, can_edit: answer.canEdit },
  };
}

function postedAnswer(overrides: Partial<Posted>): Posted {
  return {
    status: "posted",
    meeting: {
      id: "m1",
      event_name: "Chapter",
      status: "posted",
    } as Posted["meeting"],
    tabs: ["summary", "notes", "tasks", "people"],
    postedLine: "Minutes posted by Elias Brandt at 10:05 PM",
    canEdit: false,
    summary: {
      yours: [
        {
          index: 0,
          title: "Submit your spring housing form",
          meta: "Due Thursday, December 3",
          status: "todo",
          taskId: null,
        },
        {
          index: 1,
          title: "Bring two folding tables",
          meta: "Overdue",
          status: "overdue",
          taskId: "t1",
        },
      ],
      inShort: {
        heading: "In short",
        lines: ["Formal moves to Saturday, February 20."],
      },
      comingUp: [
        {
          date: "2026-12-12",
          day: "Saturday, December 12",
          text: "Gift Exchange",
          eventId: "e9",
        },
      ],
    },
    notes: {
      decisions: [
        {
          title: "Three people on each kitchen crew",
          vote: "Passed 31 to 5",
          text: "Every member takes three or four nights.",
        },
        {
          title: "Formal moves",
          vote: "Passed, nobody against",
          text: "The full text of the second.",
        },
        { title: "Third decision", vote: "", text: null },
        { title: "Fourth decision", vote: "", text: null },
        { title: "Fifth decision", vote: "", text: null },
      ],
      tabled: [
        { text: "A second washer", from: "Tabled from Sunday, November 22" },
      ],
      parts: [
        { part: "announcements", label: "Announcements", count: "12" },
        { part: "transcript", label: "Transcript", count: null },
      ],
    },
    tasks: {
      status: "ready",
      total: 7,
      open: [
        task(3, "Send the budget", "overdue", "Cy · Overdue", true, "t3"),
        task(4, "Book the hall", "todo", "Ben · Due Friday, December 11"),
        task(5, "Order shirts", "todo", "Dee"),
        task(6, "Call the caterer", "todo", "Eve"),
        task(7, "Print programs", "todo", "Flo"),
      ],
      overdue: 1,
      done: [task(8, "Book the DJ", "done", "Ada", true)],
      notTasks: [task(9, "Think about spring", null, "Unassigned · Suggested")],
      mine: 2,
    },
    ...overrides,
  };
}

type Draft = Extract<EventMinutes, { status: "draft" }>;

const DRAFT_ITEMS: MeetingActionItem[] = [
  {
    text: "Send the housing form",
    owner_user_id: "u2",
    due_date: "2026-11-30",
  },
  { text: "Ask about a second washer", owner_user_id: null, due_date: null },
];

/** The author's own draft as `useEventMinutes` answers it (3B7). */
function draftMinutes(editor: Partial<MinutesEditor> = {}): Draft {
  const posted_ = posted({});
  return {
    status: "draft",
    meeting: {
      id: "m1",
      event_name: "Chapter",
      status: "draft",
      can_edit: true,
    } as Draft["meeting"],
    tabs: ["summary", "notes", "tasks", "people"],
    savedLine: "Saved at 9:41 PM",
    summary: { ...posted_.summary, yours: [] },
    notes: posted_.notes,
    tasks: {
      tell: [],
      named: [
        {
          index: 0,
          title: "Send the housing form",
          who: { kind: "people", userIds: ["u2"] },
          whoLabel: "Tess Vaughn",
          due: "2026-11-30",
          dueLabel: "Monday, November 30",
        },
      ],
      nobody: [
        {
          index: 1,
          title: "Ask about a second washer",
          who: { kind: "nobody" },
          whoLabel: null,
          due: null,
          dueLabel: null,
        },
      ],
      total: 2,
    },
    editor: {
      meeting: {} as MinutesEditor["meeting"],
      isDraft: true,
      draft: {
        meeting_type: "chapter",
        other_label: "",
        content: { ...EMPTY_MEETING_CONTENT, action_items: DRAFT_ITEMS },
      },
      dirty: false,
      stale: false,
      saving: false,
      posting: false,
      savedAt: null,
      failure: null,
      edit: vi.fn(),
      addRow: vi.fn(),
      save: vi.fn(async () => null),
      post: vi.fn(async () => true),
      revert: vi.fn(),
      loadTheirs: vi.fn(async () => true),
      clearFailure: vi.fn(),
      saveType: vi.fn(async () => true),
      saveReaders: vi.fn(async () => true),
      linkEvent: vi.fn(),
      unlinkEvent: vi.fn(),
      ...editor,
    },
  };
}

/** A suggested task's card as `useSuggestedTaskCard` answers it. */
function card(overrides: Partial<SuggestedTaskCard> = {}): SuggestedTaskCard {
  return {
    at: 0,
    count: 2,
    item: {
      task: { title: "Book the bus", description: null },
    } as SuggestedTaskCard["item"],
    title: "Book the bus",
    context: "For the retreat on Saturday",
    who: { kind: "people", userIds: ["u2", "u3"] },
    whoLabel: "Tess Vaughn and Sam Whitlock",
    whoGuessed: false,
    due: null,
    dueGuessed: false,
    flagged: false,
    busy: false,
    creating: false,
    kind: "task",
    setKind: vi.fn(),
    canEvent: true,
    eventName: "Bus",
    eventDay: null,
    eventDayGuessed: false,
    pickEventDay: vi.fn(),
    eventTime: null,
    pickEventTime: vi.fn(),
    eventSeed: vi.fn(() => ({
      key: "suggestion-event:s1",
      draft: {} as ReturnType<SuggestedTaskCard["eventSeed"]>["draft"],
    })),
    match: null,
    canAgenda: true,
    previous: null,
    next: vi.fn(),
    pickWho: vi.fn(),
    pickDue: vi.fn(),
    guessed: undefined,
    create: vi.fn(async () => ({
      ok: true as const,
      line: AI_SUGGESTION_COPY.created,
    })),
    createWith: vi.fn(async () => undefined),
    dismiss: vi.fn(async () => null),
    toAgenda: vi.fn(),
    sameAsMatch: vi.fn(async () => ({
      ok: true as const,
      line: SIMILAR_TASK_COPY.linked,
    })),
    madeEvent: vi.fn(async () => ({ ok: true as const, line: "Created" })),
    ...overrides,
  };
}

/** Posted minutes read by an officer who may give tasks (#6062). */
function makeable(): EventMinutes {
  const answer = posted({});
  if (answer.tasks.status !== "ready") return answer;
  return {
    ...answer,
    tasks: {
      ...answer.tasks,
      notTasks: answer.tasks.notTasks.map((row) => ({
        ...row,
        makeable: true,
      })),
    },
  };
}

function task(
  index: number,
  title: string,
  status: "done" | "todo" | "overdue" | null,
  meta: string,
  mine = false,
  taskId: string | null = null,
) {
  return {
    index,
    title,
    meta,
    status,
    faces: [],
    mine,
    taskId,
    item: { text: title, owner_user_id: null, due_date: null },
    makeable: false,
  };
}

function person(id: string, came = false, excused = false) {
  return {
    userId: id,
    name: `Name ${id}`,
    avatarUrl: null,
    came,
    late: false,
    excused,
  };
}

describe("an event's screen on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  /** The page's sections, under the word that says which. */
  const sections = viewWord(() => tree!);

  /**
   * The menus a page draws besides its header's ⋯ (Copy link and Send in
   * chat for a member, #8187): the minutes bar's.
   */
  function barMenus() {
    return tree!.root.findAll(
      (node) =>
        Array.isArray(node.props.entries) &&
        !(node.props.entries as ({ label?: string } | string)[]).some(
          (entry) =>
            typeof entry === "object" && entry?.label === "Send in chat",
        ),
    );
  }
  beforeEach(() => {
    vi.clearAllMocks();
    state.page = { status: "loading" };
    state.readOnly = null;
    state.minutes = { status: "none" };
    state.people = { status: "ready", missed: [], came: [] };
    state.canAddEvents = false;
    state.liveRecordings = [];
    state.liveRecordingsRead = [];
    state.minutesBar = null;
    state.notYet = { status: "hidden" };
    state.hold = null;
    state.card = null;
    state.readers = null;
    state.readersFor = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  /** What the page's own scroll view was told. */
  const scrollTo = vi.fn();
  const draw = async (askOnOpen = false) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <EventScreen eventId="e1" askOnOpen={askOnOpen} />
        </FrappUi>,
        {
          createNodeMock: (element) =>
            (element.type as unknown) === "ScrollView" ? { scrollTo } : null,
        },
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  /** What the page asks of the phone's bar. */
  const bar = (): BarAsks => tree!.root.findByType(Screen).props.bar;
  const press = async (label: string) => {
    const [target] = labelled(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };
  const field = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === EVENT_PAGE_WORDS.askPlaceholder,
    );

  it("draws its ticket in order: name, when, where, what it is and its details", async () => {
    state.page = ready({ description: "Bring dues." });
    await draw();
    const lines = screenText(tree!).split("\n");
    const drawn = [
      "Chapter",
      "Sunday, December 6",
      "6:48 – 7:48 PM",
      "Third Floor Lounge",
      "Chapter meeting",
      "Required",
      "10 points",
      "Bring dues.",
    ];
    // Its name is also the small top's, once the page is read down.
    const said = lines.filter((line) => drawn.includes(line));
    expect(said.slice(0, drawn.length)).toEqual(drawn);
  });

  it("asks to be excused from a sheet: Send stays held until there is a reason", async () => {
    state.page = ready({ myExcuse: { kind: "offer" } });
    await draw();
    await press(EVENT_PAGE_WORDS.ask);
    expect(screenText(tree!)).toContain(
      "Chapter · Sunday, December 6 · 6:48 PM",
    );
    await press(EVENT_PAGE_WORDS.send);
    expect(state.send).not.toHaveBeenCalled();
    await act(async () => field().props.onChangeText("  family thing  "));
    await press(EVENT_PAGE_WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      { eventId: "e1", reason: "family thing" },
      expect.anything(),
    );
  });

  it("shows Draft restored when Ask to be excused reopens on kept words, and Discard empties it", async () => {
    state.page = ready({ myExcuse: { kind: "offer" } });
    await draw();
    await press(EVENT_PAGE_WORDS.ask);
    await act(async () => field().props.onChangeText("family thing"));
    await press("Close");

    await press(EVENT_PAGE_WORDS.ask);
    expect(screenText(tree!)).toContain("Draft restored");
    expect(field().props.value).toBe("family thing");

    await press("Discard");
    expect(field().props.value).toBe("");
    expect(screenText(tree!)).not.toContain("Draft restored");
  });

  it("opens the ask once from a link's excuse mark, when one can be asked", async () => {
    state.page = ready({ myExcuse: { kind: "offer" } });
    await draw(true);
    expect(field()).toBeDefined();
  });

  it("says where a sent excuse stands, with Edit and Withdraw while allowed", async () => {
    state.page = ready({
      myExcuse: {
        kind: "sent",
        status: "PENDING",
        title: EVENT_PAGE_WORDS.mine.PENDING,
        reason: "Family event out of town.",
        meta: "Sent today at 2:10 PM · Waiting on Tess Vaughn",
        detail: null,
        canEdit: true,
        canWithdraw: true,
      },
    });
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(EVENT_PAGE_WORDS.mine.PENDING);
    expect(text).toContain("Sent today at 2:10 PM · Waiting on Tess Vaughn");
    await press(EVENT_PAGE_WORDS.withdraw);
    expect(state.withdraw).toHaveBeenCalledWith(
      { eventId: "e1" },
      expect.anything(),
    );
    await press(EVENT_PAGE_WORDS.editExcuse);
    expect(field().props.value).toBe("Family event out of town.");
    await press(EVENT_PAGE_WORDS.save);
    expect(state.edit).toHaveBeenCalledWith(
      { eventId: "e1", reason: "Family event out of town." },
      expect.anything(),
    );
  });

  it("gives the organizer Now and who is here in the head, the excuses to decide, and People to mark it in", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      required: false,
      when: { day: "Now, until 7:48 PM", time: null },
      count: { words: "1 of 3 here", share: 1 / 3 },
      excuses: {
        rows: [
          {
            userId: "d",
            name: "Name d",
            status: "PENDING",
            meta: "Away for a family event · Sent Friday at 3:20 PM",
            decidable: true,
            mark: null,
          },
        ],
        toDecide: 1,
      },
      people: {
        kind: "roster",
        rows: [person("a", true), person("b"), person("c", false, true)],
        count: "3 required",
      },
    });
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Now, until 7:48 PM");
    expect(text).toContain("1 of 3 here");
    expect(text).toContain(EVENT_PAGE_WORDS.toDecide(1));
    // Take attendance is the action bar's one white button (#7006): it
    // opens People, where attendance is marked (Paul, 2026-12-14).
    await press(EVENT_PAGE_WORDS.takeAttendance);
    expect(state.push).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Marking attendance");
    await press(EVENT_PAGE_WORDS.approve);
    expect(state.decide).toHaveBeenCalledWith(
      { eventId: "e1", userId: "d", decision: "APPROVED" },
      expect.anything(),
    );
  });

  it("opens on Read only while the chapter is chat only (#8877)", async () => {
    state.readOnly = {
      title: "Read only",
      meta: "Northfield's plan ended October 31",
    };
    state.page = ready({ phase: "past" });
    await draw();
    expect(screenText(tree!)).toContain("Northfield's plan ended October 31");
  });

  it("draws no sections when the meeting has no posted minutes", async () => {
    state.page = ready({ phase: "past" });
    await draw();
    expect(screenText(tree!)).not.toContain("Summary");
    expect(sections.shown()).toEqual([]);
  });

  it("holds the sections' place while an ended meeting's minutes load (#7607)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = { status: "loading", coming: true };
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === MINUTES_PAGE_COPY.loading,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("holds the place of who can read posted minutes until it is known", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const ticket = () => tree!.root.findByType(EventTicket).props;
    state.readers = "coming";
    await draw();
    expect(ticket().readers).toBe("coming");
    expect(ticket().foot).toContain("Minutes posted by");
    state.minutes = { status: "loading", coming: true };
    await draw();
    expect(ticket()).toMatchObject({ foot: "coming", readers: "coming" });
  });

  it("names who can read posted minutes, and says it in full on a press (#7891)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    state.readers = {
      folder: { id: "f1", name: "Minutes / Chapter Meeting" },
      folder_open_to_everyone: false,
      readers_added: ["role:new"],
      groups: [
        {
          entry: "role:actives",
          label: "Actives",
          count: 37,
          state: "on_folder",
        },
        { entry: "role:new", label: "New members", count: 9, state: "added" },
      ],
      total: 46,
    };
    await draw();
    const glyphs = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(glyphs).toContain("lock");
    expect(screenText(tree!)).not.toContain("46 can read");
    await press("Actives and New members");
    expect(screenText(tree!)).toContain("46 can read: Actives, + New members");
  });

  it("puts a posted meeting's Summary under the head, led by who posted", async () => {
    state.page = ready({
      phase: "past",
      count: { words: "43 of 50 came", share: null },
    });
    state.minutes = posted({});
    await draw();
    const text = screenText(tree!);
    // How many came is said once, on its own line.
    expect(text.match(/43 of 50 came/g)).toHaveLength(1);
    expect(text).toContain("Minutes posted by Elias Brandt at 10:05 PM");
    const lines = text.split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at("Yours from this meeting")).toBeGreaterThan(-1);
    expect(at("Submit your spring housing form")).toBeGreaterThan(
      at("Yours from this meeting"),
    );
    expect(at("In short")).toBeGreaterThan(
      at("Submit your spring housing form"),
    );
    expect(text).toContain("Formal moves to Saturday, February 20.");
    expect(at("Coming up")).toBeGreaterThan(at("In short"));
    expect(text).toContain("Gift Exchange · On the calendar");
    // A tracked date opens its event; Notes isn't drawn until picked.
    await press("Saturday, December 12, Gift Exchange · On the calendar");
    expect(state.push).toHaveBeenCalledWith("/event?id=e9");
    expect(text).not.toContain("Decisions");
    // A Yours row opens the task it became, and one with no task doesn't.
    await press("Bring two folding tables, Overdue");
    expect(state.push).toHaveBeenCalledWith("/task?id=t1");
    expect(
      labelled("Submit your spring housing form, Due Thursday, December 3"),
    ).toEqual([]);
  });

  it("offers Add to Calendar on a date with no event, only to who may make one (#7008)", async () => {
    state.page = ready({ phase: "past" });
    const untracked = {
      date: "2026-12-19",
      day: "Saturday, December 19",
      text: "Winter formal",
      eventId: null,
    };
    const base = posted({});
    state.minutes = posted({
      summary: { ...base.summary, comingUp: [untracked] },
    });
    await draw();
    expect(labelled(MINUTES_PAGE_COPY.addToCalendar)).toEqual([]);
    act(() => tree?.unmount());
    state.canAddEvents = true;
    await draw();
    await press(MINUTES_PAGE_COPY.addToCalendar);
    expect(state.push).toHaveBeenCalledWith("/event-new?day=2026-12-19");
    // New event opens on that day, named for the date's words.
    expect(handedEventFormName("2026-12-19")).toBe("Winter formal");
    expect(handedEventFormName("2026-12-20")).toBeUndefined();
  });

  it("gives whoever may change the event Edit, which pushes its form (#7008)", async () => {
    state.page = ready({});
    await draw();
    expect(labelled(EVENT_PAGE_WORDS.edit)).toEqual([]);
    act(() => tree?.unmount());
    state.page = ready({ canEdit: true });
    await draw();
    await press(EVENT_PAGE_WORDS.edit);
    expect(state.push).toHaveBeenCalledWith("/event-edit?id=e1");
  });

  /** The ⋯'s rows, by name. */
  const menuRows = () =>
    (
      tree!.root.findByType(HeaderMenu).props.entries as (
        { label: string } | "separator"
      )[]
    ).map((row) => (row === "separator" ? row : row.label));
  /** Who may change every event, which the ⋯ asks for itself. */
  const asOfficer = async (run: () => Promise<void>) => {
    state.permissions = ["*"];
    try {
      await run();
    } finally {
      state.permissions = [];
    }
  };

  it("keeps Edit in the bar before the event, and nowhere else", () =>
    asOfficer(async () => {
      state.page = ready({ canEdit: true });
      await draw();
      expect(bar().main?.label).toBe(EVENT_PAGE_WORDS.edit);
      expect(menuRows()).not.toContain(EVENT_MENU_WORDS.edit);
    }));

  // Paul, 2026-12-14 (#7976): people open a meeting that is over to read it.
  it.each(["live", "past"] as const)(
    "makes Edit the first row of a %s event's menu, never the bar's button",
    (phase) =>
      asOfficer(async () => {
        state.page = ready({ canEdit: true, phase });
        await draw();
        expect(menuRows()[0]).toBe(EVENT_MENU_WORDS.edit);
        expect(bar().main ?? null).toBeNull();
        await openMore();
        await press(EVENT_MENU_WORDS.edit);
        expect(state.push).toHaveBeenCalledWith("/event-edit?id=e1");
      }),
  );

  it("draws no Edit where the chapter is chat only, whoever made the event", () =>
    asOfficer(async () => {
      state.page = ready({ canEdit: false, phase: "past" });
      await draw();
      expect(menuRows()).not.toContain(EVENT_MENU_WORDS.edit);
      expect(bar().main ?? null).toBeNull();
    }));

  it("moves Edit to the menu while Start now has the bar", () =>
    asOfficer(async () => {
      state.page = ready({
        canEdit: true,
        startNow: { question: "Start Chapter at 6:29 PM?", detail: "" },
      });
      await draw();
      expect(bar().main?.label).toBe(EVENT_PAGE_WORDS.startNow);
      expect(menuRows()[0]).toBe(EVENT_MENU_WORDS.edit);
    }));

  it("offers Start now in the bar before it starts, asks once, then starts it", async () => {
    state.startNow.mockReset().mockResolvedValue(true);
    state.ask.mockReset().mockResolvedValue(false);
    state.page = ready({
      canEdit: true,
      startNow: {
        question: "Start Chapter at 6:29 PM?",
        detail: "19 minutes early",
      },
    });
    await draw();
    await press(EVENT_PAGE_WORDS.startNow);
    expect(state.ask).toHaveBeenCalledWith({
      title: "Start Chapter at 6:29 PM?",
      body: "19 minutes early",
      confirmLabel: EVENT_PAGE_WORDS.startNowConfirm,
      cancelLabel: EVENT_PAGE_WORDS.startNowCancel,
    });
    expect(state.startNow).not.toHaveBeenCalled();
    state.ask.mockResolvedValue(true);
    await press(EVENT_PAGE_WORDS.startNow);
    expect(state.startNow).toHaveBeenCalledTimes(1);
  });

  it("offers no Start now when the page has none", async () => {
    state.page = ready({ canEdit: true });
    await draw();
    expect(labelled(EVENT_PAGE_WORDS.startNow)).toEqual([]);
  });

  it("opens Notes: the first decision open, three shown, then Show all", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await sections.pick("Notes");
    let text = screenText(tree!);
    expect(text).toContain("Decisions");
    expect(text).toContain("Every member takes three or four nights.");
    expect(text).toContain("Passed 31 to 5");
    expect(text).not.toContain("Fifth decision");
    expect(text).toContain("Tabled");
    expect(text).toContain("Tabled from Sunday, November 22");
    await press(MINUTES_PAGE_COPY.showAll(5));
    text = screenText(tree!);
    expect(text).toContain("Fifth decision");
    // A decision opens in place.
    expect(text).not.toContain("The full text of the second.");
    await press("Formal moves, Passed, nobody against");
    expect(screenText(tree!)).toContain("The full text of the second.");
    // A part row pushes its own screen.
    await press("Transcript");
    expect(state.push).toHaveBeenCalledWith(
      "/minutes-part?id=e1&part=transcript",
    );
  });

  it("offers Edit minutes in the ⋯ only to whoever may edit them", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({ canEdit: false });
    await draw();
    expect(screenText(tree!)).not.toContain(MINUTES_PAGE_COPY.editMinutes);
    act(() => tree!.unmount());
    state.minutes = posted({ canEdit: true });
    await draw();
    const more = tree!.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith("More"),
    );
    expect(more.length).toBeGreaterThan(0);
    await act(async () =>
      more[0]!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
    await press(MINUTES_PAGE_COPY.editMinutes);
    expect(state.push).toHaveBeenCalledWith("/minutes?id=m1");
  });

  /** The page's ⋯, opened. */
  const openMore = async () => {
    const more = tree!.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith("More"),
    );
    expect(more.length).toBeGreaterThan(0);
    await act(async () =>
      more[0]!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("folds the minutes' rows in, as web's, and asks before Delete minutes (#7897)", async () => {
    state.permissions = ["*"];
    state.page = ready({ phase: "past" });
    const answer = posted({ canEdit: true });
    state.minutes = {
      ...answer,
      meeting: {
        ...answer.meeting,
        event_id: "e1",
        can_delete: true,
        transcript: "Speaker 1: hello",
      },
    };
    await draw();
    await openMore();
    expect(labelled("Change minutes type").length).toBeGreaterThan(0);
    expect(labelled("Copy minutes link").length).toBeGreaterThan(0);
    await press("Transcript");
    expect(state.push).toHaveBeenCalledWith(
      "/minutes-part?id=e1&part=transcript",
    );
    await openMore();
    await press("Delete minutes");
    expect(screenText(tree!)).toContain("Delete these minutes?");
    expect(state.removeMinutes).not.toHaveBeenCalled();
  });

  it("starts a thread with the event attached from its ⋯ (#7997)", async () => {
    askAccess.current = "yes";
    try {
      state.permissions = ["members:view"];
      state.page = ready({
        event: {
          ...EVENT,
          start_time: "2030-12-06T23:48:00Z",
        } as Ready["event"],
      });
      await draw();
      // With Ask, a member's Copy link is no longer a ⋯ of one.
      await openMore();
      expect(labelled("Copy link").length).toBeGreaterThan(0);
      await press(ASK_ROW_COPY.ask_here);
      expect(startThread).toHaveBeenCalledWith({
        from: { kind: "event", id: "e1" },
      });
      expect(state.push).toHaveBeenCalledWith(askThreadPath("t-new"));
    } finally {
      askAccess.current = "no";
      state.permissions = [];
    }
  });

  it("gives a member Copy link and Send in chat, and an exec Duplicate and Delete after a line (#7897)", async () => {
    state.permissions = ["members:view"];
    state.page = ready({
      event: { ...EVENT, start_time: "2030-12-06T23:48:00Z" } as Ready["event"],
    });
    await draw();
    // Copy link and Send in chat (#8187), and nothing an officer gets.
    await openMore();
    expect(labelled("Copy link").length).toBeGreaterThan(0);
    expect(labelled("Send in chat").length).toBeGreaterThan(0);
    expect(labelled("Duplicate")).toHaveLength(0);
    act(() => tree!.unmount());
    state.permissions = ["*"];
    await draw();
    await openMore();
    await press("Duplicate");
    expect(state.push).toHaveBeenCalledWith("/event-new?duplicate=e1");
    await openMore();
    await press("Delete event");
    expect(screenText(tree!)).toContain("Delete this event?");
    state.permissions = [];
  });

  it("asks where with Send in chat, and that conversation opens with the event's card waiting (#8187)", async () => {
    state.page = ready({
      event: { ...EVENT, start_time: "2030-12-06T23:48:00Z" } as Ready["event"],
    });
    await draw();
    await openMore();
    await press("Send in chat");
    expect(screenText(tree!)).toContain(COMPOSER_CARD_WORDS.pickerTitle);
    await press("#brothers");
    expect(takeStagedCard("ch2")).toMatchObject({
      kind: "event",
      made: false,
      recordId: "e1",
      send: { via: "shareEvent", eventId: "e1" },
    });
  });

  it("offers Send minutes in chat on posted minutes to a member who can't edit them (#7285, #8187)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({
      canEdit: false,
      meeting: {
        id: "m1",
        event_name: "Chapter",
        event_start_time: new Date(2026, 10, 29, 19, 0).toISOString(),
        meeting_type: "chapter",
        other_label: null,
        status: "posted",
      } as Posted["meeting"],
    });
    await draw();
    await openMore();
    expect(labelled(MINUTES_PAGE_COPY.editMinutes)).toHaveLength(0);
    await press(MINUTES_MENU_WORDS.sendMinutesInChat);
    // Forward's picker, under Send in chat's title.
    expect(screenText(tree!)).toContain(COMPOSER_CARD_WORDS.pickerTitle);
    await press("#brothers");
    expect(takeStagedCard("ch2")).toMatchObject({
      kind: "minutes",
      recordId: "m1",
      face: { title: "Chapter", mark: "minutes" },
      send: { via: "minutes", meetingId: "m1" },
    });
    expect(state.push).toHaveBeenCalledWith("/channel?channel=ch2");
  });

  it("gives an editor both Send minutes in chat and Edit minutes (#7285)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({ canEdit: true });
    await draw();
    await openMore();
    expect(labelled(MINUTES_MENU_WORDS.sendMinutesInChat)).toHaveLength(1);
    expect(labelled(MINUTES_PAGE_COPY.editMinutes)).toHaveLength(1);
  });

  it("offers no Send minutes in chat on a draft (#7285)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = draftMinutes();
    await draw();
    await openMore();
    expect(labelled(MINUTES_PAGE_COPY.editMinutes)).toHaveLength(1);
    expect(labelled(MINUTES_MENU_WORDS.sendMinutesInChat)).toHaveLength(0);
  });

  it("says the minutes couldn't load, in place of the tabs", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = {
      status: "error",
      error: new Error("offline"),
      retrying: false,
      retry: vi.fn(),
    };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.cantLoad);
  });

  it("gives a member no attendance button while it is on", async () => {
    state.page = ready({
      phase: "live",
      count: { words: "Not marked", share: null },
    });
    await draw();
    expect(labelled(EVENT_PAGE_WORDS.takeAttendance)).toHaveLength(0);
  });

  it("says the hours a study session gave you, after how many came (#8758)", async () => {
    state.page = ready({
      phase: "past",
      count: { words: "9 of 11 came · Here · 1 hour", share: null },
    });
    await draw();
    expect(screenText(tree!)).toContain("9 of 11 came · Here · 1 hour");
  });

  it("is only its people at a study session: no Minutes card and no tabs (#8758)", async () => {
    state.notYet = { status: "loading" };
    const minutes = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === MINUTES_NOT_YET_COPY.loading,
      );
    const event = {
      phase: "past" as const,
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.editAttendance,
    };
    state.page = ready(event);
    await draw();
    expect(minutes()).not.toHaveLength(0);
    act(() => tree!.unmount());

    state.page = ready({ ...event, studySession: true });
    await draw();
    expect(minutes()).toHaveLength(0);
    expect(sections.shown()).toEqual([]);
    expect(screenText(tree!)).toContain("Marking attendance");
  });

  it("marks attendance in People once the meeting is over, with no main button (#7976)", async () => {
    state.page = ready({
      phase: "past",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.editAttendance,
      count: { words: "9 of 11 came", share: null },
    });
    await draw();
    // People open a meeting that is over to read it (Paul, 2026-12-14): its
    // bar offers nothing to do.
    expect(bar().main ?? null).toBeNull();
    // Who came stays on the page as a plain line, and People marks it:
    // there is no Edit attendance row or screen.
    expect(screenText(tree!)).toContain("9 of 11 came");
    expect(labelled(EVENT_PAGE_WORDS.editAttendance)).toHaveLength(0);
    expect(screenText(tree!)).toContain("Marking attendance");
  });

  it("keeps Take attendance as the main button while the meeting is on", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
    });
    await draw();
    expect(bar().main?.label).toBe(EVENT_PAGE_WORDS.takeAttendance);
  });

  it("stops with the section under the clock, never behind it, when Take attendance opens it", async () => {
    INSETS.top = 59;
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
    });
    await draw();
    // The body starts under the clock and the name; the sections, down it.
    const measured = (from: ReactTestInstance) => {
      let node = from.parent!;
      while (!node.props.onLayout) node = node.parent!;
      return node;
    };
    const sections = measured(tree!.root.findByType(EventTabs));
    const at = (y: number) => ({ nativeEvent: { layout: { y } } });
    act(() => {
      measured(sections).props.onLayout(at(120));
      sections.props.onLayout(at(400));
    });
    scrollTo.mockClear();
    await press(EVENT_PAGE_WORDS.takeAttendance);
    expect(scrollTo).toHaveBeenLastCalledWith({
      y: 120 + 400 - INSETS.top - BACK_LINE - space[3],
      animated: true,
    });
    INSETS.top = 0;
  });

  it("brings the foot's bar once, when who is here and whose minutes are both read", async () => {
    const live = {
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
    } as const;
    state.page = ready({ ...live, countComing: "comingShare" });
    await draw();
    expect(bar().main ?? null).toBeNull();
    state.page = ready(live);
    state.minutesBar = { line: null, draftId: null, reading: true };
    await draw();
    expect(bar().main ?? null).toBeNull();
    state.minutesBar = { line: null, draftId: null, reading: false };
    await draw();
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.start);
    state.minutesBar = null;
  });

  it("stays up when its own read fails, and says so with Try again", async () => {
    const retry = vi.fn();
    state.page = ready({
      answered: false,
      unread: { error: { statusCode: 500 }, retrying: false, retry },
    });
    await draw();
    expect(screenText(tree!)).toContain("Sunday, December 6");
    const said = state.toast.mock.calls.at(-1)![0] as {
      line: string;
      retry?: () => void;
    };
    expect(said.line).toBe(EVENT_PAGE_WORDS.cantLoad);
    said.retry!();
    expect(retry).toHaveBeenCalled();
  });

  it("keeps Take attendance beside Post while a draft holds the foot and the meeting is on", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
    });
    state.minutes = draftMinutes();
    await draw();
    expect(screenText(tree!)).toContain(EVENT_PAGE_WORDS.takeAttendance);
  });

  it("says the event isn't available on a 404", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(EVENT_PAGE_WORDS.gone);
  });

  it("opens Tasks: open with overdue, done, not tasks, three at a time (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await sections.pick("Tasks");
    let text = screenText(tree!);
    expect(text).toContain("5 · 1 overdue");
    expect(text).toContain("Send the budget");
    expect(text).not.toContain("Print programs");
    expect(text).toContain("Unassigned · Suggested");
    await press(MINUTES_PAGE_COPY.showAll(5));
    text = screenText(tree!);
    expect(text).toContain("Print programs");
    // A row the marks give its task opens it; one without doesn't.
    await press("Send the budget, Cy · Overdue");
    expect(state.push).toHaveBeenCalledWith("/task?id=t3");
    expect(labelled("Book the DJ, Ada")).toEqual([]);
  });

  it("reads Not tasks rows only, for a member who can't give tasks (#6062)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await sections.pick("Tasks");
    expect(screenText(tree!)).toContain("Think about spring");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.label ===
          MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring"),
      ),
    ).toEqual([]);
  });

  it("assigns a Not tasks row to the people ticked once the finder closes (#6062)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = makeable();
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["u3"] } },
    });
    await draw();
    await sections.pick("Tasks");
    const label = MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring");
    await press(`${label}, ${MINUTES_PAGE_COPY.tasks.assign}`);
    const sam = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam[0]!.props.onPress());
    // A tick alone sends nothing: several can be picked first.
    expect(state.make).not.toHaveBeenCalled();
    const done = tree!.root.find(
      (node) =>
        node.props.label === WHO_FINDER_WORDS.done &&
        node.props.variant === "main",
    );
    await act(async () => done.props.onPress());
    expect(state.make).toHaveBeenCalledWith({
      meetingId: "m1",
      index: 9,
      body: { text: "Think about spring", assignee_ids: ["u3"] },
    });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: AI_SUGGESTION_COPY.created,
      }),
    );
  });

  it("makes nothing when Assign is left without Done, and offers it only on Not tasks (#6062)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = makeable();
    await draw();
    await sections.pick("Tasks");
    // Rows already a task offer neither.
    expect(
      labelled(MINUTES_PAGE_COPY.tasks.makeTaskOf("Send the budget")),
    ).toEqual([]);
    const label = MINUTES_PAGE_COPY.tasks.assignLabel("Think about spring");
    await press(`${label}, ${MINUTES_PAGE_COPY.tasks.assign}`);
    const sam = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam[0]!.props.onPress());
    const bubble = tree!.root.find(
      (node) =>
        node.props.label === label &&
        "at" in node.props &&
        typeof node.props.onClose === "function",
    );
    await act(async () => bubble.props.onClose());
    expect(state.make).not.toHaveBeenCalled();
  });

  it("opens Make a task from the row's button as New task's own screen (#6062)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = makeable();
    await draw();
    await sections.pick("Tasks");
    await press(MINUTES_PAGE_COPY.tasks.makeTaskOf("Think about spring"));
    expect(state.push).toHaveBeenCalledWith("/task-new?item=1");
    expect(handedActionItemTask()).toMatchObject({
      meetingId: "m1",
      row: { index: 9, item: { text: "Think about spring" } },
    });
  });

  it("shows Mine from the word beside Open, and everyone's again (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await sections.pick("Tasks");
    const whose = MINUTES_PAGE_COPY.tasks.whose;
    const pick = async (now: string, next: string) => {
      await press(`${whose}, ${now}`);
      const row = tree!.root.find(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          String(node.props.accessibilityLabel ?? "").startsWith(next) &&
          typeof node.props.onPress === "function",
      );
      await act(async () => row.props.onPress());
    };
    await pick("All", "Mine");
    expect(screenText(tree!)).toContain("Book the DJ");
    expect(screenText(tree!)).not.toContain("Book the hall");
    await pick("Mine", "All");
    expect(screenText(tree!)).toContain("Book the hall");
  });

  it("opens People in place of the screen's own list (3B3)", async () => {
    state.page = ready({
      phase: "past",
      people: {
        kind: "roster",
        rows: [person("a", true)],
        count: "1 required",
      },
    });
    state.minutes = posted({});
    state.people = {
      status: "ready",
      missed: [
        { userId: "c", name: "Name c", avatarUrl: null, status: "excused" },
      ],
      came: [
        { userId: "a", name: "Name a", avatarUrl: null, status: "here" },
        { userId: "b", name: "Name b", avatarUrl: null, status: "late" },
      ],
    };
    await draw();
    // The screen's own People ("1 required") moved into the tab.
    expect(screenText(tree!)).not.toContain("1 required");
    await sections.pick("People");
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf(MINUTES_PAGE_COPY.people.didntCome)).toBeLessThan(
      lines.indexOf(MINUTES_PAGE_COPY.people.came),
    );
    expect(lines).toContain("Name b");
  });

  it("goes back to its first tab when a notice opens it where it is", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await sections.pick("Tasks");
    expect(screenText(tree!)).toContain("Book the hall");
    act(() => tellOpenedAgain());
    const text = screenText(tree!);
    expect(text).not.toContain("Book the hall");
    expect(text).toContain("Formal moves to Saturday, February 20.");
  });

  it("shows nothing about tasks until their marks are read (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({ tasks: { status: "loading" } });
    await draw();
    await sections.pick("Tasks");
    expect(screenText(tree!)).not.toContain("· Suggested");
  });

  it("opens a meeting with no minutes on Agenda, New business inside it, People beside it", async () => {
    state.page = ready({ phase: "live" });
    state.agenda = {
      visible: true,
      count: 0,
      own: [],
      newBusiness: [],
      reshape: false,
      checking: false,
      adds: false,
      full: false,
      waiting: false,
      canEdit: true,
      progress: null,
      suggestions: null,
      add: vi.fn(),
    };
    try {
      await draw();
      expect(await sections.views()).toEqual(["Agenda", "People"]);
      const text = screenText(tree!);
      expect(text).toContain("New business");
      // The tab names it, so the panel doesn't say Agenda again.
      expect(text.split("\n").filter((line) => line === "Agenda")).toHaveLength(
        1,
      );
    } finally {
      state.agenda = { visible: false };
    }
  });
  it("keeps the screen's own list in People where attendance is hidden (3B3)", async () => {
    state.page = ready({
      phase: "past",
      people: { kind: "invitees", rows: [person("a")], count: "1 people" },
    });
    state.minutes = posted({});
    state.people = null;
    await draw();
    expect(screenText(tree!)).not.toContain("1 people");
    await sections.pick("People");
    expect(screenText(tree!)).toContain("1 people");
  });
  it("lays the author's draft out under its four sections, with Draft and when it saved (3B7)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = draftMinutes();
    await draw();
    expect(await sections.views()).toEqual([
      expect.stringMatching(/^Summary/),
      expect.stringMatching(/^Notes/),
      expect.stringMatching(/^Tasks/),
      expect.stringMatching(/^People/),
    ]);
    const text = screenText(tree!);
    expect(text).toContain(MINUTES_DRAFT_COPY.barTitle);
    expect(text).toContain("Saved at 9:41 PM");
    expect(text).not.toContain("Not posted yet");
    // Read only: a draft offers nothing for the calendar yet.
    expect(text).not.toContain(MINUTES_PAGE_COPY.addToCalendar);
  });

  it("flags the author's draft Not posted, naming who will read it, before Post (#7891)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = draftMinutes();
    state.readers = {
      folder: { id: "f1", name: "Minutes / Chapter Meeting" },
      folder_open_to_everyone: false,
      readers_added: [],
      groups: [
        {
          entry: "role:actives",
          label: "Actives",
          count: 37,
          state: "on_folder",
        },
        {
          entry: "role:new",
          label: "New members",
          count: 9,
          state: "invited_off",
        },
      ],
      total: 37,
    };
    await draw();
    expect(state.readersFor).toContain("m1");
    const lines = screenText(tree!).split("\n");
    const flagAt = lines.indexOf(EVENT_PAGE_WORDS.notPosted);
    expect(flagAt).toBeGreaterThan(-1);
    expect(lines.slice(flagAt + 1, flagAt + 3)).toContain("Actives");
    const flag = tree!.root.find(
      (node) => node.props.accessibilityLabel === EVENT_PAGE_WORDS.notPosted,
    );
    expect(JSON.stringify(flag.props.style)).toContain(color.warnWash);
    const glyphs = drawnSymbols(tree!.root).map((symbol) => symbol.name);
    expect(glyphs).toContain("lock");
    await press("Actives");
    expect(screenText(tree!)).toContain("37 can read: Actives");
  });

  it("sets a name and a date on a draft's action items through its editor (3B7)", async () => {
    state.page = ready({ phase: "past" });
    const minutes = draftMinutes();
    state.minutes = minutes;
    await draw();
    await sections.pick("Tasks");
    const text = screenText(tree!);
    expect(text).toContain(MINUTES_DRAFT_COPY.hasSomeone);
    expect(text).toContain(MINUTES_DRAFT_COPY.nobodyNamed);
    // Suggested tasks' count, and its row's in the list, in the warning
    // colour until each has someone (Paul, 2026-12-14).
    expect(await sections.views()).toContain("Tasks. 1");
    act(() => tree!.unmount());
    await draw();
    // From Summary, the word says Tasks has one waiting.
    expect(sections.shown()).toEqual([expect.stringContaining("Tasks 1")]);
    await sections.pick("Tasks");
    const warned = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.children === 1 &&
        JSON.stringify(node.props.style ?? "").includes(color.warn),
    );
    expect(warned.length).toBeGreaterThanOrEqual(1);
    await press(
      `${MINUTES_DRAFT_COPY.who("Ask about a second washer")}, ${MINUTES_DRAFT_COPY.addSomeone}`,
    );
    const sam = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Sam Whitlock",
    );
    await act(async () => sam[0]!.props.onPress());
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [
        DRAFT_ITEMS[0],
        expect.objectContaining({
          owner_user_id: "u3",
          assignee_ids: null,
          audience: null,
        }),
      ],
    });
    const date = tree!.root.find(
      (node) =>
        node.props.label ===
          MINUTES_DRAFT_COPY.due("Ask about a second washer") &&
        typeof node.props.onChange === "function",
    );
    await act(async () => date.props.onChange("2026-12-09"));
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [
        DRAFT_ITEMS[0],
        expect.objectContaining({ due_date: "2026-12-09" }),
      ],
    });
  });

  it("lists To tell before Assigned, and sends each to whoever is picked (#7531)", async () => {
    state.page = ready({ phase: "past" });
    const told: MeetingActionItem = {
      text: "Tell Sam the retreat moved",
      owner_user_id: null,
      due_date: null,
      tell: {
        message: "The retreat moved to Saturday.",
        to_user_id: null,
        to_channel_id: null,
      },
    };
    const items = [DRAFT_ITEMS[0]!, told];
    const minutes = draftMinutes();
    minutes.tasks = minutesDraftTasksOf(items, (id) => id, null);
    minutes.editor.draft.content.action_items = items;
    state.minutes = minutes;
    await draw();
    await sections.pick("Tasks");
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf(MINUTES_DRAFT_COPY.toTell)).toBeGreaterThanOrEqual(0);
    expect(lines.indexOf(MINUTES_DRAFT_COPY.toTell)).toBeLessThan(
      lines.indexOf(MINUTES_DRAFT_COPY.hasSomeone),
    );
    expect(lines).toContain("The retreat moved to Saturday.");
    const chip = `${MINUTES_DRAFT_COPY.tellTo(told.tell!.message)}, ${MINUTES_DRAFT_COPY.pickWhoToTell}`;
    await press(chip);
    await press("Sam Whitlock");
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [
        DRAFT_ITEMS[0],
        {
          ...told,
          tell: { ...told.tell, to_user_id: "u3", to_channel_id: null },
        },
      ],
    });
    await press(chip);
    await press("#general");
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [
        DRAFT_ITEMS[0],
        {
          ...told,
          tell: { ...told.tell, to_user_id: null, to_channel_id: "ch1" },
        },
      ],
    });
    const entry = (label: string) =>
      (
        tree!.root.find(
          (node) =>
            Array.isArray(node.props.entries) &&
            node.props.label === MINUTES_DRAFT_COPY.more(told.tell!.message),
        ).props.entries as { label: string; onSelect: () => void }[]
      ).find((one) => one.label === label)!;
    // Edit message opens a sheet; Save keeps the new words.
    await act(async () => entry(MINUTES_DRAFT_COPY.editMessage).onSelect());
    const message = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === MINUTES_DRAFT_COPY.message,
    );
    await act(async () =>
      message.props.onChangeText("Retreat is Saturday now."),
    );
    await press(MINUTES_DRAFT_COPY.saveMessage);
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [
        DRAFT_ITEMS[0],
        {
          ...told,
          tell: { ...told.tell, message: "Retreat is Saturday now." },
        },
      ],
    });
    await act(async () => entry(MINUTES_DRAFT_COPY.makeTask).onSelect());
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [DRAFT_ITEMS[0], { ...told, tell: null }],
    });
    await act(async () => entry(MINUTES_DRAFT_COPY.remove).onSelect());
    expect(minutes.editor.edit).toHaveBeenLastCalledWith({
      action_items: [DRAFT_ITEMS[0]],
    });
  });

  // Paul, 2026-12-16 (#7990): with the minutes already under way the bar
  // still offered Minutes, whose menu asked Record again. "Get rid of the
  // options if there's not something to do."
  it("offers nothing to start over the officer's own draft while it is on: Take attendance alone, never Post (#7990)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutes = draftMinutes();
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    await draw();
    expect(bar().main?.label).toBe("Take attendance");
    expect(bar().options ?? []).toHaveLength(0);
    const text = screenText(tree!);
    expect(text).not.toContain(MINUTES_BAR_WORDS.open);
    expect(text).not.toContain(MINUTES_BAR_WORDS.start);
    expect(text).not.toContain(MINUTES_BAR_WORDS.record);
    expect(text).not.toContain(MINUTES_DRAFT_COPY.post);
    state.minutesBar = null;
  });

  // The review of #7990: a Record that didn't go ahead (Not now, a refused
  // microphone) or Own notes only left with nothing written leaves an
  // empty draft, and Minutes is the one way back to it and to Record.
  it("keeps Minutes, Record behind it, over the officer's own empty draft while it is on (#7990)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    await draw();
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.open);
    const [menu] = barMenus();
    expect(
      (menu!.props.entries as { label: string }[]).map((entry) => entry.label),
    ).toContain(MINUTES_BAR_WORDS.record);
    state.minutesBar = null;
  });

  it("gives a draft's bar Post minutes once the meeting is over, even with a recording kept on this phone (#7990)", async () => {
    state.page = ready({
      phase: "past",
      attendanceAction: EVENT_PAGE_WORDS.editAttendance,
    });
    state.minutes = draftMinutes();
    state.recorder = { ...state.recorder, underWay: true };
    await draw();
    expect(bar().main?.label).toBe(MINUTES_DRAFT_COPY.post);
    state.recorder = { ...state.recorder, underWay: false };
  });

  it("leaves nothing in the bar over the officer's own draft once everyone is marked, while it is on (#7990)", async () => {
    state.page = ready({
      phase: "live",
      attendanceAction: "Take attendance",
      attendanceComplete: true,
    });
    state.minutes = draftMinutes();
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    await draw();
    expect(bar().main ?? null).toBeNull();
    state.minutesBar = null;
  });

  it("offers nothing to start while the recording is on its way to a draft, before the draft is listed (#7990)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    // The meetings list hasn't caught up: no draft of the officer's yet.
    state.minutesBar = { line: null, draftId: null };
    state.recorder = { ...state.recorder, underWay: true };
    await draw();
    expect(bar().main?.label).toBe("Take attendance");
    const text = screenText(tree!);
    expect(text).not.toContain(MINUTES_BAR_WORDS.start);
    expect(text).not.toContain(MINUTES_BAR_WORDS.record);
    state.minutesBar = null;
    state.recorder = { ...state.recorder, underWay: false };
  });

  it("makes Start minutes the main button, a microphone on it, and Take attendance the quiet one beside it (#8045)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: null, draftId: null };
    await draw();
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.start);
    expect(bar().main?.symbol).toBe("mic");
    expect(bar().options?.map((option) => option.label)).toEqual([
      "Take attendance",
    ]);
    // Behind it, Paul's three ways (2026-12-15): Record with "Add your own
    // notes" under it, Own notes only, Upload a transcript.
    const [menu] = barMenus();
    expect(
      (menu!.props.entries as { label: string; detail?: string }[]).map(
        ({ label, detail }) => [label, detail ?? null],
      ),
    ).toEqual([
      [MINUTES_BAR_WORDS.record, MINUTES_BAR_WORDS.recordDetail],
      [MINUTES_BAR_WORDS.ownNotes, null],
      [MINUTES_BAR_WORDS.uploadTranscript, null],
    ]);
    state.minutesBar = null;
  });

  it("starts the minutes for a picked transcript and hands its words on to be drafted (#8045)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: null, draftId: null };
    state.startMinutes.mockResolvedValue({
      id: "m9",
      eventName: "Chapter",
      existing: false,
    });
    state.sendTranscript.mockResolvedValue({ ok: true });
    state.picked = { ok: true, text: "Tess: Call to order" };
    await draw();
    const [menu] = barMenus();
    const upload = (
      menu!.props.entries as { label: string; onSelect: () => void }[]
    ).find((entry) => entry.label === MINUTES_BAR_WORDS.uploadTranscript)!;
    await act(async () => upload.onSelect());
    expect(state.startMinutes).toHaveBeenCalled();
    expect(state.sendTranscript).toHaveBeenCalledWith(
      expect.objectContaining({
        meetingId: "m9",
        transcript: "Tess: Call to order",
      }),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: MEETING_TRANSCRIPT_COPY.sent,
      }),
    );

    // A file it can't read is said, and nothing is started or sent.
    state.startMinutes.mockClear();
    state.sendTranscript.mockClear();
    state.picked = { ok: false, problem: MEETING_TRANSCRIPT_COPY.wrongType };
    await act(async () => upload.onSelect());
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: MEETING_TRANSCRIPT_COPY.wrongType,
      }),
    );
    expect(state.startMinutes).not.toHaveBeenCalled();
    expect(state.sendTranscript).not.toHaveBeenCalled();
    state.minutesBar = null;
  });

  it("offers no Upload a transcript where drafting is off (#8045)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: null, draftId: null };
    state.meetingNotes = false;
    await draw();
    const [menu] = barMenus();
    expect(
      (menu!.props.entries as { label: string }[]).map((entry) => entry.label),
    ).toEqual([MINUTES_BAR_WORDS.record, MINUTES_BAR_WORDS.ownNotes]);
    state.meetingNotes = true;
    state.minutesBar = null;
  });

  // Paul, 2026-12-15: 1 of 1 was marked and Take attendance still held the
  // foot of the page.
  it("takes Take attendance off the bar once everyone invited is marked (#8045)", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
      attendanceComplete: true,
      count: { words: "1 of 1 here", share: 1 },
    });
    state.minutesBar = { line: null, draftId: null };
    await draw();
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.start);
    expect(bar().options ?? []).toHaveLength(0);
    expect(labelled(EVENT_PAGE_WORDS.takeAttendance)).toHaveLength(0);
    // People, its one section, still marks it.
    expect(screenText(tree!)).toContain("Marking attendance");
    state.minutesBar = null;
  });

  it("leaves nothing in the bar once everyone is marked and the minutes aren't this reader's to start (#8045)", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.takeAttendance,
      attendanceComplete: true,
    });
    await draw();
    expect(bar().main ?? null).toBeNull();
  });

  it("gives the bar to the recorder while it holds it, the ticket keeping the event's name, its notes in a Notes tab (#8045)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    state.recorder = {
      ...state.recorder,
      bar: { holds: <Text>Recorder here</Text> },
      holding: true,
      underWay: true,
      recording: true,
      notes: <Text>Notes taken now</Text>,
    };
    await draw();
    // The recorder is in the bar, and the ticket keeps the event's name.
    const ticket = tree!.root.findByType(EventTicket);
    expect(ticket.props.name).toBe("Chapter");
    expect(drawnText(ticket)).not.toContain("Recorder here");
    const text = screenText(tree!);
    expect(text).toContain("Recorder here");
    // Nothing else holds the foot meanwhile.
    expect(bar().main ?? null).toBeNull();
    expect(text).not.toContain(MINUTES_BAR_WORDS.open);
    // The head says so, to this officer as to everyone.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === RECORDING_SCREEN_WORDS.recording &&
          node.props.accessible,
      ),
    ).not.toHaveLength(0);
    if (sections.shown().length > 0) await sections.pick("Notes");
    expect(screenText(tree!)).toContain("Notes taken now");
    state.minutesBar = null;
    state.recorder = {
      ...state.recorder,
      bar: undefined,
      holding: false,
      underWay: false,
      recording: false,
      notes: undefined,
    };
  });

  it("keeps Take attendance alone on the bar while the recording is saved and sent, if it is still owed", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    state.recorder = { ...state.recorder, holding: true, underWay: true };
    await draw();
    expect(bar().main?.label).toBe("Take attendance");
    expect(bar().options ?? []).toHaveLength(0);
    expect(screenText(tree!)).not.toContain(MINUTES_BAR_WORDS.open);
    state.minutesBar = null;
    state.recorder = { ...state.recorder, holding: false, underWay: false };
  });

  it("stops saying Recording once it is ended here, whatever the server has heard, with no start card beside it (#8011)", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.liveRecordings = [{ event_id: "e1", user_id: "u1" }];
    const before = state.recorder;
    const says = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === RECORDING_SCREEN_WORDS.recording &&
          node.props.accessible,
      ).length > 0;
    const startsElsewhere = () =>
      tree!.root.find((node) => node.props.startElsewhere !== undefined).props
        .startElsewhere;
    await draw();
    expect(says()).toBe(true);
    expect(startsElsewhere()).toBe(false);
    act(() => tree!.unmount());
    // Ended with no connection: still here, and the server still counts it.
    state.recorder = { ...before, underWay: true, coming: true, here: true };
    await draw();
    expect(says()).toBe(false);
    expect(startsElsewhere()).toBe(true);
    state.recorder = before;
    state.liveRecordings = [];
  });

  // The review of #8045's bar: hiding Start minutes while another phone
  // recorded left an officer with a draft of their own on "Post minutes"
  // in the middle of the meeting.
  it("says Recording in the head while another phone records it, and still starts minutes, with no Record (#8045)", async () => {
    state.page = ready({
      phase: "live",
      attendanceAction: "Take attendance",
      count: { words: "3 of 14 here", share: 3 / 14 },
    });
    state.minutesBar = { line: null, draftId: null };
    state.liveRecordings = [
      { event_id: "other", user_id: "u2" },
      { event_id: "e1", user_id: "u2" },
    ];
    await draw();
    expect(screenText(tree!)).toContain(RECORDING_SCREEN_WORDS.recording);
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.start);
    // No microphone on it, and no Record behind it: Own notes only and
    // Upload a transcript stay (Paul, 2026-12-15).
    expect(bar().main?.symbol).toBe("minutes");
    const [menu] = barMenus();
    expect(
      (menu!.props.entries as { label: string }[]).map((entry) => entry.label),
    ).toEqual([MINUTES_BAR_WORDS.ownNotes, MINUTES_BAR_WORDS.uploadTranscript]);
  });

  it("keeps an officer's own draft off Post while another phone records the meeting", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutes = draftMinutes();
    state.minutesBar = { line: MINUTES_BAR_WORDS.you, draftId: "m1" };
    state.liveRecordings = [{ event_id: "e1", user_id: "u2" }];
    await draw();
    expect(bar().main?.label).toBe("Take attendance");
    expect(screenText(tree!)).not.toContain(MINUTES_DRAFT_COPY.post);
  });

  it("doesn't take another meeting's recording for this one, and does take the same officer's other phone", async () => {
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    state.minutesBar = { line: null, draftId: null };
    state.liveRecordings = [{ event_id: "other", user_id: "u2" }];
    await draw();
    expect(screenText(tree!)).not.toContain(RECORDING_SCREEN_WORDS.recording);
    expect(bar().main?.label).toBe(MINUTES_BAR_WORDS.start);
    expect(bar().main?.symbol).toBe("mic");

    // The viewer's own account, on a phone that isn't this one.
    state.liveRecordings = [{ event_id: "e1", user_id: "u1" }];
    await draw();
    expect(screenText(tree!)).toContain(RECORDING_SCREEN_WORDS.recording);
    expect(bar().main?.symbol).toBe("minutes");
  });

  it("asks who is recording only while the meeting is on", async () => {
    state.page = ready({ phase: "past" });
    state.liveRecordings = [{ event_id: "e1", user_id: "u2" }];
    await draw();
    expect(state.liveRecordingsRead.every((enabled) => !enabled)).toBe(true);
    expect(screenText(tree!)).not.toContain(RECORDING_SCREEN_WORDS.recording);
  });

  it("tells the recorder whether its notes are on screen, and shows them when asked (#8045)", async () => {
    state.page = ready({ phase: "live" });
    state.recorder = { ...state.recorder, notes: <Text>Notes taken now</Text> };
    state.agenda = {
      visible: true,
      count: 0,
      own: [],
      newBusiness: [],
      reshape: false,
      checking: false,
      adds: false,
      full: false,
      waiting: false,
      canEdit: true,
      progress: null,
      suggestions: null,
      add: vi.fn(),
    };
    try {
      await draw();
      // Opened on Agenda: a note saved now is out of sight.
      expect(state.recorderAsked!.notesShown()).toBe(false);
      expect(screenText(tree!)).not.toContain("Notes taken now");
      await act(async () => state.recorderAsked!.onViewNotes());
      expect(state.recorderAsked!.notesShown()).toBe(true);
      expect(screenText(tree!)).toContain("Notes taken now");
    } finally {
      state.recorder = { ...state.recorder, notes: undefined };
      state.agenda = { visible: false };
    }
  });

  it("gives a draft's bar Post minutes alone once the meeting is over (#7976)", async () => {
    state.page = ready({
      phase: "past",
      attendanceAction: EVENT_PAGE_WORDS.editAttendance,
    });
    state.minutes = draftMinutes();
    await draw();
    expect(bar().main?.label).toBe(MINUTES_DRAFT_COPY.post);
    expect(bar().options ?? []).toHaveLength(0);
  });

  it("saves the tabs' change before Edit minutes opens the editor (3B7)", async () => {
    state.page = ready({ phase: "past" });
    const minutes = draftMinutes();
    state.minutes = minutes;
    await draw();
    const more = tree!.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith("More"),
    );
    await act(async () =>
      more[0]!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
    await press(MINUTES_PAGE_COPY.editMinutes);
    expect(minutes.editor.save).toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/minutes?id=m1");
  });

  it("posts the draft from its bar and lands on Tasks (3B7)", async () => {
    state.page = ready({ phase: "past" });
    const minutes = draftMinutes();
    state.minutes = minutes;
    await draw();
    await press(MINUTES_DRAFT_COPY.post);
    // The tabs show To tell, so their Post sends those messages (#7531).
    expect(minutes.editor.post).toHaveBeenCalledWith({ sendMessages: true });
    expect(sections.shown()).toEqual([expect.stringContaining(", Tasks")]);
  });

  it("leads posted minutes with the suggested task, naming everyone the minutes named (3B7)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const shown = card();
    state.card = shown;
    await draw();
    let text = screenText(tree!);
    expect(text).toContain(AI_SUGGESTION_COPY.heading);
    expect(text).toContain("1 of 2");
    expect(text).toContain("Tess Vaughn and Sam Whitlock");
    await press(AI_SUGGESTION_COPY.accept);
    expect(shown.create).toHaveBeenCalled();
    act(() => tree!.unmount());
    state.card = card({
      who: { kind: "invited" },
      whoLabel: MINUTES_DRAFT_COPY.everyoneInvited,
    });
    await draw();
    text = screenText(tree!);
    expect(text).toContain(MINUTES_DRAFT_COPY.everyoneInvited);
  });

  it("edits only Who when Who is tapped on the card, right under the chip (#7976)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const shown = card();
    state.card = shown;
    await draw();
    const chip = tree!.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          `${MINUTES_DRAFT_COPY.who("Book the bus")}, `,
        ),
    );
    await act(async () => chip.props.onPress());
    // No form opened: the finder is under the chip, and a tick is the card's.
    expect(state.push).not.toHaveBeenCalled();
    await press("Tess Vaughn");
    expect(shown.pickWho).toHaveBeenCalledWith({
      kind: "people",
      userIds: ["u3"],
    });
  });

  it("dismisses a suggestion from the card's menu", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const shown = card();
    state.card = shown;
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const dismiss = (
      menu.props.entries as { label?: string; onSelect?: () => void }[]
    ).find((entry) => entry.label === AI_SUGGESTION_COPY.dismiss);
    await act(async () => dismiss!.onSelect!());
    expect(shown.dismiss).toHaveBeenCalled();
  });

  it("opens Change before creating as its own screen, keeping Everyone invited (#7533, #7976)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    state.card = card({
      who: { kind: "invited" },
      whoLabel: "Everyone invited",
    } as Partial<SuggestedTaskCard>);
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const change = (
      menu.props.entries as { label?: string; onSelect?: () => void }[]
    ).find((entry) => entry.label === AI_SUGGESTION_COPY.change);
    await act(async () => change!.onSelect!());
    // The form is its own screen over the meeting (#7976), so Back comes
    // back here, opened on the suggestion as the card stands.
    expect(state.push).toHaveBeenCalledWith("/task-new?suggestion=1");
    expect(handedSuggestionChange()?.seed.audience).toBe("invited");
  });

  it("sends a suggestion to the next meeting's agenda, with Undo", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const undo = vi.fn(async () => ({
      ok: true as const,
      line: AI_SUGGESTION_COPY.undone,
    }));
    state.card = card({
      toAgenda: vi.fn(async () => ({
        ok: true as const,
        line: "Added to Chapter, Sunday, December 13",
        detail: null,
        meetingId: "e9",
        undo,
      })),
    });
    await draw();
    const menu = tree!.root.find(
      (node) =>
        Array.isArray(node.props.entries) &&
        String(node.props.label ?? "").includes("Book the bus"),
    );
    const agenda = (
      menu.props.entries as { label?: string; onSelect?: () => void }[]
    ).find((entry) => entry.label === AI_SUGGESTION_COPY.toAgenda);
    state.toast.mockClear();
    await act(async () => agenda!.onSelect!());
    const said = state.toast.mock.calls.at(-1)![0] as {
      line: string;
      action: { label: string; onAction: () => void };
    };
    expect(said.line).toBe("Added to Chapter, Sunday, December 13");
    expect(said.action.label).toBe(AI_SUGGESTION_COPY.undo);
    await act(async () => said.action.onAction());
    expect(undo).toHaveBeenCalled();
  });

  it("offers Report this on a suggestion only to a member who may use AI", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    state.card = card();
    const labels = () =>
      (
        tree!.root.find(
          (node) =>
            Array.isArray(node.props.entries) &&
            String(node.props.label ?? "").includes("Book the bus"),
        ).props.entries as { label?: string }[]
      ).map((entry) => entry.label);
    state.permissions = [];
    await draw();
    expect(labels()).not.toContain(AI_REPORT_COPY.action);
    state.permissions = ["ai:use"];
    await draw();
    expect(labels()).toContain(AI_REPORT_COPY.action);
    state.permissions = [];
  });

  it("shows a look-alike task as one quiet row with Same task, and keeps Create task (#8159)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const shown = card({
      match: {
        kind: "task",
        task: {
          id: "t9",
          title: "Book the bus for the retreat",
          status: "TODO",
          due: null,
          points_awarded: false,
          sent_back_at: null,
        },
      },
    });
    state.card = shown;
    await draw();
    const text = screenText(tree!);
    expect(text).not.toContain(SIMILAR_TASK_COPY.heading);
    expect(text).not.toContain(SIMILAR_TASK_COPY.different);
    expect(text).toContain("Book the bus for the retreat");
    expect(text).toContain(AI_SUGGESTION_COPY.accept);
    await press(SIMILAR_TASK_COPY.sameTask);
    expect(shown.sameAsMatch).toHaveBeenCalled();
  });

  it("switches to Event, and Create event pushes New event on the card's seed (#8159)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    const shown = card({
      kind: "event",
      eventName: "Bus day",
      eventDay: "2026-12-12",
      eventDayGuessed: true,
    });
    state.card = shown;
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Bus day");
    expect(text).not.toContain(AI_SUGGESTION_COPY.accept);
    await press(SUGGESTION_KIND_COPY.task);
    expect(shown.setKind).toHaveBeenCalledWith("task");
    await press(SUGGESTION_KIND_COPY.createEvent);
    expect(shown.eventSeed).toHaveBeenCalledWith(null);
    expect(state.push).toHaveBeenCalledWith("/event-new?made-from=suggestion");
    // What New event calls once it made the event names it on the suggestion.
    handedSuggestionEvent()!.onCreated("e9", "Bus day");
    expect(shown.madeEvent).toHaveBeenCalledWith("e9", "Bus day");
    handSuggestionEvent(null);
  });
});
