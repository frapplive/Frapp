import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteRow } from "@repo/hooks/meeting-capture";
import type {
  RecorderState,
  RecordingSubject,
} from "@repo/hooks/recorder-machine";

/**
 * Recording a meeting from its own page (#8045): what the page's recorder
 * hands the page, and when. Paul, 2026-12-15: Record gave "no feedback ...
 * 5 seconds ... maybe 10"; "I got back to just a full recording screen. I
 * shouldn't have access to that"; a saved note should say so with a toast.
 * The recorder's own rules are `useRecorderRow`'s and the bar's kinds are
 * `recorder-bar-view.spec.ts`'s; both are stood in for here.
 */
const state = vi.hoisted(() => ({
  recorder: { phase: "idle", refusal: null } as RecorderState,
  clearRefusal: vi.fn(),
  meetingPending: false,
  permissions: ["meetings:record"] as string[] | undefined,
  permissionsFailed: false,
  server: null as null | {
    available: boolean;
    blocked: string | null;
    status?: string;
  },
  draftRead: null as null | {
    status: string;
    failure?: string;
    failure_message?: string;
  },
  askDraft: vi.fn(async () => ({})),
  meetingNotes: false,
  primary: null as { label: string; does: string } | null,
  actions: [] as { label: string; does: string }[],
  rowText: "",
  rowTone: "quiet" as "quiet" | "problem",
  keptFile: null as { uri: string; seconds: number } | null,
  limit: null as string | null,
  refetchRecording: vi.fn(async () => undefined),
  /** The AI question is on the screen. */
  consentAsking: false,
  /** Whether the row offers the notice (it may record here). */
  mayStart: true,
  run: vi.fn<(does: string) => Promise<undefined>>(async () => undefined),
  /** Record asked for: whether the notice may go on. */
  record: vi.fn<() => Promise<boolean>>(async () => true),
  finish: vi.fn(async () => true),
  start: vi.fn(),
  rowArgs: null as null | { eventId?: string | null; meetingId: string },
  notes: [] as NoteRow[],
  canNote: true,
  draft: "",
  add: vi.fn(() => true),
  push: vi.fn(),
  toast: vi.fn<(said?: object) => number>(() => 7),
  dismissToast: vi.fn(),
  screenReader: false,
  end: vi.fn(),
  undoEnd: vi.fn(),
  listeners: new Set<() => void>(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: state.push, back: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeeting: (id: string | null) => ({
    isPending: !id || state.meetingPending,
    data:
      !id || state.meetingPending
        ? undefined
        : { id, status: "draft", can_edit: true, event_id: "e1" },
    refetch: async () => ({
      data: {
        updated_at: "2026-12-15T23:40:00Z",
        // 5 PM where the reader is, so its day is the 15th in every zone.
        event_start_time: new Date(2026, 11, 15, 17).toISOString(),
      },
    }),
  }),
  useMeetings: () => ({ data: [] }),
  useMeetingRecording: () => ({
    data: state.server,
    isSuccess: true,
    isPending: false,
    refetch: state.refetchRecording,
  }),
  useMeetingDraft: () => ({ data: state.draftRead }),
  useRequestMeetingDraft: () => ({ mutateAsync: state.askDraft }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isError: state.permissionsFailed,
  }),
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ meetingNotes: state.meetingNotes, ready: true }),
}));
vi.mock("@repo/hooks/recorder-session", () => ({
  useMeetingRecorder: () => ({
    state: state.recorder,
    recorder: {
      clearRefusal: state.clearRefusal,
      getState: () => state.recorder,
      // End meeting: paused as ending at once, as the controller does.
      end: state.end.mockImplementation(async () => {
        if (state.recorder.phase === "recording") {
          state.recorder = { ...state.recorder, paused: "ending" };
        }
      }),
      undoEnd: state.undoEnd,
      subscribe: (listener: () => void) => {
        state.listeners.add(listener);
        return () => state.listeners.delete(listener);
      },
    },
  }),
}));
vi.mock("@/lib/minutes/recorder/device", () => ({
  meetingRecorderDevice: () => null,
}));
vi.mock("@repo/hooks/recorder-row", () => ({
  RECORDER_LEVEL_SAMPLES: 18,
  useRecorderLevels: () => null,
  useRecorderRow: (args: { eventId?: string | null; meetingId: string }) => {
    state.rowArgs = args;
    return {
      view: { text: state.rowText, tone: state.rowTone, clock: null },
      primary: state.primary,
      actions: state.actions,
      run: state.run,
      record: state.record,
      finish: state.finish,
      busy: false,
      keptFile: state.keptFile,
      limit: state.limit,
      start:
        state.mayStart && state.primary?.does === "record" ? state.start : null,
    };
  },
}));
vi.mock("@/frapp/ask/meet-sheet", () => ({
  useMeetGate: () => ({
    ensureConsent: vi.fn(),
    consentSheet: null,
    asking: state.consentAsking,
  }),
}));
vi.mock("@/lib/minutes/playback/use-playback", () => ({
  usePlayback: () => ({
    available: true,
    playing: false,
    position: 0,
    duration: null,
    failed: false,
    toggle: vi.fn(),
    seek: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useRecordingScreen: () => ({
    notes: state.notes,
    canNote: state.canNote,
    draft: state.draft,
    write: vi.fn(),
    unsaved: state.draft.trim().length > 0,
    add: state.add,
    retry: vi.fn(),
    remove: vi.fn(),
  }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
  dismissToast: state.dismissToast,
  actionToastMillis: async () => 5000,
}));
const connection = vi.hoisted(() => ({ offline: false }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: connection.offline }),
}));
vi.mock("@repo/ui/phone/around", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/ui/phone/around")>();
  return {
    ...actual,
    useUi: () => ({ ...actual.useUi(), screenReader: state.screenReader }),
  };
});

import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { MEETING_RECORDER_COPY } from "@repo/validation";
import { screenText } from "@/test/screen-text";
import { BarInPlace } from "@repo/ui/phone/bar-in-place";
import { FrappUi } from "../ui/provider";
import { type EventRecorder, useEventRecorder } from "./event-recorder";

const subject: RecordingSubject = {
  meetingId: "m1",
  eventId: "e1",
  eventName: "Chapter",
  maxSeconds: 7200,
};
const RECORD = { label: "Record", does: "record" };

let tree: ReactTestRenderer | undefined;
let recorder: EventRecorder;
const page = {
  notesShown: false,
  draftingShown: false,
  live: false,
  viewNotes: vi.fn(),
};
/** The page hands its recorder out as it draws, as the event page reads it. */
const seen = (drawn: EventRecorder) => {
  recorder = drawn;
};

function Page({ draftId }: { draftId: string | null }) {
  const recorder = useEventRecorder({
    eventId: "e1",
    eventName: "Chapter",
    draftId,
    draftingShown: page.draftingShown,
    live: page.live,
    notesShown: () => page.notesShown,
    onViewNotes: page.viewNotes,
  });
  useEffect(() => seen(recorder));
  return (
    <>
      {recorder.status}
      {recorder.notes}
      {recorder.bar ? <BarInPlace asks={recorder.bar} /> : null}
      {recorder.sheets}
    </>
  );
}
const element = (draftId: string | null) => (
  <FrappUi>
    <Page draftId={draftId} />
  </FrappUi>
);
const draw = async (draftId: string | null = null) => {
  await act(async () => {
    tree = create(element(draftId));
  });
};
const redraw = async (draftId: string | null = null) => {
  await act(async () => {
    tree!.update(element(draftId));
  });
};
const button = (label: string) => {
  const found = tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  );
  // The one that says whether it is busy, where one does.
  return (
    found.find((node) => node.props.accessibilityState !== undefined) ??
    found[0]
  );
};
const press = async (label: string) => {
  await act(async () => {
    button(label)!.props.onPress({ nativeEvent: {} });
  });
};
/** The notice: open when its question is on screen. */
const asking = () =>
  screenText(tree!).includes(RECORDING_SCREEN_WORDS.askTitle);
/** A promise the test settles when it likes. */
function later<T>() {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.listeners.clear();
  state.toast.mockReturnValue(7);
  Object.assign(state, {
    recorder: { phase: "idle", refusal: null },
    screenReader: false,
    meetingPending: false,
    permissions: ["meetings:record"],
    server: null,
    draftRead: null,
    meetingNotes: false,
    primary: null,
    actions: [],
    rowText: "",
    rowTone: "quiet",
    keptFile: null,
    limit: null,
    consentAsking: false,
    mayStart: true,
    notes: [],
    canNote: true,
    draft: "",
  });
  page.notesShown = false;
  page.draftingShown = false;
  page.live = false;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("Record on a meeting's page", () => {
  it("asks again whether the limit is reached as Record is pressed, since the page may be old (#8890)", async () => {
    Object.assign(state, {
      primary: RECORD,
      meetingNotes: true,
      server: { available: true, blocked: null, status: "none" },
    });
    state.refetchRecording.mockImplementationOnce(async () => {
      state.limit = MEETING_RECORDER_COPY.limitKeeps;
      return undefined;
    });
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(state.refetchRecording).toHaveBeenCalledTimes(1);
    expect(screenText(tree!)).toContain(MEETING_RECORDER_COPY.limitKeeps);
  });

  it("at the AI limit, says before Record what becomes of the recording, and still records (#8890)", async () => {
    Object.assign(state, {
      primary: RECORD,
      limit: MEETING_RECORDER_COPY.limitKeeps,
    });
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(screenText(tree!)).toContain(MEETING_RECORDER_COPY.limitKeeps);
    await press(RECORDING_SCREEN_WORDS.record);
    expect(state.start).toHaveBeenCalledTimes(1);
  });

  it("opens the notice at the press, Record grey until the minutes exist and their reads answer, then starts (#8045)", async () => {
    await draw();
    expect(asking()).toBe(false);
    const minutes = later<string | null>();
    state.meetingPending = true;
    await act(async () => recorder.record(minutes.promise));
    // On screen before anything has answered.
    expect(asking()).toBe(true);
    expect(screenText(tree!)).toContain(RECORDING_SCREEN_WORDS.askLine);
    expect(button("Record")!.props.accessibilityState.busy).toBe(true);
    await press("Record");
    expect(state.start).not.toHaveBeenCalled();

    // The minutes start; their reads are still out.
    await act(async () => minutes.settle("m1"));
    expect(state.rowArgs).toMatchObject({ meetingId: "m1", eventId: "e1" });
    expect(button("Record")!.props.accessibilityState.busy).toBe(true);
    expect(state.record).not.toHaveBeenCalled();

    // They answer: it may be recorded.
    state.meetingPending = false;
    state.primary = RECORD;
    await redraw();
    expect(state.record).toHaveBeenCalledTimes(1);
    expect(asking()).toBe(true);
    expect(button("Record")!.props.accessibilityState.busy).toBe(false);
    await press("Record");
    expect(state.start).toHaveBeenCalledTimes(1);
    expect(asking()).toBe(false);
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("is live at once on minutes already loaded", async () => {
    state.primary = RECORD;
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(button("Record")!.props.accessibilityState.busy).toBe(false);
  });

  it("closes the notice and says why when the meeting can't be recorded from here", async () => {
    state.primary = { label: "Try again", does: "upload" };
    state.rowText = "This recording hasn't been sent.";
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(false);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "This recording hasn't been sent.",
      }),
    );
    expect(state.record).not.toHaveBeenCalled();
  });

  it("says it can't be recorded from here when nothing else says why", async () => {
    state.permissions = [];
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(false);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: RECORDING_SCREEN_WORDS.cantRecord,
      }),
    );
  });

  it("waits, and refuses nothing, while who may record is still being read", async () => {
    state.permissions = undefined;
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(true);
    expect(state.toast).not.toHaveBeenCalled();
  });

  // The review of #8045's bar: a failed read left the notice open with
  // Record grey and nothing said.
  it("says it can't record when who may record couldn't be read, and closes", async () => {
    state.permissions = undefined;
    state.permissionsFailed = true;
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(false);
    expect(state.toast).toHaveBeenCalledTimes(1);
    state.permissionsFailed = false;
  });

  // And: a recording the phone holds found its minutes only through reads,
  // so with no connection its page had no bar and no way on.
  it("is the bar for a recording this phone holds for the meeting before any read has answered", async () => {
    state.recorder = { phase: "recording", subject, seconds: 9, paused: null };
    await draw(null);
    expect(recorder.bar).toBeDefined();
    expect(recorder.holding).toBe(true);
    expect(recorder.recording).toBe(true);
  });

  it("goes on past another meeting's start, and bails only on this meeting's own", async () => {
    state.recorder = {
      phase: "starting",
      subject: { ...subject, meetingId: "m2", eventId: "e2" },
    };
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    // Told why, not ignored: the minutes were already started for it.
    expect(state.toast).toHaveBeenCalledTimes(1);

    state.toast.mockClear();
    state.recorder = { phase: "starting", subject };
    await redraw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(false);
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("closes without a second word when the minutes couldn't be started", async () => {
    await draw();
    await act(async () => recorder.record(Promise.resolve(null)));
    expect(asking()).toBe(false);
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("stays closed after Not now, whatever answers afterwards", async () => {
    await draw();
    const minutes = later<string | null>();
    await act(async () => recorder.record(minutes.promise));
    await press(RECORDING_SCREEN_WORDS.notNow);
    expect(asking()).toBe(false);
    state.primary = RECORD;
    await act(async () => minutes.settle("m1"));
    await redraw();
    expect(asking()).toBe(false);
    expect(state.record).not.toHaveBeenCalled();
    expect(state.start).not.toHaveBeenCalled();
  });

  it("steps aside for the AI question, and is back with its answer", async () => {
    state.meetingNotes = true;
    state.server = { available: true, blocked: "consent_required" };
    state.primary = RECORD;
    const answer = later<boolean>();
    state.record.mockImplementationOnce(() => {
      state.consentAsking = true;
      return answer.promise;
    });
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(state.record).toHaveBeenCalledTimes(1);
    await redraw("m1");
    expect(asking()).toBe(false);
    state.consentAsking = false;
    await act(async () => answer.settle(true));
    expect(asking()).toBe(true);
    expect(button("Record")!.props.accessibilityState.busy).toBe(false);
  });

  it("takes no second press while a start is under way (#7990)", async () => {
    state.recorder = { phase: "starting", subject };
    state.primary = RECORD;
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(asking()).toBe(false);
  });
});

describe("the page's bar while this phone records it", () => {
  it("is the recorder from the press: grey at 0:00 while the microphone opens (#8045)", async () => {
    state.recorder = { phase: "starting", subject };
    await draw("m1");
    expect(recorder.bar).toBeDefined();
    expect(recorder.holding).toBe(true);
    expect(recorder.recording).toBe(false);
    expect(screenText(tree!)).toContain("0:00");
  });

  it("pauses, resumes and ends through the recorder's own rules", async () => {
    state.recorder = {
      phase: "recording",
      subject,
      seconds: 252,
      paused: null,
    };
    await draw("m1");
    expect(recorder.recording).toBe(true);
    await press(RECORDING_SCREEN_WORDS.pause);
    expect(state.run).toHaveBeenCalledWith("pause");
    state.recorder = { ...state.recorder, paused: "user" } as RecorderState;
    await redraw("m1");
    await press(RECORDING_SCREEN_WORDS.resume);
    expect(state.run).toHaveBeenCalledWith("resume");
    await press(RECORDING_SCREEN_WORDS.endMeeting);
    // No question (#8045 step 4): ended at once, with Undo in a toast.
    expect(state.finish).not.toHaveBeenCalled();
    expect(state.end).toHaveBeenCalledWith(5000);
    expect(state.toast).toHaveBeenCalledWith({
      line: RECORDING_SCREEN_WORDS.meetingEnded,
      action: {
        label: RECORDING_SCREEN_WORDS.undo,
        onAction: expect.any(Function),
      },
    });
    const calls = state.toast.mock.calls as unknown as [
      { action: { onAction: () => void } },
    ][];
    calls.at(-1)![0].action.onAction();
    expect(state.undoEnd).toHaveBeenCalledTimes(1);
  });

  it("takes End meeting's toast down once the recording has stopped, wherever the page is", async () => {
    state.recorder = {
      phase: "recording",
      subject,
      seconds: 252,
      paused: "user",
    };
    await draw("m1");
    await press(RECORDING_SCREEN_WORDS.endMeeting);
    expect(state.dismissToast).not.toHaveBeenCalled();
    state.recorder = { phase: "saving", subject, seconds: 252 };
    for (const listener of [...state.listeners]) listener();
    expect(state.dismissToast).toHaveBeenCalledWith(7);
    expect(state.listeners.size).toBe(0);
  });

  it("asks first with a screen reader on, whose Undo five seconds can't reach", async () => {
    state.screenReader = true;
    state.recorder = {
      phase: "recording",
      subject,
      seconds: 252,
      paused: "user",
    };
    await draw("m1");
    await press(RECORDING_SCREEN_WORDS.endMeeting);
    expect(state.finish).toHaveBeenCalledWith({
      title: RECORDING_SCREEN_WORDS.endTitle,
      confirmLabel: RECORDING_SCREEN_WORDS.endMeeting,
    });
    expect(state.end).not.toHaveBeenCalled();
  });

  it("is the page's own bar again on another meeting's recording, and once this one has stopped", async () => {
    state.recorder = {
      phase: "recording",
      subject: { ...subject, meetingId: "m2", eventId: "e2" },
      seconds: 9,
      paused: null,
    };
    await draw("m1");
    expect(recorder.bar).toBeUndefined();
    expect(recorder.holding).toBe(false);
    expect(recorder.underWay).toBe(false);
    state.recorder = {
      phase: "uploading",
      subject,
      seconds: 252,
      sent: 1,
      total: 4,
    };
    await redraw("m1");
    expect(recorder.bar).toBeUndefined();
    // Still held: nothing else starts its minutes while it is sent.
    expect(recorder.holding).toBe(true);
    expect(recorder.underWay).toBe(true);
    expect(recorder.recording).toBe(false);
  });

  // The page drew "Drafting minutes" twice, once from each (#8011).
  it("leaves Drafting minutes to the page's own row where it has one, and is under way all the same", async () => {
    state.meetingNotes = true;
    state.server = {
      available: true,
      blocked: null,
      status: "ready",
    } as unknown as typeof state.server;
    state.draftRead = { status: "drafting" };
    await draw("m1");
    expect(screenText(tree!)).toContain("Drafting minutes");
    page.draftingShown = true;
    await redraw("m1");
    expect(screenText(tree!)).not.toContain("Drafting minutes");
    expect(recorder.underWay).toBe(true);
  });

  // Paul, 2026-12-16 (#7990): once the recording had gone, the page's bar
  // offered Record again while its minutes were being drafted.
  it("stays under way once the recording has gone, while the server drafts it, and lets go after (#7990)", async () => {
    state.recorder = { phase: "idle", refusal: null };
    state.meetingNotes = true;
    state.server = {
      available: true,
      blocked: null,
      status: "transcribing",
    } as unknown as typeof state.server;
    await draw("m1");
    expect(recorder.holding).toBe(false);
    expect(recorder.underWay).toBe(true);
    expect(screenText(tree!)).toContain("Drafting minutes");
    state.server = {
      available: true,
      blocked: null,
      status: "none",
    } as unknown as typeof state.server;
    await redraw("m1");
    expect(recorder.underWay).toBe(false);
    state.server = null;
    state.meetingNotes = false;
  });

  it("is not under way once the recording only stays on this phone, so its minutes can be typed (#8890)", async () => {
    const kept = { phase: "kept", seconds: 252, bytes: 4, message: null };
    for (const [stays, recording] of [
      [false, { ...kept, subject, reason: "stopped" }],
      [true, { ...kept, subject, reason: "upload_refused" }],
      [
        true,
        {
          ...kept,
          subject: { ...subject, keepOnPhone: true },
          reason: "on_phone",
        },
      ],
    ] as const) {
      state.recorder = recording as unknown as typeof state.recorder;
      await draw("m1");
      expect(recorder.underWay).toBe(!stays);
      act(() => tree?.unmount());
    }
  });

  it("opens Settings from a refused microphone and lets go of the refusal, so the bar is the page's again", async () => {
    state.recorder = {
      phase: "idle",
      refusal: { kind: "microphone_denied", meetingId: "m1" },
    };
    await draw("m1");
    expect(recorder.holding).toBe(false);
    // A refused start leaves nothing under way: Record is offered again.
    expect(recorder.underWay).toBe(false);
    await press(RECORDING_SCREEN_WORDS.settings);
    expect(state.clearRefusal).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenCalledWith("open_settings");
  });

  it("lets go of a refused microphone when the page is left", async () => {
    state.recorder = {
      phase: "idle",
      refusal: { kind: "microphone_denied", meetingId: "m1" },
    };
    await draw("m1");
    act(() => tree!.unmount());
    tree = undefined;
    expect(state.clearRefusal).toHaveBeenCalledTimes(1);
  });

  it("leaves any other state alone when the page is left", async () => {
    state.recorder = { phase: "recording", subject, seconds: 9, paused: null };
    await draw("m1");
    act(() => tree!.unmount());
    tree = undefined;
    expect(state.clearRefusal).not.toHaveBeenCalled();
  });
});

describe("a note taken while it records", () => {
  const recording: RecorderState = {
    phase: "recording",
    subject,
    seconds: 252,
    paused: null,
  };
  const note = (state: NoteRow["state"]): NoteRow => ({
    time: "7:02 PM",
    text: "Kitchen crews vote",
    state,
    why: null,
    key: state === "saved" ? null : 3,
  });
  const openBox = () => press(RECORDING_SCREEN_WORDS.addNote);
  const save = async () => {
    await act(async () => {
      tree!.root
        .findAll(
          (node) =>
            node.props.testID === "save-note" &&
            typeof node.props.onPress === "function",
        )[0]!
        .props.onPress();
    });
  };
  const typing = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === RECORDING_SCREEN_WORDS.addNoteLabel,
    ).length > 0;

  it("opens the note box over the recorder, from the bar's pencil, and the recorder stays under it", async () => {
    state.recorder = recording;
    await draw("m1");
    expect(typing()).toBe(false);
    await openBox();
    expect(typing()).toBe(true);
    // In a layer of its own: a screen reader can't reach what it covers.
    const [screen] = tree!.root.findAll(
      (node) => node.props.testID === "layer-host-screen",
    );
    expect(screen!.props.accessibilityElementsHidden).toBe(true);
    expect(
      screen!.findAll(
        (node) =>
          node.props.accessibilityLabel === RECORDING_SCREEN_WORDS.addNoteLabel,
      ),
    ).toHaveLength(0);
    expect(recorder.bar?.holds).toBeDefined();
    expect(button(RECORDING_SCREEN_WORDS.pause)).toBeDefined();
  });

  // Paul, 2026-12-15: "If you're going to do a thing like saved, that should
  // just be a toast".
  it("says Note saved, with the way to it, once the server holds a note added from another tab (#8045)", async () => {
    state.recorder = recording;
    state.draft = "Kitchen crews vote";
    await draw("m1");
    await openBox();
    await save();
    expect(state.add).toHaveBeenCalledTimes(1);
    // Not yet: the server doesn't hold it.
    state.notes = [note("waiting")];
    await redraw("m1");
    expect(state.toast).not.toHaveBeenCalled();
    state.notes = [note("saved")];
    await redraw("m1");
    expect(state.toast).toHaveBeenCalledTimes(1);
    const said = (
      state.toast.mock.calls as unknown as [
        { line: string; action: { label: string; onAction: () => void } },
      ][]
    )[0]![0];
    expect(said.line).toBe(RECORDING_SCREEN_WORDS.noteSaved);
    expect(said.action.label).toBe(RECORDING_SCREEN_WORDS.viewNote);
    said.action.onAction();
    expect(page.viewNotes).toHaveBeenCalledTimes(1);
    // Once.
    await redraw("m1");
    expect(state.toast).toHaveBeenCalledTimes(1);
  });

  // The review of #8045's bar: one note refused an hour ago silenced every
  // note after it.
  it("still says Note saved after an earlier note was refused", async () => {
    state.recorder = recording;
    state.notes = [note("refused")];
    state.draft = "Kitchen crews vote";
    await draw("m1");
    await openBox();
    await save();
    state.notes = [note("refused"), note("waiting")];
    await redraw("m1");
    expect(state.toast).not.toHaveBeenCalled();
    state.notes = [note("refused"), note("saved")];
    await redraw("m1");
    expect(state.toast).toHaveBeenCalledTimes(1);
  });

  it("says nothing more when the notes are on screen: the note is there to see", async () => {
    page.notesShown = true;
    state.recorder = recording;
    state.draft = "Kitchen crews vote";
    await draw("m1");
    await openBox();
    await save();
    state.notes = [note("saved")];
    await redraw("m1");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("never says saved for a note that didn't save", async () => {
    state.recorder = recording;
    state.draft = "Kitchen crews vote";
    await draw("m1");
    await openBox();
    await save();
    state.notes = [note("failed")];
    await redraw("m1");
    state.notes = [note("saved")];
    await redraw("m1");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("says nothing when there was nothing to add", async () => {
    state.recorder = recording;
    state.add.mockReturnValueOnce(false);
    await draw("m1");
    await openBox();
    await save();
    await redraw("m1");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("keeps the notes on the page after the recording while one isn't saved, with the box still to open", async () => {
    state.draft = "half a thought";
    await draw("m1");
    expect(recorder.notes).toBeDefined();
    expect(recorder.bar).toBeUndefined();
    await press(RECORDING_SCREEN_WORDS.addNote);
    expect(typing()).toBe(true);
  });

  it("keeps the notes on the page until the draft is in, with no more to add once it is being written", async () => {
    state.meetingNotes = true;
    state.notes = [note("saved")];
    state.recorder = {
      phase: "uploading",
      subject,
      seconds: 252,
      sent: 1,
      total: 4,
    };
    await draw("m1");
    expect(screenText(tree!)).toContain("Kitchen crews vote");
    expect(button(RECORDING_SCREEN_WORDS.addNote)).toBeDefined();
    state.recorder = { phase: "idle", refusal: null };
    state.server = { available: true, blocked: null, status: "ready" };
    state.draftRead = { status: "drafting" };
    await redraw("m1");
    expect(screenText(tree!)).toContain("Kitchen crews vote");
    expect(button(RECORDING_SCREEN_WORDS.addNote)).toBeUndefined();
    state.draftRead = { status: "applied" };
    await redraw("m1");
    expect(recorder.notes).toBeUndefined();
  });

  it("offers no note where notes can't be taken", async () => {
    state.recorder = recording;
    state.canNote = false;
    await draw("m1");
    expect(button(RECORDING_SCREEN_WORDS.addNote)).toBeUndefined();
    expect(recorder.notes).toBeUndefined();
  });
});

// The full recording screen is gone (Paul, 2026-12-15: "I shouldn't have
// access to that"): what only it offered is on the page.
describe("a recording that has stopped, above the page's tabs", () => {
  it("offers a recording kept on the phone its way on, its sound and Delete", async () => {
    state.recorder = {
      phase: "kept",
      subject: { ...subject, keepOnPhone: true },
      seconds: 252,
      bytes: 4,
      reason: "stopped",
      message: null,
    };
    state.rowText = "Kept on this phone for 7 days.";
    state.primary = { label: "Write it out", does: "upload" };
    state.actions = [{ label: "Delete", does: "delete" }];
    state.keptFile = { uri: "file:///kept.m4a", seconds: 252 };
    await draw("m1");
    expect(recorder.bar).toBeUndefined();
    expect(screenText(tree!)).toContain("Kept on this phone for 7 days.");
    await press("Write it out");
    expect(state.run).toHaveBeenCalledWith("upload");
    await press("Delete");
    expect(state.run).toHaveBeenCalledWith("delete");
  });

  // The start card steps aside for a recording on its way (#8011): one
  // opened meanwhile was taken away mid-sentence as the draft landed.
  it("is coming from the press until its draft is in, and not while only kept", async () => {
    state.meetingNotes = true;
    const at = async (next: RecorderState) => {
      state.recorder = next;
      await (tree ? redraw("m1") : draw("m1"));
      return { coming: recorder.coming, here: recorder.here };
    };
    const kept = { seconds: 252, bytes: 4, message: null } as const;
    expect(await at({ phase: "starting", subject })).toEqual({
      coming: true,
      here: true,
    });
    expect(
      await at({ phase: "recording", subject, seconds: 9, paused: null }),
    ).toEqual({ coming: true, here: true });
    expect(
      await at({ phase: "kept", subject, reason: "upload_refused", ...kept }),
    ).toEqual({ coming: false, here: true });
    state.server = { available: true, blocked: null, status: "transcribing" };
    expect(await at({ phase: "idle", refusal: null })).toEqual({
      coming: true,
      here: false,
    });
    state.server = { available: true, blocked: null, status: "ready" };
    state.draftRead = { status: "applied" };
    expect(await at({ phase: "idle", refusal: null })).toEqual({
      coming: false,
      here: false,
    });
  });

  it("says why its draft failed and asks for it again, unless the start card does", async () => {
    state.meetingNotes = true;
    state.server = { available: true, blocked: null, status: "ready" };
    state.draftRead = {
      status: "failed",
      failure: "failed",
      failure_message: "Frapp couldn't draft these minutes.",
    };
    await draw("m1");
    expect(screenText(tree!)).toContain("Frapp couldn't draft these minutes.");
    await press("Draft the minutes");
    expect(state.askDraft).toHaveBeenCalledWith({
      id: "m1",
      body: {
        expected_updated_at: "2026-12-15T23:40:00Z",
        meeting_date: "2026-12-15",
      },
    });
    // While the meeting is on the page has no start card to say it (#8890).
    page.draftingShown = true;
    page.live = true;
    await redraw("m1");
    expect(screenText(tree!)).toContain("Frapp couldn't draft these minutes.");
    page.live = false;
    await redraw("m1");
    expect(recorder.status).toBeUndefined();
  });

  it("says what became of a recording the server took and couldn't write out, and nothing of one it never took (#8890)", async () => {
    state.meetingNotes = true;
    const failed = (failure: string) =>
      ({
        available: true,
        blocked: null,
        status: "failed",
        failure,
        failure_message: `Said: ${failure}`,
      }) as unknown as typeof state.server;
    state.server = failed("spend_limit");
    await draw("m1");
    expect(screenText(tree!)).toContain("Said: spend_limit");
    state.server = failed("upload_incomplete");
    await redraw("m1");
    expect(recorder.status).toBeUndefined();
  });

  it("keeps the refusal's own reason at the AI limit, where a recording could still be kept (#8890)", async () => {
    Object.assign(state, {
      limit: MEETING_RECORDER_COPY.limitKeeps,
      primary: { label: "Open Settings", does: "open_settings" },
      rowText: "Allow notifications.",
    });
    await draw("m1");
    await act(async () => recorder.record(Promise.resolve("m1")));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Allow notifications." }),
    );
  });

  it("can stop a recording being sent", async () => {
    state.recorder = {
      phase: "uploading",
      subject,
      seconds: 252,
      sent: 1,
      total: 4,
    };
    state.actions = [{ label: "Cancel", does: "cancel_upload" }];
    await draw("m1");
    await press(RECORDING_SCREEN_WORDS.stopSending);
    expect(state.run).toHaveBeenCalledWith("cancel_upload");
  });

  it("opens Settings where a start was refused for a setting the bar doesn't name", async () => {
    state.recorder = {
      phase: "idle",
      refusal: { kind: "notifications_denied", meetingId: "m1" },
    };
    state.rowText = "Notifications are off for Frapp.";
    state.rowTone = "problem";
    state.primary = { label: "Open Settings", does: "open_settings" };
    state.actions = [RECORD];
    await draw("m1");
    expect(recorder.bar).toBeUndefined();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Notifications are off for Frapp.",
      }),
    );
    await press("Open Settings");
    expect(state.run).toHaveBeenCalledWith("open_settings");
    expect(button("Record")).toBeUndefined();
  });

  it("never offers Record there: Start minutes is the one way to it", async () => {
    state.recorder = {
      phase: "uploading",
      subject,
      seconds: 252,
      sent: 1,
      total: 4,
    };
    state.actions = [
      { label: "Record", does: "record" },
      { label: "Open", does: "open_other" },
    ];
    await draw("m1");
    expect(button("Record")).toBeUndefined();
    expect(button("Open")).toBeUndefined();
  });
});

describe("one status row once the recording has stopped (#8045 step 4)", () => {
  it("says how much is sent, then waits for a connection while offline", async () => {
    connection.offline = false;
    state.recorder = {
      phase: "uploading",
      subject,
      seconds: 252,
      sent: 1,
      total: 4,
    };
    await draw("m1");
    expect(screenText(tree!)).toContain("Sending recording 25%");
    connection.offline = true;
    state.recorder = {
      phase: "kept",
      subject,
      seconds: 252,
      bytes: 4,
      reason: "upload_failed",
      message: null,
    };
    state.rowText = "The connection dropped and the upload didn't finish.";
    await redraw("m1");
    const text = screenText(tree!);
    expect(text).toContain("Waiting for a connection · Saved on this phone");
    // The kept line steps aside for it.
    expect(text).not.toContain("The connection dropped");
    connection.offline = false;
  });
});
